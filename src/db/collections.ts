import type { Collection, Db } from "mongodb";
import type {
  CartDoc,
  CartItemDoc,
  ConfirmationDoc,
  DishDoc,
  FavoriteAlertDoc,
  OrderDoc,
  OrderEventDoc,
  OtpDoc,
  ProfileDoc,
  RestaurantDoc,
  TokenDoc,
  UserDoc,
} from "./types";

export interface AppCollections {
  users: Collection<UserDoc>;
  profiles: Collection<ProfileDoc>;
  otps: Collection<OtpDoc>;
  tokens: Collection<TokenDoc>;
  restaurants: Collection<RestaurantDoc>;
  dishes: Collection<DishDoc>;
  carts: Collection<CartDoc>;
  cart_items: Collection<CartItemDoc>;
  confirmations: Collection<ConfirmationDoc>;
  orders: Collection<OrderDoc>;
  order_events: Collection<OrderEventDoc>;
  favorite_alerts: Collection<FavoriteAlertDoc>;
}

export function getCollections(db: Db): AppCollections {
  return {
    users: db.collection<UserDoc>("users"),
    profiles: db.collection<ProfileDoc>("profiles"),
    otps: db.collection<OtpDoc>("otps"),
    tokens: db.collection<TokenDoc>("tokens"),
    restaurants: db.collection<RestaurantDoc>("restaurants"),
    dishes: db.collection<DishDoc>("dishes"),
    carts: db.collection<CartDoc>("carts"),
    cart_items: db.collection<CartItemDoc>("cart_items"),
    confirmations: db.collection<ConfirmationDoc>("confirmations"),
    orders: db.collection<OrderDoc>("orders"),
    order_events: db.collection<OrderEventDoc>("order_events"),
    favorite_alerts: db.collection<FavoriteAlertDoc>("favorite_alerts"),
  };
}
