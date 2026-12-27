import { z } from "zod";
import { getDb } from "@/db/client";
import { getCollections } from "@/db/collections";
import type {
  CartDoc,
  DishDoc,
  OrderDoc,
  OrderEventDoc,
  OrderLineSnapshot,
  ProfileDoc,
  RestaurantDoc,
} from "@/db/types";
import {
  ALLERGENS,
  CITIES,
  CITY_CENTERS,
  type Allergen,
  type City,
  type OrderStatus,
} from "@/lib/constants";
import { generateId } from "@/lib/crypto";
import { AppError } from "@/lib/errors";
import {
  calculateEtaMinutes,
  estimateTravelMinutes,
  haversineDistanceKm,
  type GeoPoint,
} from "@/lib/geo";
import { calculateOrderState, type ComputedOrderState } from "@/lib/orderState";
import { assertBudgetAllowed, assertDishSafeForProfile } from "./safety";

export const searchRestaurantsSchema = z.object({
  city: z.enum(CITIES).optional(),
  query: z.string().trim().max(120).optional(),
  cuisine: z.string().trim().max(80).optional(),
  veg: z.boolean().optional(),
  jainOnly: z.boolean().optional(),
  maxPrice: z.number().positive().max(100000).optional(),
  minRating: z.number().min(0).max(5).optional(),
  maxEta: z.number().int().positive().max(240).optional(),
  excludeAllergens: z.array(z.enum(ALLERGENS)).optional(),
  maxSpice: z.number().int().min(0).max(5).optional(),
  openOnly: z.boolean().optional().default(true),
  includeDescription: z.boolean().optional().default(false),
  limit: z.number().int().min(1).max(50).optional().default(15),
  userLocation: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
});

export type SearchRestaurantsInput = z.input<typeof searchRestaurantsSchema>;

export const getMenuSchema = z.object({
  restaurantId: z.string().trim().min(1),
  veg: z.boolean().optional(),
  jainOnly: z.boolean().optional(),
  maxPrice: z.number().positive().max(100000).optional(),
  maxSpice: z.number().int().min(0).max(5).optional(),
  minSpice: z.number().int().min(0).max(5).optional(),
  excludeAllergens: z.array(z.enum(ALLERGENS)).optional(),
  query: z.string().trim().max(120).optional(),
  includeDescription: z.boolean().optional().default(false),
  userLocation: z
    .object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    })
    .optional(),
});

export type GetMenuInput = z.input<typeof getMenuSchema>;

export const addToCartSchema = z.object({
  dishId: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(50).default(1),
  replaceCart: z.boolean().optional().default(false),
  maxBudget: z.number().positive().max(100000).nullable().optional(),
});

export const updateCartItemSchema = z.object({
  dishId: z.string().trim().min(1),
  quantity: z.number().int().min(0).max(50),
  maxBudget: z.number().positive().max(100000).nullable().optional(),
});

export interface PublicRestaurant {
  id: string;
  name: string;
  city: City;
  cuisine: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
  untrusted_description?: string;
}

export interface SearchRestaurantResult extends PublicRestaurant {
  distanceKm: number;
  travelMinutes: number;
  estimatedEtaMinutes: number;
  matchingDishCount: number;
  minMatchingPrice: number | null;
  sampleDishes: Array<{
    id: string;
    name: string;
    veg_type: DishDoc["veg_type"];
    jain_friendly: boolean;
    spice_level: number;
    allergens: Allergen[];
    price: number;
    prep_minutes: number;
    etaMinutes: number;
    rating: number;
  }>;
}

export interface MenuDishResult {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: DishDoc["veg_type"];
  jain_friendly: boolean;
  spice_level: number;
  allergens: Allergen[];
  price: number;
  prep_minutes: number;
  etaMinutes: number;
  rating: number;
}

export interface MenuResult {
  restaurant: PublicRestaurant & {
    distanceKm: number;
    travelMinutes: number;
  };
  dishes: MenuDishResult[];
}

export interface CartViewItem {
  dishId: string;
  restaurantId: string;
  name: string;
  veg_type: DishDoc["veg_type"];
  jain_friendly: boolean;
  spice_level: number;
  allergens: Allergen[];
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  prep_minutes: number;
}

