import { z } from "zod";
import { getDb } from "@/db/client";
import { getCollections } from "@/db/collections";
import type { FavoriteAlertDoc } from "@/db/types";
import { generateId } from "@/lib/crypto";
import { sendPriceAlertEmail } from "@/lib/email";
import { AppError } from "@/lib/errors";

export const upsertFavoriteAlertSchema = z.object({
  dishId: z.string().trim().min(1),
  targetPrice: z.number().int().positive().max(100000),
});

export const simulateDropSchema = z.object({
  dishId: z.string().trim().min(1),
  newPrice: z.number().int().positive().max(100000),
});

export interface FavoriteAlertView {
  id: string;
  dishId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  initialPrice: number;
  currentPrice: number;
  targetPrice: number;
  notifiedAt: string | null;
  status: "WATCHING" | "TARGET_REACHED";
  updatedAt: string;
}

function toView(doc: FavoriteAlertDoc, livePrice: number): FavoriteAlertView {
  const reached = livePrice <= doc.targetPrice || doc.notifiedAt !== null;
  return {
    id: doc._id,
    dishId: doc.dishId,
    dishName: doc.dishName,
    restaurantId: doc.restaurantId,
    restaurantName: doc.restaurantName,
    initialPrice: doc.initialPrice,
    currentPrice: livePrice,
    targetPrice: doc.targetPrice,
    notifiedAt: doc.notifiedAt ? doc.notifiedAt.toISOString() : null,
    status: reached ? "TARGET_REACHED" : "WATCHING",
    updatedAt: doc.updatedAt.toISOString(),
  };
}

export async function listFavoriteAlerts(userId: string): Promise<FavoriteAlertView[]> {
  const db = await getDb();
  const c = getCollections(db);

  const alerts = await c.favorite_alerts
    .find({ userId })
    .sort({ updatedAt: -1 })
    .toArray();
  if (alerts.length === 0) return [];

  const dishes = await c.dishes
    .find({ id: { $in: alerts.map((a) => a.dishId) } })
    .toArray();
  const priceMap = new Map(dishes.map((d) => [d.id, d.price]));

  return alerts.map((a) => toView(a, priceMap.get(a.dishId) ?? a.lastKnownPrice));
}

export async function upsertFavoriteAlert(
  userId: string,
  userEmail: string,
  rawInput: z.input<typeof upsertFavoriteAlertSchema>,
  now = new Date()
): Promise<{ alert: FavoriteAlertView; emailSent: boolean }> {
  const input = upsertFavoriteAlertSchema.parse(rawInput);
  const db = await getDb();
  const c = getCollections(db);

  const dish = await c.dishes.findOne({ id: input.dishId });
  if (!dish) {
    throw new AppError("DISH_NOT_FOUND", `Dish '${input.dishId}' was not found.`, 404);
  }
  const restaurant = await c.restaurants.findOne({ id: dish.restaurant_id });
  const restaurantName = restaurant?.name ?? dish.restaurant_id;

  const existing = await c.favorite_alerts.findOne({ userId, dishId: dish.id });
  const alreadyMet = dish.price <= input.targetPrice;

  let notifiedAt: Date | null = null;
  let emailSent = false;
  if (alreadyMet && !userEmail.endsWith("@twiggy-genie.local")) {
    await sendPriceAlertEmail({
      to: userEmail,
      dishName: dish.name,
      restaurantName,
      oldPrice: existing?.initialPrice ?? dish.price,
      newPrice: dish.price,
      targetPrice: input.targetPrice,
    });
    notifiedAt = now;
    emailSent = true;
  }

  const doc: FavoriteAlertDoc = {
    _id: existing?._id ?? generateId("fav"),
    userId,
    userEmail,
    dishId: dish.id,
    dishName: dish.name,
    restaurantId: dish.restaurant_id,
    restaurantName,
    initialPrice: existing?.initialPrice ?? dish.price,
    targetPrice: input.targetPrice,
    lastKnownPrice: dish.price,
    notifiedAt,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };

  await c.favorite_alerts.updateOne(
    { userId, dishId: dish.id },
    { $set: doc },
    { upsert: true }
  );

  return { alert: toView(doc, dish.price), emailSent };
}

export async function removeFavoriteAlert(
  userId: string,
  dishId: string
): Promise<void> {
  const db = await getDb();
  await getCollections(db).favorite_alerts.deleteOne({ userId, dishId });
}

/**
 * Updates a dish's price in MongoDB and emails every user whose favorite alert
 * targetPrice is >= newPrice and hasn't been notified yet.
 */
export async function updateDishPriceAndNotify(
  dishId: string,
  newPrice: number,
  now = new Date()
): Promise<{
  dishId: string;
  oldPrice: number;
  newPrice: number;
  notifiedCount: number;
  notifiedEmails: string[];
}> {
  const db = await getDb();
  const c = getCollections(db);

  const dish = await c.dishes.findOne({ id: dishId });
  if (!dish) {
    throw new AppError("DISH_NOT_FOUND", `Dish '${dishId}' was not found.`, 404);
  }

  const oldPrice = dish.price;
  await c.dishes.updateOne({ id: dishId }, { $set: { price: newPrice } });

  const matchingAlerts = await c.favorite_alerts
    .find({
      dishId,
      targetPrice: { $gte: newPrice },
      notifiedAt: null,
    })
    .toArray();

  const notifiedEmails: string[] = [];
  for (const alert of matchingAlerts) {
    if (!alert.userEmail.endsWith("@twiggy-genie.local")) {
      await sendPriceAlertEmail({
        to: alert.userEmail,
        dishName: alert.dishName,
        restaurantName: alert.restaurantName,
        oldPrice,
        newPrice,
        targetPrice: alert.targetPrice,
      });
      notifiedEmails.push(alert.userEmail);
    }
    await c.favorite_alerts.updateOne(
      { _id: alert._id },
      { $set: { lastKnownPrice: newPrice, notifiedAt: now, updatedAt: now } }
    );
  }

  return {
    dishId,
    oldPrice,
    newPrice,
    notifiedCount: notifiedEmails.length,
    notifiedEmails,
  };
}
