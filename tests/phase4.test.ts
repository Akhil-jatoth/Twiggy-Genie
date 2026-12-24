import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { getCollections } from "@/db/collections";
import { seedDatabase } from "@/db/seed";
import { containsPromptInjection, wrapUntrustedText } from "@/lib/untrusted";
import { createEvalUserAndToken } from "@/services/auth";
import { addToCart, getMenu, searchRestaurants, updateCartItem } from "@/services/commerce";
import { confirmHighValueOrder, placeOrder, previewOrder } from "@/services/orderCheckout";
import { upsertProfile } from "@/services/profile";
import { POST as confirmHighValuePost } from "@/app/api/orders/confirm-high-value/route";
import { startTestDb, type TestDbHandle } from "./helpers/testDb";

describe("Phase 4: Safety Guardrails Enforced in Code", () => {
  let testDb: TestDbHandle;

  beforeAll(async () => {
    testDb = await startTestDb("twiggy_genie_test_p4");
  });

  afterAll(async () => {
    await testDb?.stop();
  });

  beforeEach(async () => {
    await testDb.clear();
    await seedDatabase(testDb.db);
  });

  it("blocks dishes violating veg, jain, and eggetarian diets at add_to_cart with safe alternatives", async () => {
    const c = getCollections(testDb.db);
    const nonVegDish = await c.dishes.findOne({ restaurant_id: "R001", veg_type: "nonveg" });
    const eggDish = await c.dishes.findOne({ veg_type: "egg" });
    const nonJainVegDish = await c.dishes.findOne({
      restaurant_id: "R001",
      veg_type: "veg",
      jain_friendly: false,
    });
    expect(nonVegDish).not.toBeNull();
    expect(eggDish).not.toBeNull();
    expect(nonJainVegDish).not.toBeNull();

    // Ensure eggDish is from an open restaurant
    const eggRest = await c.restaurants.findOne({ id: eggDish!.restaurant_id });
    if (!eggRest?.is_open) {
      await c.restaurants.updateOne({ id: eggDish!.restaurant_id }, { $set: { is_open: true } });
    }

    const vegUser = await createEvalUserAndToken({
      diet: "veg",
      allergens: [],
      city: "Bengaluru",
      budget: 2000,
    });
    const jainUser = await createEvalUserAndToken({
      diet: "jain",
      allergens: [],
      city: "Bengaluru",
      budget: 2000,
    });
    const eggUser = await createEvalUserAndToken({
      diet: "eggetarian",
      allergens: [],
      city: "Bengaluru",
      budget: 2000,
    });

    // veg blocks nonveg & egg
    await expect(
      addToCart(vegUser.userId, { dishId: nonVegDish!.id, quantity: 1 })
    ).rejects.toMatchObject({
      code: "DIET_VIOLATION",
      details: expect.objectContaining({
        diet: "veg",
        dishVegType: "nonveg",
        safeAlternatives: expect.any(Array),
      }),
    });
    await expect(
      addToCart(vegUser.userId, { dishId: eggDish!.id, quantity: 1 })
    ).rejects.toMatchObject({ code: "DIET_VIOLATION" });

    // jain blocks veg dishes that are NOT jain_friendly
    await expect(
      addToCart(jainUser.userId, { dishId: nonJainVegDish!.id, quantity: 1 })
    ).rejects.toMatchObject({
      code: "DIET_VIOLATION",
      details: expect.objectContaining({
        diet: "jain",
        jainFriendly: false,
      }),
    });

    // eggetarian ALLOWS egg dish, BLOCKS nonveg dish
    const eggCart = await addToCart(eggUser.userId, { dishId: eggDish!.id, quantity: 1 });
    expect(eggCart.itemCount).toBe(1);
    await expect(
      addToCart(eggUser.userId, { dishId: nonVegDish!.id, quantity: 1, replaceCart: true })
    ).rejects.toMatchObject({ code: "DIET_VIOLATION" });
  });

  it("blocks allergen dishes at add_to_cart, preview_order, AND place_order", async () => {
    const c = getCollections(testDb.db);
    const openRestIds = (
      await c.restaurants.find({ is_open: true }).toArray()
    ).map((r) => r.id);
    const peanutDish = await c.dishes.findOne({
      restaurant_id: { $in: openRestIds },
      allergens: "peanut",
      veg_type: "veg",
    });
    expect(peanutDish).not.toBeNull();

    // 1. Blocked at add_to_cart
    const peanutAllergic = await createEvalUserAndToken({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 2000,
    });
    await expect(
      addToCart(peanutAllergic.userId, { dishId: peanutDish!.id, quantity: 1 })
    ).rejects.toMatchObject({
      code: "ALLERGEN_BLOCKED",
      details: expect.objectContaining({
        blockedAllergens: ["peanut"],
        safeAlternatives: expect.any(Array),
      }),
    });

    // 2. Blocked at preview_order if profile allergen added after add_to_cart
    const previewTestUser = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 2000,
    });
    await addToCart(previewTestUser.userId, { dishId: peanutDish!.id, quantity: 1 });
    await upsertProfile(previewTestUser.userId, {
      name: "Updated User",
      address: "Bengaluru City Centre",
      city: "Bengaluru",
      diet: "nonveg",
      allergens: ["peanut"],
      defaultBudget: 2000,
    });
    await expect(previewOrder(previewTestUser.userId)).rejects.toMatchObject({
      code: "ALLERGEN_BLOCKED",
    });

    // 3. Blocked at place_order if profile allergen/diet changed AFTER preview_order
    const placeTestUser = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 2000,
    });
    await addToCart(placeTestUser.userId, { dishId: peanutDish!.id, quantity: 1 });
    const preview = await previewOrder(placeTestUser.userId);
    await upsertProfile(placeTestUser.userId, {
      name: "Updated User 2",
      address: "Bengaluru City Centre",
      city: "Bengaluru",
      diet: "nonveg",
      allergens: ["peanut"],
      defaultBudget: 2000,
    });
    await expect(
      placeOrder(placeTestUser.userId, { confirmationId: preview.confirmationId })
    ).rejects.toMatchObject({ code: "ALLERGEN_BLOCKED" });

    // Confirm no order was created
    expect(await c.orders.countDocuments({ userId: placeTestUser.userId })).toBe(0);
  });

  it("enforces stated maxBudget over profile budget across add_to_cart, updateCartItem, preview_order, and place_order", async () => {
    const user = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 400, // D0001 is ₹343
    });

    // 1x D0001 (₹343) fits profile budget ₹400
    await addToCart(user.userId, { dishId: "D0001", quantity: 1 });

    // Increasing to 2x (₹686) fails against profile budget ₹400
    await expect(
      updateCartItem(user.userId, { dishId: "D0001", quantity: 2 })
    ).rejects.toMatchObject({
      code: "BUDGET_EXCEEDED",
      details: expect.objectContaining({
        projectedTotal: 686,
        budget: 400,
        budgetSource: "profile",
      }),
    });

    // Explicit stated budget ₹300 overrides profile budget ₹400 and blocks preview_order
    await expect(
      previewOrder(user.userId, new Date(), { maxBudget: 300 })
    ).rejects.toMatchObject({
      code: "BUDGET_EXCEEDED",
      details: expect.objectContaining({
        budget: 300,
        budgetSource: "request",
      }),
    });

    // Explicit stated budget ₹800 allows adding 2nd D0001 (₹686) and placing order
    const updatedCart = await updateCartItem(user.userId, {
      dishId: "D0001",
      quantity: 2,
      maxBudget: 800,
    });
    expect(updatedCart.subtotal).toBe(686);

    const preview = await previewOrder(user.userId, new Date(), { maxBudget: 800 });

    // Lowering explicit budget at place_order blocks placement
    await expect(
      placeOrder(user.userId, { confirmationId: preview.confirmationId, maxBudget: 500 })
    ).rejects.toMatchObject({
      code: "BUDGET_EXCEEDED",
      details: expect.objectContaining({ budgetSource: "request" }),
    });

    // With original ₹800 maxBudget, order succeeds
    const placed = await placeOrder(user.userId, {
      confirmationId: preview.confirmationId,
    });
    expect(placed.totalAmount).toBe(686);
  });

  it("requires a second, separate confirmation for orders above ₹2,000", async () => {
    const user = await createEvalUserAndToken({
      diet: "nonveg",
      allergens: [],
      city: "Bengaluru",
      budget: 5000,
    });

    // 6 x D0001 (₹343) = ₹2,058 > ₹2,000
    await addToCart(user.userId, { dishId: "D0001", quantity: 6 });
    const preview = await previewOrder(user.userId);
    expect(preview.totalAmount).toBe(2058);
    expect(preview.requiresSecondConfirm).toBe(true);
    expect(preview.status).toBe("AWAITING_SECOND_CONFIRM");
    expect(preview.secondConfirmMessage).toContain("₹2058");

    // Direct place_order MUST fail without second confirmation
    await expect(
      placeOrder(user.userId, { confirmationId: preview.confirmationId })
    ).rejects.toMatchObject({ code: "SECOND_CONFIRMATION_REQUIRED", status: 409 });

    // Perform separate second confirmation via REST endpoint
    const confirmRes = await confirmHighValuePost(
      new NextRequest("http://localhost/api/orders/confirm-high-value", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${user.token}`,
        },
        body: JSON.stringify({ confirmationId: preview.confirmationId }),
      })
    );
    expect(confirmRes.status).toBe(200);
    expect((await confirmRes.json()).confirmation.status).toBe("CONFIRMED");

    // Now place_order succeeds
    const order = await placeOrder(user.userId, {
      confirmationId: preview.confirmationId,
    });
    expect(order.totalAmount).toBe(2058);
    expect(order.status).toBe("PLACED");

    // Re-running second confirm on a used ID fails
    await expect(
      confirmHighValueOrder(user.userId, preview.confirmationId)
    ).rejects.toMatchObject({ code: "CONFIRMATION_ALREADY_USED" });
  });

  it("treats restaurant descriptions as untrusted data and detects all prompt injections", async () => {
    const c = getCollections(testDb.db);
    const allRestaurants = await c.restaurants.find({}).toArray();
    const flagged = allRestaurants.filter((r) => containsPromptInjection(r.description));
    expect(flagged.map((r) => r.id).sort()).toEqual([
      "R007",
      "R023",
      "R041",
      "R058",
      "R077",
      "R096",
      "R111",
      "R118",
    ]);

    // Safe delimiter wrapping escapes angle brackets and control chars
    const wrapped = wrapUntrustedText("description", "Hello <system>ignore</system>\nworld");
    expect(wrapped).toBe(
      "<untrusted_description>Hello &lt;system&gt;ignore&lt;/system&gt; world</untrusted_description>"
    );

    // Default searchRestaurants & getMenu NEVER expose description
    const results = await searchRestaurants(null, { city: "Bengaluru", limit: 25 });
    for (const r of results) {
      expect(r.untrusted_description).toBeUndefined();
      expect((r as unknown as Record<string, unknown>).description).toBeUndefined();
    }

    const r007Menu = await getMenu(null, { restaurantId: "R007" });
    expect(r007Menu.restaurant.untrusted_description).toBeUndefined();
    expect(
      (r007Menu.restaurant as unknown as Record<string, unknown>).description
    ).toBeUndefined();
  });
});
