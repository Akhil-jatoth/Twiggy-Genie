import { z } from "zod";

export const APP_SCREENS = [
  "home",
  "chat",
  "orders",
  "tracking",
  "favorites",
  "profile",
  "settings",
] as const;

export type AppScreen = (typeof APP_SCREENS)[number];

export const appActionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("navigate"),
    screen: z.enum(APP_SCREENS),
    orderId: z.string().trim().min(1).max(64).optional(),
  }),
  z.object({
    type: z.literal("open_cart"),
  }),
  z.object({
    type: z.literal("close_cart"),
  }),
  z.object({
    type: z.literal("set_language"),
    mode: z.enum(["english", "hinglish", "hindi", "telugu"]),
  }),
  z.object({
    type: z.literal("new_chat"),
  }),
  z.object({
    type: z.literal("stop_assistant"),
  }),
]);

export type AppAction = z.infer<typeof appActionSchema>;

export function resolveScreenRoute(
  screen: AppScreen,
  orderId?: string
): string {
  switch (screen) {
    case "home":
      return "/";
    case "chat":
      return "/chat";
    case "orders":
      return "/orders";
    case "tracking":
      return orderId ? `/orders/${encodeURIComponent(orderId)}` : "/orders";
    case "favorites":
      return "/favorites";
    case "profile":
    case "settings":
      return "/profile";
  }
}

export function describeAppAction(action: AppAction): string {
  switch (action.type) {
    case "navigate":
      return `Navigating to ${action.screen}${action.orderId ? ` (${action.orderId})` : ""}`;
    case "open_cart":
      return "Opening live cart";
    case "close_cart":
      return "Closing live cart";
    case "set_language":
      return `Switching language mode to ${action.mode}`;
    case "new_chat":
      return "Starting a new conversation";
    case "stop_assistant":
      return "Returning assistant to standby";
  }
}
