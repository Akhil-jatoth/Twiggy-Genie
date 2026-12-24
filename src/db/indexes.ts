import type { Db } from "mongodb";
import { getCollections } from "./collections";

export async function ensureIndexes(db: Db): Promise<void> {
  const c = getCollections(db);

  await Promise.all([
    c.users.createIndex({ email: 1 }, { unique: true }),
    c.profiles.createIndex({ userId: 1 }, { unique: true }),
    c.otps.createIndex({ email: 1, sentAt: -1 }),
    c.otps.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    c.tokens.createIndex({ tokenHash: 1 }, { unique: true }),
    c.tokens.createIndex({ userId: 1, type: 1 }),
    c.tokens.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    c.restaurants.createIndex({ id: 1 }, { unique: true }),
    c.restaurants.createIndex({ city: 1, cuisine: 1, is_open: 1, rating: -1 }),
    c.dishes.createIndex({ id: 1 }, { unique: true }),
    c.dishes.createIndex({ restaurant_id: 1, veg_type: 1, jain_friendly: 1, price: 1 }),
    c.dishes.createIndex({ allergens: 1 }),
    c.carts.createIndex({ userId: 1 }, { unique: true }),
    c.cart_items.createIndex({ cartId: 1, dishId: 1 }, { unique: true }),
    c.cart_items.createIndex({ userId: 1 }),
    c.confirmations.createIndex({ userId: 1, status: 1, expiresAt: 1 }),
    c.confirmations.createIndex({ cartId: 1, status: 1 }),
    c.orders.createIndex({ userId: 1, placedAt: -1 }),
    c.orders.createIndex({ confirmationId: 1 }, { unique: true }),
    c.order_events.createIndex({ orderId: 1, createdAt: 1 }),
    c.favorite_alerts.createIndex({ userId: 1, dishId: 1 }, { unique: true }),
    c.favorite_alerts.createIndex({ dishId: 1, notifiedAt: 1, targetPrice: 1 }),
  ]);
}
