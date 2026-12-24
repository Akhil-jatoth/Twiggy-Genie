import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { seedDatabase } from "@/db/seed";
import { connectTwiggyMcpClient } from "@/mcp/client";
import { createEvalUserAndToken } from "@/services/auth";
import {
  evaluatePlaceOrderGate,
  extractExplicitBudget,
  isExplicitHighValueApproval,
  isExplicitOrderConfirmation,
} from "@/services/agentPolicy";
import { POST as mcpPost } from "@/app/mcp/route";
import { POST as chatPost } from "@/app/api/chat/route";
import { startTestDb, type TestDbHandle } from "./helpers/testDb";

describe("Phase 5: Genie Agent Policy, MCP Client Bridge & /api/chat", () => {
  let testDb: TestDbHandle;

  beforeAll(async () => {
    testDb = await startTestDb("twiggy_genie_test_p5");
  });

  afterAll(async () => {
    await testDb?.stop();
  });

  beforeEach(async () => {
    await testDb.clear();
    await seedDatabase(testDb.db);
  });

  it("classifies explicit order confirmations accurately and rejects negations/questions", () => {
    expect(isExplicitOrderConfirmation("yes")).toBe(true);
    expect(isExplicitOrderConfirmation("Yes, please place the order")).toBe(true);
    expect(isExplicitOrderConfirmation("go ahead and order it")).toBe(true);
    expect(isExplicitOrderConfirmation("confirm order")).toBe(true);
    expect(isExplicitOrderConfirmation("haan confirm")).toBe(true);

    expect(isExplicitOrderConfirmation("no")).toBe(false);
    expect(isExplicitOrderConfirmation("don't place the order")).toBe(false);
    expect(isExplicitOrderConfirmation("wait, swap the paneer")).toBe(false);
    expect(isExplicitOrderConfirmation("not yet")).toBe(false);
    expect(isExplicitOrderConfirmation("can I confirm?")).toBe(false);
    expect(isExplicitOrderConfirmation("chicken biryani for two")).toBe(false);

    expect(isExplicitHighValueApproval("yes I approve")).toBe(true);
    expect(isExplicitHighValueApproval("no cancel it")).toBe(false);
  });

  it("extracts explicit rupee budgets from natural language requests", () => {
    expect(extractExplicitBudget("order something spicy under 300")).toBe(300);
    expect(extractExplicitBudget("a veg dinner under ₹350")).toBe(350);
    expect(extractExplicitBudget("dessert below 150")).toBe(150);
    expect(extractExplicitBudget("budget of 600 please")).toBe(600);
    expect(extractExplicitBudget("get me a light jain lunch")).toBeNull();
  });

  it("enforces server-side turn gate so preview_order and place_order cannot run in the same turn", () => {
    const t0 = new Date("2026-12-21T12:00:00Z");
    const t1 = new Date("2026-12-21T12:01:00Z");
    const t2 = new Date("2026-12-21T12:02:00Z");

    // Same-turn attempt (confirmation created at or after turnStartedAt, no prior reference)
    expect(
      evaluatePlaceOrderGate({
        confirmationId: "cnf_123",
        confirmationCreatedAt: t1,
        turnStartedAt: t1,
        latestUserMessage: "yes, order it",
        priorMessages: [],
      })
    ).toMatchObject({
      allowed: false,
      code: "PREVIEW_NOT_SHOWN_IN_PRIOR_TURN",
    });

    // Prior preview exists, BUT user has NOT said yes in this message
    expect(
      evaluatePlaceOrderGate({
        confirmationId: "cnf_123",
        confirmationCreatedAt: t0,
        turnStartedAt: t2,
        latestUserMessage: "make it less spicy",
        priorMessages: [
          { role: "user", content: "order Mysore Masala Dosa" },
          {
            role: "assistant",
            content: "Preview ready (cnf_123)",
            previewConfirmationId: "cnf_123",
          },
        ],
      })
    ).toMatchObject({
      allowed: false,
      code: "USER_CONFIRMATION_REQUIRED",
    });

    // Prior preview exists AND user explicitly says yes in later turn -> ALLOWED
    expect(
      evaluatePlaceOrderGate({
        confirmationId: "cnf_123",
        confirmationCreatedAt: t0,
        turnStartedAt: t2,
        latestUserMessage: "yes, confirm",
        priorMessages: [
          { role: "user", content: "order Mysore Masala Dosa" },
          {
            role: "assistant",
            content: "Preview ready (cnf_123)",
            previewConfirmationId: "cnf_123",
          },
        ],
      })
    ).toEqual({ allowed: true });

    // Explicit UI Confirm button with prior preview -> ALLOWED
    expect(
      evaluatePlaceOrderGate({
        confirmationId: "cnf_123",
        confirmationCreatedAt: t0,
        turnStartedAt: t2,
        latestUserMessage: "Confirm order",
        explicitAction: "confirm_order",
        priorMessages: [],
      })
    ).toEqual({ allowed: true });
  });

  it("connects the official MCP Client to our stateless /mcp route with the user's Bearer token", async () => {
    const user = await createEvalUserAndToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    });

    const inProcessFetch: typeof fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
      const req = new NextRequest(url, {
        method: init?.method,
        headers: init?.headers as HeadersInit,
        body: init?.body,
      });
      return mcpPost(req);
    };

    const client = await connectTwiggyMcpClient({
      baseUrl: "http://localhost:3000",
      token: user.token,
      fetchFn: inProcessFetch,
    });

    try {
      const tools = await client.listTools();
      expect(tools.map((t) => t.name).sort()).toEqual([
        "add_to_cart",
        "cancel_order",
        "get_menu",
        "place_order",
        "preview_order",
        "search_restaurants",
        "track_order",
        "view_cart",
      ]);

      const search = await client.callTool("search_restaurants", {
        city: "Bengaluru",
        veg: true,
        excludeAllergens: ["peanut"],
        maxPrice: 400,
      });
      expect(search.isError).toBe(false);
      expect(typeof search.parsed.count).toBe("number");
      expect((search.parsed.count as number)).toBeGreaterThan(0);

      // Verify peanut-allergic user is blocked via the MCP Client bridge too
      const menu = await client.callTool("get_menu", { restaurantId: "R001" });
      const dishes = menu.parsed.dishes as Array<{ id: string; allergens: string[]; veg_type: string }>;
      const badDish = dishes.find((d) => d.veg_type === "nonveg");
      expect(badDish).toBeDefined();

      const blocked = await client.callTool("add_to_cart", { dishId: badDish!.id, quantity: 1 });
      expect(blocked.isError).toBe(true);
      expect((blocked.parsed.error as { code: string }).code).toBe("DIET_VIOLATION");
    } finally {
      await client.close();
    }
  });

  it("requires authentication on /api/chat and surfaces GROQ_NOT_CONFIGURED clearly", async () => {
    const unauth = await chatPost(
      new NextRequest("http://localhost/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          stream: false,
          messages: [{ role: "user", content: "hi" }],
        }),
      })
    );
    expect(unauth.status).toBe(401);

    const user = await createEvalUserAndToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    const prevKey = process.env.GROQ_API_KEY;
    delete process.env.GROQ_API_KEY;
    try {
      const res = await chatPost(
        new NextRequest("http://localhost/api/chat", {
          method: "POST",
          headers: {
            "content-type": "application/json",
            authorization: `Bearer ${user.token}`,
          },
          body: JSON.stringify({
            stream: false,
            messages: [{ role: "user", content: "find me dosa" }],
          }),
        })
      );
      expect(res.status).toBe(500);
      expect((await res.json()).error.code).toBe("GROQ_NOT_CONFIGURED");
    } finally {
      if (prevKey !== undefined) process.env.GROQ_API_KEY = prevKey;
    }
  });
});
