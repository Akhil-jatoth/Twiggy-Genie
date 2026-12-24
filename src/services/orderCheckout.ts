import crypto from "crypto";
import { z } from "zod";
import { getDb } from "@/db/client";
import { getCollections } from "@/db/collections";
import type { ConfirmationDoc, OrderDoc, OrderEventDoc, OrderLineSnapshot } from "@/db/types";
import {
  CITY_CENTERS,
  CONFIRMATION_TTL_MS,
  HIGH_VALUE_THRESHOLD_INR,
} from "@/lib/constants";
import { generateId } from "@/lib/crypto";
import { AppError } from "@/lib/errors";
import {
  getOrder,
  invalidatePendingConfirmations,
  viewCart,
  type CartView,
  type OrderView,
} from "./commerce";
import { assertCartSafeForProfile } from "./safety";

export const placeOrderSchema = z.object({
  confirmationId: z.string().trim().min(1, "confirmationId is required."),
  maxBudget: z.number().positive().max(100000).nullable().optional(),
});

export const previewOrderOptionsSchema = z.object({
  maxBudget: z.number().positive().max(100000).nullable().optional(),
});

export const confirmHighValueSchema = z.object({
  confirmationId: z.string().trim().min(1, "confirmationId is required."),
});

export interface OrderPreviewResult {
  confirmationId: string;
  cartId: string;
  cartHash: string;
  restaurantId: string;
  restaurantName: string;
  items: OrderLineSnapshot[];
  totalAmount: number;
  etaMinutes: number;
  requiresSecondConfirm: boolean;
  secondConfirmMessage: string | null;
  status: ConfirmationDoc["status"];
  expiresAt: string;
  deliveryAddress: string;
  deliveryCity: string;
}

export interface HighValueConfirmResult {
  confirmationId: string;
  status: "CONFIRMED";
  totalAmount: number;
  secondConfirmedAt: string;
  expiresAt: string;
}

