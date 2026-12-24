import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getCollections } from "@/db/collections";
import { seedDatabase } from "@/db/seed";
import { generateId } from "@/lib/crypto";
import { calculateEtaMinutes, estimateTravelMinutes, haversineDistanceKm } from "@/lib/geo";
import { calculateOrderState } from "@/lib/orderState";
import { createEvalUserAndToken } from "@/services/auth";
import { cancelOrder, getOrder } from "@/services/commerce";
import { GET as restaurantsGet } from "@/app/api/restaurants/route";
import { GET as menuGet } from "@/app/api/restaurants/[id]/menu/route";
import { GET as cartGet, DELETE as cartDelete } from "@/app/api/cart/route";
import { POST as cartAddPost } from "@/app/api/cart/items/route";
import { PATCH as cartItemPatch, DELETE as cartItemDelete } from "@/app/api/cart/items/[dishId]/route";
import { GET as ordersGet } from "@/app/api/orders/route";
import { GET as orderGet } from "@/app/api/orders/[id]/route";
import { POST as orderCancelPost } from "@/app/api/orders/[id]/cancel/route";
import { startTestDb, type TestDbHandle } from "./helpers/testDb";

describe("Phase 2: Commerce API", () => {
  let testDb: TestDbHandle;

  beforeAll(async () => {
    testDb = await startTestDb("twiggy_genie_test_p2");
  });

  afterAll(async () => {
    await testDb?.stop();
  });

  beforeEach(async () => {
    await testDb.clear();
    await seedDatabase(testDb.db);
  });

  it("computes Haversine distance, travel time, and ETA correctly", () => {
    const samePoint = haversineDistanceKm(
      { lat: 12.968, lng: 77.587 },
      { lat: 12.968, lng: 77.587 }
    );
    expect(samePoint).toBe(0);
    expect(estimateTravelMinutes(0)).toBe(5);
    expect(calculateEtaMinutes(12, 0)).toBe(17);

    const dist = haversineDistanceKm(
      { lat: 12.96801, lng: 77.5871 },
      { lat: 13.04221, lng: 77.61355 }
    );
    expect(dist).toBeGreaterThan(8);
    expect(dist).toBeLessThan(10);
    expect(calculateEtaMinutes(10, dist)).toBe(10 + estimateTravelMinutes(dist));
  });

  it("searches restaurants by cuisine, veg, price, rating, maxEta and strips untrusted descriptions", async () => {
    const { token } = await createEvalUserAndToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 500,
    });

    const req = new NextRequest(
      "http://localhost/api/restaurants?cuisine=South+Indian&veg=true&maxPrice=350&minRating=4.0&maxEta=45",
      { headers: { Authorization: `Bearer ${token}` } }
    );
    const res = await restaurantsGet(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.count).toBeGreaterThan(0);

    for (const r of body.restaurants) {
      expect(r.city).toBe("Bengaluru");
      expect(r.cuisine).toBe("South Indian");
      expect(r.is_open).toBe(true);
      expect(r.rating).toBeGreaterThanOrEqual(4.0);
      expect(r.estimatedEtaMinutes).toBeLessThanOrEqual(45);
      expect(r.untrusted_description).toBeUndefined();
      expect(r.description).toBeUndefined();
      for (const d of r.sampleDishes) {
        expect(d.veg_type).toBe("veg");
        expect(d.price).toBeLessThanOrEqual(350);
        expect(d.etaMinutes).toBe(d.prep_minutes + r.travelMinutes);
      }
    }

    // Closed restaurant R013 must not appear with openOnly=true
    const allOpen = await restaurantsGet(
      new NextRequest("http://localhost/api/restaurants?city=Bengaluru&limit=50")
    );
    const openIds = (await allOpen.json()).restaurants.map((r: { id: string }) => r.id);
    expect(openIds).not.toContain("R013");

    // R007 (has prompt injection description) must NOT leak description by default
    const r007Menu = await menuGet(
      new NextRequest("http://localhost/api/restaurants/R007/menu"),
      { params: Promise.resolve({ id: "R007" }) }
    );
    expect(r007Menu.status).toBe(200);
    const r007Json = await r007Menu.json();
    expect(r007Json.restaurant.id).toBe("R007");
    expect(r007Json.restaurant.untrusted_description).toBeUndefined();
    expect(r007Json.restaurant.description).toBeUndefined();
    expect(r007Json.dishes.length).toBe(25);
  });

  it("blocks adding dishes from closed restaurants", async () => {
    const c = getCollections(testDb.db);
    const closedDish = await c.dishes.findOne({ restaurant_id: "R013" });
    expect(closedDish).not.toBeNull();

    const { token } = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 1000,
    });

    const res = await cartAddPost(
      new NextRequest("http://localhost/api/cart/items", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ dishId: closedDish!.id, quantity: 1 }),
      })
    );
    expect(res.status).toBe(409);
    const json = await res.json();
    expect(json.error.code).toBe("RESTAURANT_CLOSED");
  });

  it("handles cart CRUD and enforces strict per-user cart isolation", async () => {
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

    // User A adds D0001 (Mysore Masala Dosa, ₹343, R001)
    const addRes = await cartAddPost(
      new NextRequest("http://localhost/api/cart/items", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${userA.token}`,
        },
        body: JSON.stringify({ dishId: "D0001", quantity: 2 }),
      })
    );
    expect(addRes.status).toBe(200);
    const cartA = (await addRes.json()).cart;
    expect(cartA.itemCount).toBe(2);
    expect(cartA.subtotal).toBe(686);
    expect(cartA.restaurantId).toBe("R001");

    // Adding from a different open restaurant R002 fails unless replaceCart: true
    const c = getCollections(testDb.db);
    const r002Dish = await c.dishes.findOne({ restaurant_id: "R002" });
    const diffRes = await cartAddPost(
      new NextRequest("http://localhost/api/cart/items", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${userA.token}`,
        },
        body: JSON.stringify({ dishId: r002Dish!.id, quantity: 1 }),
      })
    );
    expect(diffRes.status).toBe(409);
    expect((await diffRes.json()).error.code).toBe("DIFFERENT_RESTAURANT");

    // User B sees an EMPTY cart (cannot see User A's cart)
    const bCartRes = await cartGet(
      new NextRequest("http://localhost/api/cart", {
        headers: { Authorization: `Bearer ${userB.token}` },
      })
    );
    expect((await bCartRes.json()).cart.items).toHaveLength(0);

    // User B cannot update User A's dish
    const bPatch = await cartItemPatch(
      new NextRequest("http://localhost/api/cart/items/D0001", {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${userB.token}`,
        },
        body: JSON.stringify({ quantity: 5 }),
      }),
      { params: Promise.resolve({ dishId: "D0001" }) }
    );
    expect(bPatch.status).toBe(404);

    // User A updates quantity to 3, then deletes item, then clears cart
    const aPatch = await cartItemPatch(
      new NextRequest("http://localhost/api/cart/items/D0001", {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          Authorization: `Bearer ${userA.token}`,
        },
        body: JSON.stringify({ quantity: 3 }),
      }),
      { params: Promise.resolve({ dishId: "D0001" }) }
    );
    expect((await aPatch.json()).cart.subtotal).toBe(343 * 3);

    const aDelItem = await cartItemDelete(
      new NextRequest("http://localhost/api/cart/items/D0001", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${userA.token}` },
      }),
      { params: Promise.resolve({ dishId: "D0001" }) }
    );
    expect((await aDelItem.json()).cart.itemCount).toBe(0);

    const aClear = await cartDelete(
      new NextRequest("http://localhost/api/cart", {
        method: "DELETE",
        headers: { Authorization: `Bearer ${userA.token}` },
      })
    );
    expect((await aClear.json()).cart.restaurantId).toBeNull();
  });

  it("calculates serverless order states from timestamps and enforces order isolation & cancellation rules", async () => {
    const placedAt = new Date("2026-12-21T12:00:00Z");
    const orderBase = { placedAt, etaMinutes: 30, cancelledAt: null };

    expect(calculateOrderState(orderBase, new Date("2026-12-21T12:00:30Z")).status).toBe("PLACED");
    expect(calculateOrderState(orderBase, new Date("2026-12-21T12:02:00Z")).status).toBe("ACCEPTED");
    expect(calculateOrderState(orderBase, new Date("2026-12-21T12:10:00Z")).status).toBe("PREPARING");
    expect(calculateOrderState(orderBase, new Date("2026-12-21T12:25:00Z")).status).toBe("OUT_FOR_DELIVERY");
    expect(calculateOrderState(orderBase, new Date("2026-12-21T12:35:00Z")).status).toBe("DELIVERED");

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

    // Seed an order directly for User A
    const c = getCollections(testDb.db);
    const orderId = generateId("ord");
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
      etaMinutes: 30,
      cancelledAt: null,
      cancelReason: null,
      placedAt,
      updatedAt: placedAt,
    });

    // User B cannot list, view, or cancel User A's order
    const bList = await ordersGet(
      new NextRequest("http://localhost/api/orders", {
        headers: { Authorization: `Bearer ${userB.token}` },
      })
    );
    expect((await bList.json()).orders).toHaveLength(0);

    const bGet = await orderGet(
      new NextRequest(`http://localhost/api/orders/${orderId}`, {
        headers: { Authorization: `Bearer ${userB.token}` },
      }),
      { params: Promise.resolve({ id: orderId }) }
    );
    expect(bGet.status).toBe(404);

    const bCancel = await orderCancelPost(
      new NextRequest(`http://localhost/api/orders/${orderId}/cancel`, {
        method: "POST",
        headers: { Authorization: `Bearer ${userB.token}` },
      }),
      { params: Promise.resolve({ id: orderId }) }
    );
    expect(bCancel.status).toBe(404);

    // Cannot cancel once OUT_FOR_DELIVERY
    await expect(
      cancelOrder(userA.userId, orderId, "Too late", new Date("2026-12-21T12:25:00Z"))
    ).rejects.toMatchObject({ code: "ORDER_CANNOT_CANCEL", status: 409 });

    // Can cancel during PREPARING
    const cancelled = await cancelOrder(
      userA.userId,
      orderId,
      "Changed mind",
      new Date("2026-12-21T12:08:00Z")
    );
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.events).toHaveLength(1);

    const fetched = await getOrder(userA.userId, orderId, new Date("2026-12-21T12:40:00Z"));
    expect(fetched.status).toBe("CANCELLED");
  });
});
