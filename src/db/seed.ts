import fs from "fs";
import path from "path";
import type { Db } from "mongodb";
import { getCollections } from "./collections";
import { ensureIndexes } from "./indexes";
import type { DishDoc, RestaurantDoc } from "./types";

type RawRestaurant = Omit<RestaurantDoc, "_id">;
type RawDish = Omit<DishDoc, "_id">;

export interface SeedResult {
  restaurantsCount: number;
  dishesCount: number;
}

export async function seedDatabase(
  db: Db,
  dataDir: string = path.join(process.cwd(), "data")
): Promise<SeedResult> {
  await ensureIndexes(db);
  const c = getCollections(db);

  const restaurantsRaw: RawRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, "restaurants.json"), "utf8")
  );
  const dishesRaw: RawDish[] = JSON.parse(
    fs.readFileSync(path.join(dataDir, "dishes.json"), "utf8")
  );

  if (restaurantsRaw.length > 0) {
    const ops = restaurantsRaw.map((r) => ({
      updateOne: {
        filter: { _id: r.id },
        update: { $set: { ...r, _id: r.id } },
        upsert: true,
      },
    }));
    await c.restaurants.bulkWrite(ops, { ordered: false });
  }

  if (dishesRaw.length > 0) {
    const ops = dishesRaw.map((d) => ({
      updateOne: {
        filter: { _id: d.id },
        update: { $set: { ...d, _id: d.id } },
        upsert: true,
      },
    }));
    await c.dishes.bulkWrite(ops, { ordered: false });
  }

  return {
    restaurantsCount: restaurantsRaw.length,
    dishesCount: dishesRaw.length,
  };
}