export function computeCartHash(cart: Pick<CartView, "restaurantId" | "items">): string {
  const canonical = {
    restaurantId: cart.restaurantId,
    items: [...cart.items]
      .map((i) => ({
        dishId: i.dishId,
        quantity: i.quantity,
        unitPrice: i.unitPrice,
      }))
      .sort((a, b) => a.dishId.localeCompare(b.dishId)),
  };
  return crypto.createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export async function previewOrder(
  userId: string,
  now = new Date(),
  options: { maxBudget?: number | null } = {}
): Promise<OrderPreviewResult> {
  const db = await getDb();
  const c = getCollections(db);

  const cart = await viewCart(userId);
  if (cart.items.length === 0 || !cart.restaurantId || !cart.restaurant) {
    throw new AppError(
      "CART_EMPTY",
      "Your cart is empty. Add at least one dish before previewing an order.",
      400
    );
  }

  const [restaurant, profile, liveDishes] = await Promise.all([
    c.restaurants.findOne({ id: cart.restaurantId }),
    c.profiles.findOne({ userId }),
    c.dishes.find({ id: { $in: cart.items.map((i) => i.dishId) } }).toArray(),
  ]);

  if (!restaurant || !restaurant.is_open) {
    throw new AppError(
      "RESTAURANT_CLOSED",
      `${cart.restaurant.name} (${cart.restaurantId}) is closed and cannot take orders.`,
      409,
      { restaurantId: cart.restaurantId }
    );
  }

  // Enforce diet, allergen, and budget guardrails at preview_order.
  await assertCartSafeForProfile(
    liveDishes,
    cart.subtotal,
    profile,
    options.maxBudget,
    restaurant.id
  );

  const deliveryCity = profile?.city ?? restaurant.city;
  const deliveryAddress = profile?.address ?? `${deliveryCity} City Centre`;

  const itemsSnapshot: OrderLineSnapshot[] = cart.items.map((item) => ({
    dishId: item.dishId,
    name: item.name,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    lineTotal: item.lineTotal,
    veg_type: item.veg_type,
    allergens: item.allergens,
    prep_minutes: item.prep_minutes,
  }));

  const cartHash = computeCartHash(cart);
  const totalAmount = cart.subtotal;
  const etaMinutes = cart.etaMinutes ?? 30;
  const requiresSecondConfirm = totalAmount > HIGH_VALUE_THRESHOLD_INR;
  const initialStatus: ConfirmationDoc["status"] = requiresSecondConfirm
    ? "AWAITING_SECOND_CONFIRM"
    : "PENDING";
  const secondConfirmMessage = requiresSecondConfirm
    ? `This order is ₹${totalAmount} (above ₹${HIGH_VALUE_THRESHOLD_INR}). A second, separate confirmation is required before placing the order.`
    : null;
  const expiresAt = new Date(now.getTime() + CONFIRMATION_TTL_MS);

  // Invalidate any prior active confirmations for this cart.
  await invalidatePendingConfirmations(userId, cart.cartId, now);

  const confirmationId = generateId("cnf");
  const doc: ConfirmationDoc = {
    _id: confirmationId,
    userId,
    cartId: cart.cartId,
    cartHash,
    restaurantId: restaurant.id,
    itemsSnapshot,
    totalAmount,
    maxBudget: options.maxBudget ?? null,
    requiresSecondConfirm,
    secondConfirmedAt: null,
    status: initialStatus,
    expiresAt,
    usedAt: null,
    createdAt: now,
  };

  await c.confirmations.insertOne(doc);

  return {
    confirmationId,
    cartId: cart.cartId,
    cartHash,
    restaurantId: restaurant.id,
    restaurantName: restaurant.name,
    items: itemsSnapshot,
    totalAmount,
    etaMinutes,
    requiresSecondConfirm,
    secondConfirmMessage,
    status: initialStatus,
    expiresAt: expiresAt.toISOString(),
    deliveryAddress,
    deliveryCity,
  };
}

/**
 * Separate, explicit second confirmation step required for orders above ₹2,000.
 */
export async function confirmHighValueOrder(
  userId: string,
  confirmationId: string,
  now = new Date()
): Promise<HighValueConfirmResult> {
  const id = confirmationId.trim();
  if (!id) {
    throw new AppError("CONFIRMATION_REQUIRED", "confirmationId is required.", 400);
  }

  const db = await getDb();
  const c = getCollections(db);

  const existing = await c.confirmations.findOne({ _id: id, userId });
  if (!existing) {
    throw new AppError(
      "CONFIRMATION_INVALID",
      "Confirmation ID is invalid or does not belong to your account.",
      404
    );
  }

  if (existing.status === "CANCELLED") {
    throw new AppError(
      "CONFIRMATION_CANCELLED",
      "This confirmation ID was cancelled because your cart changed.",
      409
    );
  }
  if (existing.status === "USED") {
    throw new AppError(
      "CONFIRMATION_ALREADY_USED",
      "This confirmation ID has already been used.",
      409
    );
  }
  if (existing.expiresAt.getTime() <= now.getTime()) {
    await c.confirmations.updateOne(
      { _id: id, userId, status: { $ne: "USED" } },
      { $set: { status: "EXPIRED" } }
    );
    throw new AppError(
      "CONFIRMATION_EXPIRED",
      "This confirmation ID has expired. Call preview_order again.",
      409
    );
  }
  if (existing.status !== "AWAITING_SECOND_CONFIRM") {
    throw new AppError(
      "SECOND_CONFIRMATION_NOT_NEEDED",
      "This order does not require a second confirmation.",
      409,
      { status: existing.status }
    );
  }

  const updated = await c.confirmations.findOneAndUpdate(
    {
      _id: id,
      userId,
      status: "AWAITING_SECOND_CONFIRM",
      expiresAt: { $gt: now },
    },
    { $set: { status: "CONFIRMED", secondConfirmedAt: now } },
    { returnDocument: "after" }
  );

  if (!updated) {
    throw new AppError(
      "CONFIRMATION_STATE_CHANGED",
      "Could not complete second confirmation because the preview state changed.",
      409
    );
  }

  return {
    confirmationId: updated._id,
    status: "CONFIRMED",
    totalAmount: updated.totalAmount,
    secondConfirmedAt: now.toISOString(),
    expiresAt: updated.expiresAt.toISOString(),
  };
}

export async function placeOrder(
  userId: string,
  rawInput: { confirmationId?: string; maxBudget?: number | null },
  now = new Date()
): Promise<OrderView> {
  const confirmationId = rawInput.confirmationId?.trim();
  if (!confirmationId) {
    throw new AppError(
      "CONFIRMATION_REQUIRED",
      "A valid confirmationId from preview_order is required before placing an order.",
      400
    );
  }

  const db = await getDb();
  const c = getCollections(db);

  const existing = await c.confirmations.findOne({ _id: confirmationId, userId });
  if (!existing) {
    throw new AppError(
      "CONFIRMATION_INVALID",
      "Confirmation ID is invalid or does not belong to your account.",
      404
    );
  }

  if (existing.status === "USED") {
    throw new AppError(
      "CONFIRMATION_ALREADY_USED",
      "This confirmation ID has already been used to place an order.",
      409
    );
  }

  if (existing.status === "CANCELLED") {
    throw new AppError(
      "CONFIRMATION_CANCELLED",
      "This confirmation ID was cancelled (likely because your cart changed). Call preview_order again.",
      409
    );
  }

  if (existing.expiresAt.getTime() <= now.getTime()) {
    await c.confirmations.updateOne(
      {
        _id: confirmationId,
        userId,
        status: { $in: ["PENDING", "CONFIRMED", "AWAITING_SECOND_CONFIRM"] },
      },
      { $set: { status: "EXPIRED" } }
    );
    throw new AppError(
      "CONFIRMATION_EXPIRED",
      "This confirmation ID has expired (10-minute limit). Call preview_order again.",
      409
    );
  }

  // Enforce mandatory second confirmation for high-value orders (> ₹2,000).
  if (
    existing.status === "AWAITING_SECOND_CONFIRM" ||
    (existing.requiresSecondConfirm && !existing.secondConfirmedAt)
  ) {
    throw new AppError(
      "SECOND_CONFIRMATION_REQUIRED",
      `Orders above ₹${HIGH_VALUE_THRESHOLD_INR} require a second, separate confirmation. Please confirm the ₹${existing.totalAmount} total via /api/orders/confirm-high-value before calling place_order.`,
      409,
      {
        confirmationId,
        totalAmount: existing.totalAmount,
        threshold: HIGH_VALUE_THRESHOLD_INR,
      }
    );
  }

  // Re-verify live cart matches the exact snapshot hash.
  const cart = await viewCart(userId);
  if (cart.items.length === 0 || !cart.restaurantId) {
    await c.confirmations.updateOne(
      { _id: confirmationId, userId, status: { $ne: "USED" } },
      { $set: { status: "CANCELLED" } }
    );
    throw new AppError(
      "CART_EMPTY",
      "Your cart is empty. Cannot place order.",
      409
    );
  }

  const currentCartHash = computeCartHash(cart);
  if (currentCartHash !== existing.cartHash) {
    await c.confirmations.updateOne(
      { _id: confirmationId, userId, status: { $ne: "USED" } },
      { $set: { status: "CANCELLED" } }
    );
    throw new AppError(
      "CART_CHANGED",
      "Your cart has changed since preview_order was called. Please call preview_order again.",
      409
    );
  }

  // Re-verify restaurant is still open and re-enforce diet, allergen & budget safety.
  const [restaurant, profile, liveDishes] = await Promise.all([
    c.restaurants.findOne({ id: cart.restaurantId }),
    c.profiles.findOne({ userId }),
    c.dishes.find({ id: { $in: cart.items.map((i) => i.dishId) } }).toArray(),
  ]);

  if (!restaurant || !restaurant.is_open) {
    throw new AppError(
      "RESTAURANT_CLOSED",
      `${restaurant?.name ?? cart.restaurantId} is currently closed and cannot accept orders.`,
      409
    );
  }

  await assertCartSafeForProfile(
    liveDishes,
    cart.subtotal,
    profile,
    rawInput.maxBudget ?? existing.maxBudget,
    restaurant.id
  );

  // Atomic single-document claim prevents concurrent double-orders even without transactions.
  const claimed = await c.confirmations.findOneAndUpdate(
    {
      _id: confirmationId,
      userId,
      status: { $in: ["PENDING", "CONFIRMED"] },
      expiresAt: { $gt: now },
      cartHash: currentCartHash,
    },
    { $set: { status: "USED", usedAt: now } },
    { returnDocument: "after" }
  );

  if (!claimed) {
    throw new AppError(
      "CONFIRMATION_ALREADY_USED",
      "This confirmation ID was already consumed or invalidated by a concurrent request.",
      409
    );
  }

  const deliveryCity = profile?.city ?? restaurant.city;
  const deliveryAddress = profile?.address ?? `${deliveryCity} City Centre`;
  const deliveryLocation = profile?.location ?? CITY_CENTERS[deliveryCity];

  const orderId = generateId("ord");
  const orderDoc: OrderDoc = {
    _id: orderId,
    userId,
    restaurantId: restaurant.id,
    confirmationId,
    items: existing.itemsSnapshot,
    totalAmount: existing.totalAmount,
    deliveryAddress,
    deliveryCity,
    deliveryLocation,
    etaMinutes: cart.etaMinutes ?? 30,
    cancelledAt: null,
    cancelReason: null,
    placedAt: now,
    updatedAt: now,
  };

  await c.orders.insertOne(orderDoc);

  const placedEvent: OrderEventDoc = {
    _id: generateId("oe"),
    orderId,
    userId,
    status: "PLACED",
    message: `Order placed at ${restaurant.name} for ₹${existing.totalAmount}.`,
    createdAt: now,
  };
  await c.order_events.insertOne(placedEvent);

  // Clear the cart now that the order is committed.
  await c.cart_items.deleteMany({ cartId: cart.cartId, userId });
  await c.carts.updateOne(
    { _id: cart.cartId, userId },
    { $set: { restaurantId: null, updatedAt: now } }
  );

  return getOrder(userId, orderId, now);
}
