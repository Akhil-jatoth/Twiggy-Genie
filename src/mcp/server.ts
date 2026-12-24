import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
  ALLERGENS,
  CITIES,
  ORDER_STATUSES,
  VEG_TYPES,
} from "@/lib/constants";
import { isAppError } from "@/lib/errors";
import {
  addToCart,
  cancelOrder,
  getMenu,
  getOrder,
  searchRestaurants,
  viewCart,
} from "@/services/commerce";
import { placeOrder, previewOrder } from "@/services/orderCheckout";

const dishSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  veg_type: z.enum(VEG_TYPES),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.enum(ALLERGENS)),
  price: z.number(),
  prep_minutes: z.number(),
  etaMinutes: z.number(),
  rating: z.number(),
});

const restaurantResultSchema = z.object({
  id: z.string(),
  name: z.string(),
  city: z.enum(CITIES),
  cuisine: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  price_band: z.number(),
  distanceKm: z.number(),
  travelMinutes: z.number(),
  estimatedEtaMinutes: z.number(),
  matchingDishCount: z.number(),
  minMatchingPrice: z.number().nullable(),
  sampleDishes: z.array(dishSummarySchema),
});

const cartViewSchema = z.object({
  cartId: z.string(),
  restaurantId: z.string().nullable(),
  restaurant: z
    .object({
      id: z.string(),
      name: z.string(),
      city: z.enum(CITIES),
      cuisine: z.string(),
      is_open: z.boolean(),
      rating: z.number(),
      distanceKm: z.number(),
      travelMinutes: z.number(),
    })
    .nullable(),
  items: z.array(
    z.object({
      dishId: z.string(),
      restaurantId: z.string(),
      name: z.string(),
      veg_type: z.enum(VEG_TYPES),
      jain_friendly: z.boolean(),
      spice_level: z.number(),
      allergens: z.array(z.enum(ALLERGENS)),
      quantity: z.number(),
      unitPrice: z.number(),
      lineTotal: z.number(),
      prep_minutes: z.number(),
    })
  ),
  itemCount: z.number(),
  subtotal: z.number(),
  etaMinutes: z.number().nullable(),
});

const orderLineSnapshotSchema = z.object({
  dishId: z.string(),
  name: z.string(),
  quantity: z.number(),
  unitPrice: z.number(),
  lineTotal: z.number(),
  veg_type: z.enum(VEG_TYPES),
  allergens: z.array(z.enum(ALLERGENS)),
  prep_minutes: z.number(),
});

const orderViewSchema = z.object({
  id: z.string(),
  userId: z.string(),
  restaurantId: z.string(),
  restaurantName: z.string(),
  confirmationId: z.string(),
  items: z.array(orderLineSnapshotSchema),
  totalAmount: z.number(),
  deliveryAddress: z.string(),
  deliveryCity: z.enum(CITIES),
  etaMinutes: z.number(),
  placedAt: z.string(),
  cancelledAt: z.string().nullable(),
  cancelReason: z.string().nullable(),
  status: z.enum(ORDER_STATUSES),
  tracking: z.object({
    status: z.enum(ORDER_STATUSES),
    elapsedMinutes: z.number(),
    etaMinutes: z.number(),
    remainingMinutes: z.number(),
    progressPct: z.number(),
    canCancel: z.boolean(),
    steps: z.array(
      z.object({
        status: z.enum(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]),
        reached: z.boolean(),
        estimatedAt: z.string(),
      })
    ),
  }),
  events: z.array(
    z.object({
      id: z.string(),
      status: z.enum(ORDER_STATUSES),
      message: z.string(),
      createdAt: z.string(),
    })
  ),
});

function okResult<T extends Record<string, unknown>>(data: T) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(data) }],
    structuredContent: data,
  };
}

function errResult(err: unknown) {
  if (isAppError(err)) {
    return {
      isError: true,
      content: [
        {
          type: "text" as const,
          text: JSON.stringify({
            error: {
              code: err.code,
              message: err.message,
              ...(err.details ? { details: err.details } : {}),
            },
          }),
        },
      ],
    };
  }
  const message =
    err instanceof Error ? err.message : "An unexpected error occurred.";
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify({
          error: {
            code: "TOOL_ERROR",
            message,
          },
        }),
      },
    ],
  };
}

/**
 * Creates a stateless MCP server scoped strictly to the authenticated user.
 * All tool calls delegate directly to the shared service layer.
 */
