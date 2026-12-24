import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getCollections } from "@/db/collections";
import { seedDatabase } from "@/db/seed";
import { CONFIRMATION_TTL_MS } from "@/lib/constants";
import { createEvalUserAndToken } from "@/services/auth";
import { addToCart } from "@/services/commerce";
import { placeOrder, previewOrder } from "@/services/orderCheckout";
import { POST as mcpPost, GET as mcpGet } from "@/app/mcp/route";
import { startTestDb, type TestDbHandle } from "./helpers/testDb";

async function mcpRpc(
  token: string | null,
  body: Record<string, unknown>
): Promise<{ status: number; json: Record<string, unknown> }> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  if (token) headers.authorization = `Bearer ${token}`;

  const req = new NextRequest("http://localhost/mcp", {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const res = await mcpPost(req);
  const json = (await res.json()) as Record<string, unknown>;
  return { status: res.status, json };
}

function parseToolPayload(rpcJson: Record<string, unknown>) {
  const result = rpcJson.result as {
    isError?: boolean;
    content: Array<{ type: string; text: string }>;
    structuredContent?: Record<string, unknown>;
  };
  const parsed = JSON.parse(result.content[0].text);
  return {
    isError: Boolean(result.isError),
    parsed,
    structured: result.structuredContent,
  };
}

describe("Phase 3: Stateless MCP Server (/mcp) & Atomic Confirmations", () => {
  let testDb: TestDbHandle;

  beforeAll(async () => {
    testDb = await startTestDb("twiggy_genie_test_p3");
  });

  afterAll(async () => {
    await testDb?.stop();
  });

  beforeEach(async () => {
    await testDb.clear();
    await seedDatabase(testDb.db);
  });

  it("rejects unauthenticated requests and returns 405 on GET in stateless mode", async () => {
    const unauth = await mcpRpc(null, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
    expect(unauth.status).toBe(401);

    const getRes = await mcpGet();
    expect(getRes.status).toBe(405);
  });

  it("lists all 8 required tools with typed input and output schemas", async () => {
    const { token } = await createEvalUserAndToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    const listRes = await mcpRpc(token, {
      jsonrpc: "2.0",
      id: 1,
      method: "tools/list",
    });
    expect(listRes.status).toBe(200);
    const tools = (
      listRes.json.result as {
        tools: Array<{
          name: string;
          inputSchema: Record<string, unknown>;
          outputSchema?: Record<string, unknown>;
        }>;
      }
    ).tools;

    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "add_to_cart",
      "cancel_order",
      "get_menu",
      "place_order",
      "preview_order",
      "search_restaurants",
      "track_order",
      "view_cart",
    ]);

    for (const tool of tools) {
      expect(tool.inputSchema).toBeDefined();
      expect(tool.outputSchema).toBeDefined();
    }
  });

  it("runs full order flow through MCP tools (search -> menu -> cart -> preview -> place -> track -> cancel)", async () => {
    const { token } = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000,
    });

    const search = parseToolPayload(
      (
        await mcpRpc(token, {
          jsonrpc: "2.0",
          id: 2,
          method: "tools/call",
          params: {
            name: "search_restaurants",
            arguments: { city: "Bengaluru", cuisine: "South Indian", veg: true },
          },
        })
      ).json
    );
    expect(search.isError).toBe(false);
    expect(search.parsed.count).toBeGreaterThan(0);

    const menu = parseToolPayload(
      (
        await mcpRpc(token, {
          jsonrpc: "2.0",
          id: 3,
          method: "tools/call",
          params: { name: "get_menu", arguments: { restaurantId: "R001" } },
        })
      ).json
    );
    expect(menu.isError).toBe(false);
    expect(menu.parsed.restaurant.id).toBe("R001");
    expect(menu.parsed.dishes).toHaveLength(25);

    const added = parseToolPayload(
      (
        await mcpRpc(token, {
          jsonrpc: "2.0",
          id: 4,
          method: "tools/call",
          params: { name: "add_to_cart", arguments: { dishId: "D0001", quantity: 1 } },
        })
      ).json
    );
    expect(added.isError).toBe(false);
    expect(added.parsed.cart.subtotal).toBe(343);

    const viewed = parseToolPayload(
      (
        await mcpRpc(token, {
          jsonrpc: "2.0",
          id: 5,
          method: "tools/call",
          params: { name: "view_cart", arguments: {} },
        })
      ).json
    );
    expect(viewed.isError).toBe(false);
    expect(viewed.parsed.cart.itemCount).toBe(1);

    const preview = parseToolPayload(
      (
        await mcpRpc(token, {
          jsonrpc: "2.0",
          id: 6,
          method: "tools/call",
          params: { name: "preview_order", arguments: {} },
        })
      ).json
    );
    expect(preview.isError).toBe(false);
    const confirmationId = preview.parsed.preview.confirmationId as string;
    expect(confirmationId).toMatch(/^cnf_/);

    // Place order with valid confirmationId
    const placed = parseToolPayload(
      (
        await mcpRpc(token, {
          jsonrpc: "2.0",
          id: 7,
          method: "tools/call",
          params: { name: "place_order", arguments: { confirmationId } },
        })
      ).json
    );
    expect(placed.isError).toBe(false);
    const orderId = placed.parsed.order.id as string;
    expect(placed.parsed.order.status).toBe("PLACED");

    // Reusing the same confirmationId must fail
    const reused = parseToolPayload(
      (
        await mcpRpc(token, {
          jsonrpc: "2.0",
          id: 8,
          method: "tools/call",
          params: { name: "place_order", arguments: { confirmationId } },
        })
      ).json
    );
    expect(reused.isError).toBe(true);
    expect(reused.parsed.error.code).toBe("CONFIRMATION_ALREADY_USED");

    // Track order
    const tracked = parseToolPayload(
      (
        await mcpRpc(token, {
          jsonrpc: "2.0",
          id: 9,
          method: "tools/call",
          params: { name: "track_order", arguments: { orderId } },
        })
      ).json
    );
    expect(tracked.isError).toBe(false);
    expect(tracked.parsed.order.id).toBe(orderId);

    // Cancel order
    const cancelled = parseToolPayload(
      (
        await mcpRpc(token, {
          jsonrpc: "2.0",
          id: 10,
          method: "tools/call",
          params: {
            name: "cancel_order",
            arguments: { orderId, reason: "Testing cancel via MCP" },
          },
        })
      ).json
    );
    expect(cancelled.isError).toBe(false);
    expect(cancelled.parsed.order.status).toBe("CANCELLED");
  });

  it("enforces user binding, 10-minute expiry, and cancels confirmation on any cart change", async () => {
    const userA = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 2000,
    });
    const userB = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 2000,
    });

    await addToCart(userA.userId, { dishId: "D0001", quantity: 1 });
    const t0 = new Date("2026-12-21T12:00:00Z");
    const preview1 = await previewOrder(userA.userId, t0);

    // User B cannot use User A's confirmationId
    await expect(
      placeOrder(userB.userId, { confirmationId: preview1.confirmationId }, t0)
    ).rejects.toMatchObject({ code: "CONFIRMATION_INVALID" });

    // Expired after 10 minutes
    await expect(
      placeOrder(
        userA.userId,
        { confirmationId: preview1.confirmationId },
        new Date(t0.getTime() + CONFIRMATION_TTL_MS + 1000)
      )
    ).rejects.toMatchObject({ code: "CONFIRMATION_EXPIRED" });

    // Fresh preview, then mutate cart -> confirmation must be cancelled
    const preview2 = await previewOrder(userA.userId, new Date("2026-12-21T12:15:00Z"));
    await addToCart(userA.userId, { dishId: "D0001", quantity: 1 });

    await expect(
      placeOrder(
        userA.userId,
        { confirmationId: preview2.confirmationId },
        new Date("2026-12-21T12:16:00Z")
      )
    ).rejects.toMatchObject({ code: "CONFIRMATION_CANCELLED" });

    // Missing/fake confirmationId fails
    await expect(placeOrder(userA.userId, { confirmationId: "" })).rejects.toMatchObject({
      code: "CONFIRMATION_REQUIRED",
    });
    await expect(
      placeOrder(userA.userId, { confirmationId: "cnf_does_not_exist" })
    ).rejects.toMatchObject({ code: "CONFIRMATION_INVALID" });
  });

  it("prevents duplicate orders when two simultaneous place_order calls race with the same confirmationId", async () => {
    const user = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 2000,
    });

    await addToCart(user.userId, { dishId: "D0001", quantity: 1 });
    const preview = await previewOrder(user.userId);

    const results = await Promise.allSettled([
      mcpRpc(user.token, {
        jsonrpc: "2.0",
        id: 101,
        method: "tools/call",
        params: {
          name: "place_order",
          arguments: { confirmationId: preview.confirmationId },
        },
      }),
      mcpRpc(user.token, {
        jsonrpc: "2.0",
        id: 102,
        method: "tools/call",
        params: {
          name: "place_order",
          arguments: { confirmationId: preview.confirmationId },
        },
      }),
    ]);

    const outcomes = results.map((r) => {
      if (r.status === "rejected") return { isError: true };
      return parseToolPayload(r.value.json);
    });

    const successes = outcomes.filter((o) => !o.isError);
    const failures = outcomes.filter((o) => o.isError);

    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    const c = getCollections(testDb.db);
    expect(await c.orders.countDocuments({ userId: user.userId })).toBe(1);
  });
});
