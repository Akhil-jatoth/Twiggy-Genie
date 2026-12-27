import { randomBytes } from "node:crypto";
import { z } from "zod";
import { getDb } from "@/db/client";
import { getCollections } from "@/db/collections";
import type { ProfileDoc } from "@/db/types";
import { ALLERGENS, CITIES, CITY_CENTERS, DIETS } from "@/lib/constants";
import { generateId } from "@/lib/crypto";

export function generateUniqueGenieKey(): string {
  const hex = randomBytes(6).toString("hex").toUpperCase();
  return `TG-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
}

export const profileInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120),
  address: z.string().trim().min(1, "Address is required.").max(300),
  city: z.enum(CITIES),
  location: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
  diet: z.enum(DIETS),
  allergens: z.array(z.enum(ALLERGENS)).default([]),
  defaultBudget: z.number().int().positive().max(100000).nullable().default(null),
  genieKey: z.string().trim().min(6).max(40).optional(),
  secretPassphrase: z.string().trim().max(80).nullable().optional(),
});

export type ProfileInput = z.input<typeof profileInputSchema>;

export async function getProfile(userId: string): Promise<ProfileDoc | null> {
  const db = await getDb();
  const c = getCollections(db);
  const profile = await c.profiles.findOne({ userId });
  if (profile && !profile.genieKey) {
    const genieKey = generateUniqueGenieKey();
    await c.profiles.updateOne({ userId }, { $set: { genieKey } });
    return { ...profile, genieKey };
  }
  return profile;
}

export async function upsertProfile(
  userId: string,
  rawInput: ProfileInput,
  now = new Date()
): Promise<ProfileDoc> {
  const input = profileInputSchema.parse(rawInput);
  const db = await getDb();
  const c = getCollections(db);

  const location = input.location ?? CITY_CENTERS[input.city];
  const allergens = [...new Set(input.allergens)];

  const existing = await c.profiles.findOne({ userId });
  const profile: ProfileDoc = {
    _id: existing?._id ?? generateId("prf"),
    userId,
    name: input.name,
    address: input.address,
    city: input.city,
    location,
    diet: input.diet,
    allergens,
    defaultBudget: input.defaultBudget,
    genieKey: input.genieKey ?? existing?.genieKey ?? generateUniqueGenieKey(),
    secretPassphrase:
      input.secretPassphrase !== undefined
        ? input.secretPassphrase || null
        : (existing?.secretPassphrase ?? null),
    updatedAt: now,
  };

  await c.profiles.updateOne(
    { userId },
    { $set: profile },
    { upsert: true }
  );

  return profile;
}
