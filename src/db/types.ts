import type { Allergen, City, Diet, OrderStatus, VegType } from "@/lib/constants";

export interface UserDoc {
  _id: string;
  email: string;
  isEval: boolean;
  passwordHash?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface ProfileDoc {
  _id: string;
  userId: string;
  name: string;
  address: string;
  city: City;
  location: { lat: number; lng: number };
  diet: Diet;
  allergens: Allergen[];
  defaultBudget: number | null;
  genieKey?: string;
  secretPassphrase?: string | null;
  updatedAt: Date;
}

export interface OtpDoc {
  _id: string;
  email: string;
  otpHash: string;
  expiresAt: Date;
  attempts: number;
  maxAttempts: number;
  sentAt: Date;
  consumedAt: Date | null;
}

export type TokenType = "session" | "mcp" | "eval";

export interface TokenDoc {
  _id: string;
  userId: string;
  tokenHash: string;
  type: TokenType;
  expiresAt: Date;
  createdAt: Date;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
}

/** Exact field names matching data/restaurants.json */
export interface RestaurantDoc {
  _id: string;
  id: string;
  name: string;
  city: City;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

/** Exact field names matching data/dishes.json */
export interface DishDoc {
  _id: string;
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number; // 0 to 5 in real dataset
  allergens: Allergen[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export interface CartDoc {
  _id: string;
  userId: string;
  restaurantId: string | null;
  updatedAt: Date;
}

export interface CartItemDoc {
  _id: string;
  cartId: string;
  userId: string;
  dishId: string;
  restaurantId: string;
  quantity: number;
  unitPrice: number;
  createdAt: Date;
  updatedAt: Date;
}

export type ConfirmationStatus =
  | "PENDING"
  | "AWAITING_SECOND_CONFIRM"
  | "CONFIRMED"
  | "USED"
  | "CANCELLED"
  | "EXPIRED";

export interface OrderLineSnapshot {
  dishId: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  veg_type: VegType;
  allergens: Allergen[];
  prep_minutes: number;
}

export interface ConfirmationDoc {
  _id: string;
  userId: string;
  cartId: string;
  cartHash: string;
  restaurantId: string;
  itemsSnapshot: OrderLineSnapshot[];
  totalAmount: number;
  maxBudget?: number | null;
  requiresSecondConfirm: boolean;
  secondConfirmedAt: Date | null;
  status: ConfirmationStatus;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

export interface OrderDoc {
  _id: string;
  userId: string;
  restaurantId: string;
  confirmationId: string;
  items: OrderLineSnapshot[];
  totalAmount: number;
  deliveryAddress: string;
  deliveryCity: City;
  deliveryLocation: { lat: number; lng: number };
  etaMinutes: number;
  cancelledAt: Date | null;
  cancelReason: string | null;
  placedAt: Date;
  updatedAt: Date;
}

export interface OrderEventDoc {
  _id: string;
  orderId: string;
  userId: string;
  status: OrderStatus;
  message: string;
  createdAt: Date;
}

export interface FavoriteAlertDoc {
  _id: string;
  userId: string;
  userEmail: string;
  dishId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  initialPrice: number;
  targetPrice: number;
  lastKnownPrice: number;
  notifiedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}
