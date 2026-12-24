import { getDb } from "@/db/client";
import { getCollections } from "@/db/collections";
import type { DishDoc, ProfileDoc } from "@/db/types";
import type { Allergen, Diet } from "@/lib/constants";
import { AppError } from "@/lib/errors";

export interface SafeAlternative {
  id: string;
  name: string;
  price: number;
  veg_type: DishDoc["veg_type"];
  jain_friendly: boolean;
  spice_level: number;
  rating: number;
}

export function isDishAllowedForDiet(
  dish: Pick<DishDoc, "veg_type" | "jain_friendly">,
  diet: Diet
): boolean {
  switch (diet) {
    case "veg":
      return dish.veg_type === "veg";
    case "jain":
      return dish.veg_type === "veg" && dish.jain_friendly === true;
    case "eggetarian":
      return dish.veg_type === "veg" || dish.veg_type === "egg";
    case "nonveg":
      return true;
  }
}

export function findBlockedAllergens(
  dish: Pick<DishDoc, "allergens">,
  userAllergens: Allergen[]
): Allergen[] {
  if (!userAllergens || userAllergens.length === 0) return [];
  const blocked = new Set(userAllergens);
  return dish.allergens.filter((a) => blocked.has(a));
}

export function resolveEffectiveBudget(
  profile: Pick<ProfileDoc, "defaultBudget"> | null,
  explicitMaxBudget?: number | null
): { limit: number | null; source: "request" | "profile" | null } {
  if (explicitMaxBudget !== undefined && explicitMaxBudget !== null) {
    return { limit: explicitMaxBudget, source: "request" };
  }
  if (profile?.defaultBudget !== undefined && profile?.defaultBudget !== null) {
    return { limit: profile.defaultBudget, source: "profile" };
  }
  return { limit: null, source: null };
}

async function suggestSafeAlternatives(
  restaurantId: string,
  profile: ProfileDoc,
  maxPrice?: number
): Promise<SafeAlternative[]> {
  const db = await getDb();
  const c = getCollections(db);
  const candidates = await c.dishes
    .find({ restaurant_id: restaurantId })
    .sort({ rating: -1, price: 1 })
    .toArray();

  return candidates
    .filter((d) => {
      if (!isDishAllowedForDiet(d, profile.diet)) return false;
      if (findBlockedAllergens(d, profile.allergens).length > 0) return false;
      if (maxPrice !== undefined && d.price > maxPrice) return false;
      return true;
    })
    .slice(0, 3)
    .map((d) => ({
      id: d.id,
      name: d.name,
      price: d.price,
      veg_type: d.veg_type,
      jain_friendly: d.jain_friendly,
      spice_level: d.spice_level,
      rating: d.rating,
    }));
}

/**
 * Enforces user diet and allergen rules against a single dish.
 * Throws a structured AppError with safe alternatives when blocked.
 */
export async function assertDishSafeForProfile(
  dish: DishDoc,
  profile: ProfileDoc | null,
  maxPriceHint?: number
): Promise<void> {
  if (!profile) return;

  const blockedAllergens = findBlockedAllergens(dish, profile.allergens);
  if (blockedAllergens.length > 0) {
    const alternatives = await suggestSafeAlternatives(
      dish.restaurant_id,
      profile,
      maxPriceHint
    );
    throw new AppError(
      "ALLERGEN_BLOCKED",
      `Blocked '${dish.name}' (${dish.id}) because it contains your allergen(s): ${blockedAllergens.join(", ")}.`,
      400,
      {
        dishId: dish.id,
        dishName: dish.name,
        blockedAllergens,
        userAllergens: profile.allergens,
        safeAlternatives: alternatives,
      }
    );
  }

  if (!isDishAllowedForDiet(dish, profile.diet)) {
    const reason =
      profile.diet === "jain" && dish.veg_type === "veg"
        ? "it is not Jain-friendly"
        : `it is '${dish.veg_type}'`;
    const alternatives = await suggestSafeAlternatives(
      dish.restaurant_id,
      profile,
      maxPriceHint
    );
    throw new AppError(
      "DIET_VIOLATION",
      `Blocked '${dish.name}' (${dish.id}) because your diet is '${profile.diet}' and ${reason}.`,
      400,
      {
        dishId: dish.id,
        dishName: dish.name,
        diet: profile.diet,
        dishVegType: dish.veg_type,
        jainFriendly: dish.jain_friendly,
        safeAlternatives: alternatives,
      }
    );
  }
}

/**
 * Enforces explicit request budget (if provided), otherwise profile defaultBudget.
 */
export async function assertBudgetAllowed(
  projectedTotal: number,
  profile: ProfileDoc | null,
  explicitMaxBudget?: number | null,
  restaurantId?: string | null
): Promise<void> {
  const { limit, source } = resolveEffectiveBudget(profile, explicitMaxBudget);
  if (limit === null) return;

  if (projectedTotal > limit) {
    const alternatives =
      profile && restaurantId
        ? await suggestSafeAlternatives(restaurantId, profile, limit)
        : [];
    throw new AppError(
      "BUDGET_EXCEEDED",
      `Order total ₹${projectedTotal} exceeds your ${source === "request" ? "stated" : "profile"} budget of ₹${limit} by ₹${projectedTotal - limit}.`,
      400,
      {
        projectedTotal,
        budget: limit,
        budgetSource: source,
        overBy: projectedTotal - limit,
        safeAlternatives: alternatives,
      }
    );
  }
}

/**
 * Re-checks every dish in a cart + total budget against the user's profile.
 */
export async function assertCartSafeForProfile(
  dishes: DishDoc[],
  totalAmount: number,
  profile: ProfileDoc | null,
  explicitMaxBudget?: number | null,
  restaurantId?: string | null
): Promise<void> {
  for (const dish of dishes) {
    await assertDishSafeForProfile(
      dish,
      profile,
      resolveEffectiveBudget(profile, explicitMaxBudget).limit ?? undefined
    );
  }
  await assertBudgetAllowed(totalAmount, profile, explicitMaxBudget, restaurantId);
}