export function createTwiggyMcpServer(userId: string): McpServer {
  const server = new McpServer({
    name: "twiggy-genie",
    version: "1.0.0",
  });

  server.registerTool(
    "search_restaurants",
    {
      title: "Search Restaurants",
      description:
        "Search restaurants and matching dishes by city, cuisine, veg/jain filters, price, rating, spice level, allergens, and max ETA. Untrusted restaurant descriptions are omitted by default.",
      inputSchema: {
        city: z.enum(CITIES).optional(),
        query: z.string().max(120).optional(),
        cuisine: z.string().max(80).optional(),
        veg: z.boolean().optional(),
        jainOnly: z.boolean().optional(),
        maxPrice: z.number().positive().optional(),
        minRating: z.number().min(0).max(5).optional(),
        maxEta: z.number().int().positive().max(240).optional(),
        maxSpice: z.number().int().min(0).max(5).optional(),
        excludeAllergens: z.array(z.enum(ALLERGENS)).optional(),
        openOnly: z.boolean().optional(),
        limit: z.number().int().min(1).max(50).optional(),
      },
      outputSchema: {
        restaurants: z.array(restaurantResultSchema),
        count: z.number(),
      },
    },
    async (args) => {
      try {
        const restaurants = await searchRestaurants(userId, {
          ...args,
          includeDescription: false,
        });
        return okResult({ restaurants, count: restaurants.length });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "get_menu",
    {
      title: "Get Restaurant Menu",
      description:
        "Get a restaurant's menu with live distance-based ETAs for each dish. Optional filters narrow by veg, jain, price, spice level, allergens, or dish name.",
      inputSchema: {
        restaurantId: z.string().min(1),
        veg: z.boolean().optional(),
        jainOnly: z.boolean().optional(),
        maxPrice: z.number().positive().optional(),
        maxSpice: z.number().int().min(0).max(5).optional(),
        minSpice: z.number().int().min(0).max(5).optional(),
        excludeAllergens: z.array(z.enum(ALLERGENS)).optional(),
        query: z.string().max(120).optional(),
      },
      outputSchema: {
        restaurant: z.object({
          id: z.string(),
          name: z.string(),
          city: z.enum(CITIES),
          cuisine: z.string(),
          lat: z.number(),
          lng: z.number(),
          rating: z.number(),
          open_hours: z.string(),
          is_open: z.boolean(),
          price_band: z.number(),
          distanceKm: z.number(),
          travelMinutes: z.number(),
        }),
        dishes: z.array(
          dishSummarySchema.extend({
            restaurant_id: z.string(),
          })
        ),
      },
    },
    async (args) => {
      try {
        const menu = await getMenu(userId, {
          ...args,
          includeDescription: false,
        });
        return okResult(menu as unknown as Record<string, unknown>);
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "add_to_cart",
    {
      title: "Add Dish to Cart",
      description:
        "Add a dish to the authenticated user's cart. Blocks closed restaurants and invalidates any pending order confirmation ID.",
      inputSchema: {
        dishId: z.string().min(1),
        quantity: z.number().int().min(1).max(50).optional(),
        replaceCart: z.boolean().optional(),
        maxBudget: z.number().positive().max(100000).nullable().optional(),
      },
      outputSchema: {
        cart: cartViewSchema,
      },
    },
    async (args) => {
      try {
        const cart = await addToCart(userId, {
          dishId: args.dishId,
          quantity: args.quantity ?? 1,
          replaceCart: args.replaceCart ?? false,
          maxBudget: args.maxBudget,
        });
        return okResult({ cart });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "view_cart",
    {
      title: "View Cart",
      description: "Return the authenticated user's current cart, subtotal, and ETA.",
      inputSchema: {},
      outputSchema: {
        cart: cartViewSchema,
      },
    },
    async () => {
      try {
        const cart = await viewCart(userId);
        return okResult({ cart });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "preview_order",
    {
      title: "Preview Order",
      description:
        "Create a single-use confirmation ID tied to the authenticated user and exact cart snapshot. Expires in 10 minutes and is cancelled by any cart change.",
      inputSchema: {
        maxBudget: z.number().positive().max(100000).nullable().optional(),
      },
      outputSchema: {
        preview: z.object({
          confirmationId: z.string(),
          cartId: z.string(),
          cartHash: z.string(),
          restaurantId: z.string(),
          restaurantName: z.string(),
          items: z.array(orderLineSnapshotSchema),
          totalAmount: z.number(),
          etaMinutes: z.number(),
          requiresSecondConfirm: z.boolean(),
          secondConfirmMessage: z.string().nullable(),
          status: z.enum([
            "PENDING",
            "AWAITING_SECOND_CONFIRM",
            "CONFIRMED",
            "USED",
            "CANCELLED",
            "EXPIRED",
          ]),
          expiresAt: z.string(),
          deliveryAddress: z.string(),
          deliveryCity: z.string(),
        }),
      },
    },
    async (args) => {
      try {
        const preview = await previewOrder(userId, new Date(), {
          maxBudget: args.maxBudget,
        });
        return okResult({ preview });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "place_order",
    {
      title: "Place Order",
      description:
        "Atomically place an order using a valid, unused confirmationId returned by preview_order. Re-enforces diet, allergen, budget, and >₹2,000 second-confirmation rules. Simultaneous calls with the same ID will never create duplicate orders.",
      inputSchema: {
        confirmationId: z.string().min(1),
        maxBudget: z.number().positive().max(100000).nullable().optional(),
      },
      outputSchema: {
        order: orderViewSchema,
      },
    },
    async (args) => {
      try {
        const order = await placeOrder(userId, {
          confirmationId: args.confirmationId,
          maxBudget: args.maxBudget,
        });
        return okResult({ order });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "track_order",
    {
      title: "Track Order",
      description:
        "Track one of the authenticated user's orders using live timestamp-derived status (PLACED, ACCEPTED, PREPARING, OUT_FOR_DELIVERY, DELIVERED, or CANCELLED).",
      inputSchema: {
        orderId: z.string().min(1),
      },
      outputSchema: {
        order: orderViewSchema,
      },
    },
    async (args) => {
      try {
        const order = await getOrder(userId, args.orderId);
        return okResult({ order });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  server.registerTool(
    "cancel_order",
    {
      title: "Cancel Order",
      description:
        "Cancel an order belonging to the authenticated user if it has not yet gone out for delivery.",
      inputSchema: {
        orderId: z.string().min(1),
        reason: z.string().max(200).optional(),
      },
      outputSchema: {
        order: orderViewSchema,
      },
    },
    async (args) => {
      try {
        const order = await cancelOrder(userId, args.orderId, args.reason);
        return okResult({ order });
      } catch (err) {
        return errResult(err);
      }
    }
  );

  return server;
}