export interface CartView {
  cartId: string;
  restaurantId: string | null;
  restaurant: {
    id: string;
    name: string;
    city: City;
    cuisine: string;
    is_open: boolean;
    rating: number;
    distanceKm: number;
    travelMinutes: number;
  } | null;
  items: CartViewItem[];
  itemCount: number;
  subtotal: number;
  etaMinutes: number | null;
}

export interface OrderView {
  id: string;
  userId: string;
  restaurantId: string;
  restaurantName: string;
  confirmationId: string;
  items: OrderLineSnapshot[];
  totalAmount: number;
  deliveryAddress: string;
  deliveryCity: City;
  restaurantLocation: { lat: number; lng: number };
  deliveryLocation: { lat: number; lng: number };
  etaMinutes: number;
  placedAt: string;
  cancelledAt: string | null;
  cancelReason: string | null;
  status: OrderStatus;
  tracking: ComputedOrderState;
  events: Array<{
    id: string;
    status: OrderStatus;
    message: string;
    createdAt: string;
  }>;
}

export function toPublicRestaurant(
  r: RestaurantDoc,
  includeDescription = false
): PublicRestaurant {
  const base: PublicRestaurant = {
    id: r.id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    lat: r.lat,
    lng: r.lng,
    rating: r.rating,
    open_hours: r.open_hours,
    is_open: r.is_open,
    price_band: r.price_band,
  };
  if (includeDescription) {
    base.untrusted_description = r.description;
  }
  return base;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function resolveUserLocation(
  userId: string | null,
  explicitCity?: City,
  explicitLocation?: GeoPoint
): Promise<{ city: City | undefined; location: GeoPoint | undefined; profile: ProfileDoc | null }> {
  let profile: ProfileDoc | null = null;
  if (userId) {
    const db = await getDb();
    profile = await getCollections(db).profiles.findOne({ userId });
  }
  const city = explicitCity ?? profile?.city;
  const location =
    explicitLocation ??
    (profile?.city && (!explicitCity || explicitCity === profile.city)
      ? profile.location
      : city
        ? CITY_CENTERS[city]
        : undefined);
  return { city, location, profile };
}

function dishMatchesFilters(
  dish: DishDoc,
  filters: {
    veg?: boolean;
    jainOnly?: boolean;
    maxPrice?: number;
    maxSpice?: number;
    minSpice?: number;
    excludeAllergens?: Allergen[];
    query?: string;
    maxEta?: number;
    distanceKm?: number;
  }
): boolean {
  if (filters.veg === true && dish.veg_type !== "veg") return false;
  if (filters.jainOnly === true && !dish.jain_friendly) return false;
  if (filters.maxPrice !== undefined && dish.price > filters.maxPrice) return false;
  if (filters.maxSpice !== undefined && dish.spice_level > filters.maxSpice) return false;
  if (filters.minSpice !== undefined && dish.spice_level < filters.minSpice) return false;
  if (
    filters.excludeAllergens &&
    filters.excludeAllergens.length > 0 &&
    dish.allergens.some((a) => filters.excludeAllergens!.includes(a))
  ) {
    return false;
  }
  if (filters.query && filters.query.trim().length > 0) {
    const dishName = dish.name.toLowerCase();
    const q = filters.query.trim().toLowerCase();
    if (!dishName.includes(q)) {
      const stopWords = new Set(["the", "a", "an", "me", "all", "show", "some", "with", "for", "of"]);
      const rawTokens = q.split(/\s+/).filter(Boolean);
      const tokens = rawTokens.filter((t) => !stopWords.has(t));
      const effectiveTokens = tokens.length > 0 ? tokens : rawTokens;
      if (!effectiveTokens.every((t) => dishName.includes(t))) {
        return false;
      }
    }
  }
  if (filters.maxEta !== undefined && filters.distanceKm !== undefined) {
    if (calculateEtaMinutes(dish.prep_minutes, filters.distanceKm) > filters.maxEta) {
      return false;
    }
  }
  return true;
}

export async function searchRestaurants(
  userId: string | null,
  rawInput: SearchRestaurantsInput = {}
): Promise<SearchRestaurantResult[]> {
  const input = searchRestaurantsSchema.parse(rawInput);
  const db = await getDb();
  const c = getCollections(db);

  const { city, location } = await resolveUserLocation(
    userId,
    input.city,
    input.userLocation
  );

  const restaurantFilter: Record<string, unknown> = {};
  if (city) restaurantFilter.city = city;
  if (input.openOnly) restaurantFilter.is_open = true;
  if (input.cuisine) {
    restaurantFilter.cuisine = {
      $regex: new RegExp(`^${escapeRegex(input.cuisine)}$`, "i"),
    };
  }
  if (input.minRating !== undefined) {
    restaurantFilter.rating = { $gte: input.minRating };
  }

  const restaurants = await c.restaurants
    .find(restaurantFilter)
    .sort({ rating: -1 })
    .toArray();

  if (restaurants.length === 0) return [];

  const restaurantIds = restaurants.map((r) => r.id);
  const dishFilter: Record<string, unknown> = {
    restaurant_id: { $in: restaurantIds },
  };
  if (input.veg === true) dishFilter.veg_type = "veg";
  if (input.jainOnly === true) dishFilter.jain_friendly = true;
  if (input.maxPrice !== undefined) dishFilter.price = { $lte: input.maxPrice };
  if (input.maxSpice !== undefined) dishFilter.spice_level = { $lte: input.maxSpice };
  if (input.excludeAllergens && input.excludeAllergens.length > 0) {
    dishFilter.allergens = { $nin: input.excludeAllergens };
  }

  const allDishes = await c.dishes.find(dishFilter).toArray();

  const dishesByRest = new Map<string, DishDoc[]>();
  for (const dish of allDishes) {
    const arr = dishesByRest.get(dish.restaurant_id);
    if (arr) arr.push(dish);
    else dishesByRest.set(dish.restaurant_id, [dish]);
  }

  const hasDishFilters =
    input.veg !== undefined ||
    input.jainOnly !== undefined ||
    input.maxPrice !== undefined ||
    input.maxSpice !== undefined ||
    input.maxEta !== undefined ||
    (input.excludeAllergens !== undefined && input.excludeAllergens.length > 0);

  const queryLower = input.query?.trim().toLowerCase();
  const results: SearchRestaurantResult[] = [];

  for (const r of restaurants) {
    const origin = location ?? CITY_CENTERS[r.city];
    const distanceKm = haversineDistanceKm(origin, { lat: r.lat, lng: r.lng });
    const travelMinutes = estimateTravelMinutes(distanceKm);
    const restDishes = dishesByRest.get(r.id) ?? [];

    const restMatchesText =
      !queryLower ||
      r.name.toLowerCase().includes(queryLower) ||
      r.cuisine.toLowerCase().includes(queryLower);

    // Match dishes against structured filters (and text query if restaurant itself didn't match)
    let matchingDishes = restDishes.filter((d) =>
      dishMatchesFilters(d, {
        veg: input.veg,
        jainOnly: input.jainOnly,
        maxPrice: input.maxPrice,
        maxSpice: input.maxSpice,
        excludeAllergens: input.excludeAllergens,
        maxEta: input.maxEta,
        distanceKm,
        query: queryLower && !restMatchesText ? input.query : undefined,
      })
    );

    if (queryLower && restMatchesText && matchingDishes.length === 0 && !hasDishFilters) {
      matchingDishes = restDishes;
    }

    if (matchingDishes.length === 0) {
      if (hasDishFilters || queryLower) continue;
    }

    const sortedMatching = [...matchingDishes].sort((a, b) => b.rating - a.rating);
    const minPrep =
      sortedMatching.length > 0
        ? Math.min(...sortedMatching.map((d) => d.prep_minutes))
        : restDishes.length > 0
          ? Math.min(...restDishes.map((d) => d.prep_minutes))
          : 15;
    const estimatedEtaMinutes = calculateEtaMinutes(minPrep, distanceKm);

    if (input.maxEta !== undefined && estimatedEtaMinutes > input.maxEta) {
      continue;
    }

    results.push({
      ...toPublicRestaurant(r, input.includeDescription),
      distanceKm,
      travelMinutes,
      estimatedEtaMinutes,
      matchingDishCount: sortedMatching.length,
      minMatchingPrice:
        sortedMatching.length > 0
          ? Math.min(...sortedMatching.map((d) => d.price))
          : null,
      sampleDishes: sortedMatching.slice(0, 8).map((d) => ({
        id: d.id,
        name: d.name,
        veg_type: d.veg_type,
        jain_friendly: d.jain_friendly,
        spice_level: d.spice_level,
        allergens: d.allergens,
        price: d.price,
        prep_minutes: d.prep_minutes,
        etaMinutes: calculateEtaMinutes(d.prep_minutes, distanceKm),
        rating: d.rating,
      })),
    });
  }

  // Sort open first, then highest rating, then lowest ETA
  results.sort((a, b) => {
    if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
    if (b.rating !== a.rating) return b.rating - a.rating;
    return a.estimatedEtaMinutes - b.estimatedEtaMinutes;
  });

  return results.slice(0, input.limit);
}

export async function getMenu(
  userId: string | null,
  rawInput: GetMenuInput
): Promise<MenuResult> {
  const input = getMenuSchema.parse(rawInput);
  const db = await getDb();
  const c = getCollections(db);

  const restaurant = await c.restaurants.findOne({ id: input.restaurantId });
  if (!restaurant) {
    throw new AppError(
      "RESTAURANT_NOT_FOUND",
      `Restaurant '${input.restaurantId}' was not found.`,
      404
    );
  }

  const { location } = await resolveUserLocation(userId, restaurant.city, input.userLocation);
  const origin = location ?? CITY_CENTERS[restaurant.city];
  const distanceKm = haversineDistanceKm(origin, {
    lat: restaurant.lat,
    lng: restaurant.lng,
  });
  const travelMinutes = estimateTravelMinutes(distanceKm);

  const allDishes = await c.dishes
    .find({ restaurant_id: restaurant.id })
    .sort({ rating: -1, price: 1 })
    .toArray();

  const dishes = allDishes
    .filter((d) =>
      dishMatchesFilters(d, {
        veg: input.veg,
        jainOnly: input.jainOnly,
        maxPrice: input.maxPrice,
        maxSpice: input.maxSpice,
        minSpice: input.minSpice,
        excludeAllergens: input.excludeAllergens,
        query: input.query,
      })
    )
    .map((d) => ({
      id: d.id,
      restaurant_id: d.restaurant_id,
      name: d.name,
      veg_type: d.veg_type,
      jain_friendly: d.jain_friendly,
      spice_level: d.spice_level,
      allergens: d.allergens,
      price: d.price,
      prep_minutes: d.prep_minutes,
      etaMinutes: calculateEtaMinutes(d.prep_minutes, distanceKm),
      rating: d.rating,
    }));

  return {
    restaurant: {
      ...toPublicRestaurant(restaurant, input.includeDescription),
      distanceKm,
      travelMinutes,
    },
    dishes,
  };
}

export async function getOrCreateCart(
  userId: string,
  now = new Date()
): Promise<CartDoc> {
  const db = await getDb();
  const c = getCollections(db);

  const existing = await c.carts.findOne({ userId });
  if (existing) return existing;

  const cart: CartDoc = {
    _id: generateId("crt"),
    userId,
    restaurantId: null,
    updatedAt: now,
  };

  try {
    await c.carts.insertOne(cart);
    return cart;
  } catch {
    // Handle concurrent creation race safely
    const created = await c.carts.findOne({ userId });
    if (created) return created;
    throw new AppError("CART_ERROR", "Could not initialize cart.", 500);
  }
}

export async function invalidatePendingConfirmations(
  userId: string,
  cartId: string,
  now = new Date()
): Promise<void> {
  const db = await getDb();
  const c = getCollections(db);
  await c.confirmations.updateMany(
    {
      userId,
      cartId,
      status: { $in: ["PENDING", "AWAITING_SECOND_CONFIRM", "CONFIRMED"] },
    },
    { $set: { status: "CANCELLED", usedAt: null } }
  );
  // Touch cart timestamp so snapshots stay fresh
  await c.carts.updateOne({ _id: cartId, userId }, { $set: { updatedAt: now } });
}

export async function viewCart(userId: string): Promise<CartView> {
  const db = await getDb();
  const c = getCollections(db);

  const cart = await getOrCreateCart(userId);
  const rawItems = await c.cart_items
    .find({ cartId: cart._id, userId })
    .sort({ createdAt: 1 })
    .toArray();

  if (rawItems.length === 0) {
    return {
      cartId: cart._id,
      restaurantId: null,
      restaurant: null,
      items: [],
      itemCount: 0,
      subtotal: 0,
      etaMinutes: null,
    };
  }

  const dishIds = rawItems.map((i) => i.dishId);
  const [dishes, restaurant, profile] = await Promise.all([
    c.dishes.find({ id: { $in: dishIds } }).toArray(),
    cart.restaurantId
      ? c.restaurants.findOne({ id: cart.restaurantId })
      : Promise.resolve(null),
    c.profiles.findOne({ userId }),
  ]);

  const dishMap = new Map(dishes.map((d) => [d.id, d]));

  const items: CartViewItem[] = [];
  let subtotal = 0;
  let itemCount = 0;
  let maxPrep = 0;

  for (const item of rawItems) {
    const dish = dishMap.get(item.dishId);
    if (!dish) continue;
    const unitPrice = dish.price;
    const lineTotal = unitPrice * item.quantity;
    subtotal += lineTotal;
    itemCount += item.quantity;
    if (dish.prep_minutes > maxPrep) maxPrep = dish.prep_minutes;

    items.push({
      dishId: dish.id,
      restaurantId: dish.restaurant_id,
      name: dish.name,
      veg_type: dish.veg_type,
      jain_friendly: dish.jain_friendly,
      spice_level: dish.spice_level,
      allergens: dish.allergens,
      quantity: item.quantity,
      unitPrice,
      lineTotal,
      prep_minutes: dish.prep_minutes,
    });
  }

  let restaurantView: CartView["restaurant"] = null;
  let etaMinutes: number | null = null;
  if (restaurant) {
    const origin =
      profile?.city === restaurant.city
        ? profile.location
        : CITY_CENTERS[restaurant.city];
    const distanceKm = haversineDistanceKm(origin, {
      lat: restaurant.lat,
      lng: restaurant.lng,
    });
    const travelMinutes = estimateTravelMinutes(distanceKm);
    etaMinutes = calculateEtaMinutes(maxPrep || 15, distanceKm);
    restaurantView = {
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      is_open: restaurant.is_open,
      rating: restaurant.rating,
      distanceKm,
      travelMinutes,
    };
  }

  return {
    cartId: cart._id,
    restaurantId: restaurant?.id ?? cart.restaurantId,
    restaurant: restaurantView,
    items,
    itemCount,
    subtotal,
    etaMinutes,
  };
}

export async function addToCart(
  userId: string,
  rawInput: z.input<typeof addToCartSchema>,
  now = new Date()
): Promise<CartView> {
  const input = addToCartSchema.parse(rawInput);
  const db = await getDb();
  const c = getCollections(db);

  const dish = await c.dishes.findOne({ id: input.dishId });
  if (!dish) {
    throw new AppError(
      "DISH_NOT_FOUND",
      `Dish '${input.dishId}' was not found.`,
      404
    );
  }

  const restaurant = await c.restaurants.findOne({ id: dish.restaurant_id });
  if (!restaurant) {
    throw new AppError(
      "RESTAURANT_NOT_FOUND",
      `Restaurant '${dish.restaurant_id}' was not found.`,
      404
    );
  }

  if (!restaurant.is_open) {
    throw new AppError(
      "RESTAURANT_CLOSED",
      `${restaurant.name} (${restaurant.id}) is currently closed and cannot take orders.`,
      409,
      { restaurantId: restaurant.id, restaurantName: restaurant.name }
    );
  }

  const profile = await c.profiles.findOne({ userId });
  await assertDishSafeForProfile(
    dish,
    profile,
    input.maxBudget ?? profile?.defaultBudget ?? undefined
  );

  const cart = await getOrCreateCart(userId, now);
  const switchingRestaurant =
    Boolean(cart.restaurantId) && cart.restaurantId !== restaurant.id;

  if (switchingRestaurant && !input.replaceCart) {
    throw new AppError(
      "DIFFERENT_RESTAURANT",
      `Your cart already has items from ${cart.restaurantId}. Clear your cart or pass replaceCart: true to switch to ${restaurant.name} (${restaurant.id}).`,
      409,
      {
        currentRestaurantId: cart.restaurantId,
        requestedRestaurantId: restaurant.id,
      }
    );
  }

  // Compute projected cart total before mutating cart so budget failures leave cart untouched.
  let projectedTotal = dish.price * input.quantity;
  let existingItem = null;
  if (!switchingRestaurant) {
    const currentItems = await c.cart_items
      .find({ cartId: cart._id, userId })
      .toArray();
    const otherTotal = currentItems.reduce((sum, ci) => {
      if (ci.dishId === dish.id) {
        existingItem = ci;
        return sum;
      }
      return sum + ci.unitPrice * ci.quantity;
    }, 0);
    const nextQty = (existingItem ? (existingItem as { quantity: number }).quantity : 0) + input.quantity;
    projectedTotal = otherTotal + dish.price * nextQty;
  }

  await assertBudgetAllowed(projectedTotal, profile, input.maxBudget, restaurant.id);

  if (switchingRestaurant && input.replaceCart) {
    await c.cart_items.deleteMany({ cartId: cart._id, userId });
    existingItem = null;
  }

  await c.carts.updateOne(
    { _id: cart._id, userId },
    { $set: { restaurantId: restaurant.id, updatedAt: now } }
  );

  if (existingItem) {
    const item = existingItem as { _id: string; quantity: number };
    await c.cart_items.updateOne(
      { _id: item._id, userId },
      {
        $set: {
          quantity: item.quantity + input.quantity,
          unitPrice: dish.price,
          updatedAt: now,
        },
      }
    );
  } else {
    await c.cart_items.insertOne({
      _id: generateId("ci"),
      cartId: cart._id,
      userId,
      dishId: dish.id,
      restaurantId: restaurant.id,
      quantity: input.quantity,
      unitPrice: dish.price,
      createdAt: now,
      updatedAt: now,
    });
  }

  await invalidatePendingConfirmations(userId, cart._id, now);
  return viewCart(userId);
}

export async function updateCartItem(
  userId: string,
  rawInput: z.input<typeof updateCartItemSchema>,
  now = new Date()
): Promise<CartView> {
  const input = updateCartItemSchema.parse(rawInput);
  const db = await getDb();
  const c = getCollections(db);

  const cart = await getOrCreateCart(userId, now);
  const existing = await c.cart_items.findOne({
    cartId: cart._id,
    dishId: input.dishId,
    userId,
  });

  if (!existing) {
    throw new AppError(
      "CART_ITEM_NOT_FOUND",
      `Dish '${input.dishId}' is not in your cart.`,
      404
    );
  }

  if (input.quantity <= 0) {
    await c.cart_items.deleteOne({ _id: existing._id, userId });
    const remainingCount = await c.cart_items.countDocuments({
      cartId: cart._id,
      userId,
    });
    if (remainingCount === 0) {
      await c.carts.updateOne(
        { _id: cart._id, userId },
        { $set: { restaurantId: null, updatedAt: now } }
      );
    }
  } else {
    const [dish, profile, otherItems] = await Promise.all([
      c.dishes.findOne({ id: existing.dishId }),
      c.profiles.findOne({ userId }),
      c.cart_items
        .find({ cartId: cart._id, userId, dishId: { $ne: existing.dishId } })
        .toArray(),
    ]);
    if (dish && input.quantity > existing.quantity) {
      await assertDishSafeForProfile(
        dish,
        profile,
        input.maxBudget ?? profile?.defaultBudget ?? undefined
      );
      const projectedTotal =
        otherItems.reduce((sum, ci) => sum + ci.unitPrice * ci.quantity, 0) +
        dish.price * input.quantity;
      await assertBudgetAllowed(
        projectedTotal,
        profile,
        input.maxBudget,
        existing.restaurantId
      );
    }
    await c.cart_items.updateOne(
      { _id: existing._id, userId },
      { $set: { quantity: input.quantity, updatedAt: now } }
    );
  }

  await invalidatePendingConfirmations(userId, cart._id, now);
  return viewCart(userId);
}

export async function clearCart(userId: string, now = new Date()): Promise<CartView> {
  const db = await getDb();
  const c = getCollections(db);

  const cart = await getOrCreateCart(userId, now);
  await c.cart_items.deleteMany({ cartId: cart._id, userId });
  await c.carts.updateOne(
    { _id: cart._id, userId },
    { $set: { restaurantId: null, updatedAt: now } }
  );
  await invalidatePendingConfirmations(userId, cart._id, now);
  return viewCart(userId);
}

async function formatOrderView(
  order: OrderDoc,
  now = new Date()
): Promise<OrderView> {
  const db = await getDb();
  const c = getCollections(db);

  const [restaurant, profile, events] = await Promise.all([
    c.restaurants.findOne({ id: order.restaurantId }),
    c.profiles.findOne({ userId: order.userId }),
    c.order_events
      .find({ orderId: order._id, userId: order.userId })
      .sort({ createdAt: 1 })
      .toArray(),
  ]);

  const fallbackCenter = CITY_CENTERS[order.deliveryCity] ?? CITY_CENTERS.Hyderabad;
  const restaurantLocation = restaurant
    ? { lat: restaurant.lat, lng: restaurant.lng }
    : fallbackCenter;
  const deliveryLocation = profile?.location ?? fallbackCenter;

  const tracking = calculateOrderState(order, now);

  return {
    id: order._id,
    userId: order.userId,
    restaurantId: order.restaurantId,
    restaurantName: restaurant?.name ?? order.restaurantId,
    confirmationId: order.confirmationId,
    items: order.items,
    totalAmount: order.totalAmount,
    deliveryAddress: order.deliveryAddress,
    deliveryCity: order.deliveryCity,
    restaurantLocation,
    deliveryLocation,
    etaMinutes: order.etaMinutes,
    placedAt: order.placedAt.toISOString(),
    cancelledAt: order.cancelledAt ? order.cancelledAt.toISOString() : null,
    cancelReason: order.cancelReason,
    status: tracking.status,
    tracking,
    events: events.map((e) => ({
      id: e._id,
      status: e.status,
      message: e.message,
      createdAt: e.createdAt.toISOString(),
    })),
  };
}

export async function listOrders(
  userId: string,
  now = new Date()
): Promise<OrderView[]> {
  const db = await getDb();
  const c = getCollections(db);
  const orders = await c.orders
    .find({ userId })
    .sort({ placedAt: -1 })
    .toArray();
  return Promise.all(orders.map((o) => formatOrderView(o, now)));
}

export async function getOrder(
  userId: string,
  orderId: string,
  now = new Date()
): Promise<OrderView> {
  const db = await getDb();
  const c = getCollections(db);

  const order = await c.orders.findOne({ _id: orderId, userId });
  if (!order) {
    throw new AppError(
      "ORDER_NOT_FOUND",
      `Order '${orderId}' was not found.`,
      404
    );
  }
  return formatOrderView(order, now);
}

export async function cancelOrder(
  userId: string,
  orderId: string,
  reason = "Cancelled by user",
  now = new Date()
): Promise<OrderView> {
  const db = await getDb();
  const c = getCollections(db);

  const order = await c.orders.findOne({ _id: orderId, userId });
  if (!order) {
    throw new AppError(
      "ORDER_NOT_FOUND",
      `Order '${orderId}' was not found.`,
      404
    );
  }

  const state = calculateOrderState(order, now);
  if (state.status === "CANCELLED") {
    throw new AppError(
      "ORDER_ALREADY_CANCELLED",
      "This order has already been cancelled.",
      409
    );
  }
  if (!state.canCancel) {
    throw new AppError(
      "ORDER_CANNOT_CANCEL",
      `Order cannot be cancelled once it is ${state.status}.`,
      409,
      { status: state.status }
    );
  }

  await c.orders.updateOne(
    { _id: order._id, userId, cancelledAt: null },
    { $set: { cancelledAt: now, cancelReason: reason, updatedAt: now } }
  );

  const event: OrderEventDoc = {
    _id: generateId("oe"),
    orderId: order._id,
    userId,
    status: "CANCELLED",
    message: reason,
    createdAt: now,
  };
  await c.order_events.insertOne(event);

  const updated = await c.orders.findOne({ _id: order._id, userId });
  if (!updated) {
    throw new AppError("ORDER_NOT_FOUND", "Order not found after cancel.", 404);
  }
  return formatOrderView(updated, now);
}
