import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getCollections } from "@/db/collections";
import { seedDatabase } from "@/db/seed";
import { generateId } from "@/lib/crypto";
import { isExplicitOrderConfirmation } from "@/services/agentPolicy";
import { createEvalUserAndToken } from "@/services/auth";
import { GET as usualGet } from "@/app/api/orders/usual/route";
import { GET as streamGet } from "@/app/api/orders/[id]/stream/route";
import { startTestDb, type TestDbHandle } from "./helpers/testDb";

describe("Phase 8: Bonus Features (SSE, Hinglish, 'Your Usual' Memory)", () => {
  let testDb: TestDbHandle;

  beforeAll(async () => {
    testDb = await startTestDb("twiggy_genie_test_p8");
  });

  afterAll(async () => {
    await testDb?.stop();
  });

  beforeEach(async () => {
    await testDb.clear();
    await seedDatabase(testDb.db);
  });

  it("recognizes Hinglish affirmative confirmations while rejecting negations", () => {
    expect(isExplicitOrderConfirmation("theek hai")).toBe(true);
    expect(isExplicitOrderConfirmation("pakka order kar do")).toBe(true);
    expect(isExplicitOrderConfirmation("chalega, confirm")).toBe(true);
    expect(isExplicitOrderConfirmation("haan confirm kar do")).toBe(true);
    expect(isExplicitOrderConfirmation("nahi, cancel karo")).toBe(false);
    expect(isExplicitOrderConfirmation("abhi mat order karo")).toBe(false);
    expect(isExplicitOrderConfirmation("ruko, badlo paneer")).toBe(false);
  });

  it("computes 'your usual' from real non-cancelled orders and isolates users", async () => {
    const userA = await createEvalUserAndToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000,
    });
    const userB = await createEvalUserAndToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000,
    });

    // Empty history -> null
    const emptyRes = await usualGet(
      new NextRequest("http://localhost/api/orders/usual", {
        headers: { authorization: `Bearer ${userA.token}` },
      })
    );
    expect((await emptyRes.json()).usual).toBeNull();

    const c = getCollections(testDb.db);
    const makeOrder = (
      userId: string,
      dishId: string,
      name: string,
      qty: number,
      price: number,
      cancelled = false,
      placedAt = new Date()
    ) => ({
      _id: generateId("ord"),
      userId,
      restaurantId: "R001",
      confirmationId: generateId("cnf"),
      items: [
        {
          dishId,
          name,
          quantity: qty,
          unitPrice: price,
          lineTotal: price * qty,
          veg_type: "veg" as const,
          allergens: [],
          prep_minutes: 10,
        },
      ],
      totalAmount: price * qty,
      deliveryAddress: "Bengaluru City Centre",
      deliveryCity: "Bengaluru" as const,
      deliveryLocation: { lat: 12.96801, lng: 77.5871 },
      etaMinutes: 25,
      cancelledAt: cancelled ? new Date() : null,
      cancelReason: cancelled ? "Cancelled" : null,
      placedAt,
      updatedAt: placedAt,
    });

    await c.orders.insertMany([
      makeOrder(userA.userId, "D0001", "Mysore Masala Dosa", 1, 343, false, new Date("2026-12-19T12:00:00Z")),
      makeOrder(userA.userId, "D0001", "Mysore Masala Dosa", 1, 343, false, new Date("2026-12-20T12:00:00Z")),
      makeOrder(userA.userId, "D0004", "Idli Sambar", 1, 180, false, new Date("2026-12-21T12:00:00Z")),
      // Cancelled orders should not count toward 'your usual'
      makeOrder(userA.userId, "D0004", "Idli Sambar", 1, 180, true, new Date("2026-12-21T13:00:00Z")),
      makeOrder(userA.userId, "D0004", "Idli Sambar", 1, 180, true, new Date("2026-12-21T14:00:00Z")),
    ]);

    const resA = await usualGet(
      new NextRequest("http://localhost/api/orders/usual", {
        headers: { authorization: `Bearer ${userA.token}` },
      })
    );
    const usualA = (await resA.json()).usual;
    expect(usualA).not.toBeNull();
    expect(usualA.orderCount).toBe(2);
    expect(usualA.restaurantName).toBe("Chaat Hub 1");
    expect(usualA.signatureLabel).toBe("Mysore Masala Dosa");

    // User B cannot see User A's usual
    const resB = await usualGet(
      new NextRequest("http://localhost/api/orders/usual", {
        headers: { authorization: `Bearer ${userB.token}` },
      })
    );
    expect((await resB.json()).usual).toBeNull();
  });

  it("streams live SSE order events and enforces ownership on /api/orders/[id]/stream", async () => {
    const userA = await createEvalUserAndToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000,
    });
    const userB = await createEvalUserAndToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000,
    });

    const c = getCollections(testDb.db);
    const orderId = generateId("ord");
    const placedAt = new Date("2026-12-01T10:00:00Z"); // already DELIVERED
    await c.orders.insertOne({
      _id: orderId,
      userId: userA.userId,
      restaurantId: "R001",
      confirmationId: generateId("cnf"),
      items: [
        {
          dishId: "D0001",
          name: "Mysore Masala Dosa",
          quantity: 1,
          unitPrice: 343,
          lineTotal: 343,
          veg_type: "veg",
          allergens: [],
          prep_minutes: 10,
        },
      ],
      totalAmount: 343,
      deliveryAddress: "Bengaluru City Centre",
      deliveryCity: "Bengaluru",
      deliveryLocation: { lat: 12.96801, lng: 77.5871 },
      etaMinutes: 25,
      cancelledAt: null,
      cancelReason: null,
      placedAt,
      updatedAt: placedAt,
    });

    // Unauthenticated -> 401
    const unauth = await streamGet(
      new NextRequest(`http://localhost/api/orders/${orderId}/stream`),
      { params: Promise.resolve({ id: orderId }) }
    );
    expect(unauth.status).toBe(401);

    // Cross-user -> 404
    const cross = await streamGet(
      new NextRequest(`http://localhost/api/orders/${orderId}/stream`, {
        headers: { authorization: `Bearer ${userB.token}` },
      }),
      { params: Promise.resolve({ id: orderId }) }
    );
    expect(cross.status).toBe(404);

    // Owner gets valid SSE stream that emits DELIVERED + done and closes cleanly
    const res = await streamGet(
      new NextRequest(`http://localhost/api/orders/${orderId}/stream`, {
        headers: { authorization: `Bearer ${userA.token}` },
      }),
      { params: Promise.resolve({ id: orderId }) }
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    const body = await res.text();
    expect(body).toContain("event: order");
    expect(body).toContain('"status":"DELIVERED"');
    expect(body).toContain("event: done");
  });
});
