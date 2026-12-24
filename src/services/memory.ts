import { getDb } from "@/db/client";
import { getCollections } from "@/db/collections";

export interface UsualOrderSummary {
  orderCount: number;
  restaurantId: string;
  restaurantName: string;
  lastOrderedAt: string;
  totalAmount: number;
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    unitPrice: number;
  }>;
  signatureLabel: string;
}

/**
 * Derives "your usual" from the user's real past non-cancelled orders in MongoDB.
 * No extra collection needed; strictly scoped by userId.
 */
export async function getUserUsualOrder(
  userId: string
): Promise<UsualOrderSummary | null> {
  const db = await getDb();
  const c = getCollections(db);

  const pastOrders = await c.orders
    .find({ userId, cancelledAt: null })
    .sort({ placedAt: -1 })
    .limit(50)
    .toArray();

  if (pastOrders.length === 0) return null;

  const grouped = new Map<
    string,
    {
      count: number;
      latest: (typeof pastOrders)[number];
    }
  >();

  for (const order of pastOrders) {
    const key = [
      order.restaurantId,
      ...order.items
        .map((i) => `${i.dishId}:${i.quantity}`)
        .sort(),
    ].join("|");

    const existing = grouped.get(key);
    if (existing) {
      existing.count += 1;
      if (order.placedAt > existing.latest.placedAt) {
        existing.latest = order;
      }
    } else {
      grouped.set(key, { count: 1, latest: order });
    }
  }

  // Pick the most frequent order combination (breaking ties by most recent)
  let best: { count: number; latest: (typeof pastOrders)[number] } | null = null;
  for (const entry of grouped.values()) {
    if (
      !best ||
      entry.count > best.count ||
      (entry.count === best.count && entry.latest.placedAt > best.latest.placedAt)
    ) {
      best = entry;
    }
  }

  if (!best) return null;

  const restaurant = await c.restaurants.findOne({ id: best.latest.restaurantId });
  const restaurantName = restaurant?.name ?? best.latest.restaurantId;
  const items = best.latest.items.map((i) => ({
    dishId: i.dishId,
    name: i.name,
    quantity: i.quantity,
    unitPrice: i.unitPrice,
  }));

  const signatureLabel = items
    .map((i) => (i.quantity > 1 ? `${i.quantity}× ${i.name}` : i.name))
    .join(", ");

  return {
    orderCount: best.count,
    restaurantId: best.latest.restaurantId,
    restaurantName,
    lastOrderedAt: best.latest.placedAt.toISOString(),
    totalAmount: best.latest.totalAmount,
    items,
    signatureLabel,
  };
}
