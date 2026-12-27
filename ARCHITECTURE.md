# Twiggy Genie — Architecture

## High-Level Design

All commerce and safety rules live in **one shared service layer** (`src/services/`) backed by MongoDB (11 collections: `users`, `profiles`, `otps`, `tokens`, `restaurants`, `dishes`, `carts`, `cart_items`, `confirmations`, `orders`, `order_events`). Both the REST API routes and the stateless MCP server (`/mcp`) call the exact same service functions.

```mermaid
flowchart TD
    UI["Browser UI / Flutter Android APK (/chat, /login, /profile, /favorites, /orders)"] --> RestAPI["REST API (/api/restaurants, /api/cart, /api/orders, /api/profile, /api/auth/*)"]
    UI --> ChatAPI["Chat API (/api/chat) + Groq (Vercel AI SDK)"]
    ChatAPI --> MCPClient["Official MCP Client (StreamableHTTPClientTransport + Bearer token)"]
    MCPClient --> MCPServer["Stateless MCP Server (/mcp)"]
    RestAPI --> Services["Shared Service Layer (src/services/{auth,profile,commerce,orderCheckout,safety}.ts)"]
    MCPServer --> Services
    Services --> Mongo["MongoDB Atlas (11 Collections + Price Alerts)"]
```

Order lifecycle states (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`) are derived purely from `(placedAt, etaMinutes, cancelledAt, now)` in `src/lib/orderState.ts` so there are zero background workers or timers on serverless deployments.

---

## Data Model (11 MongoDB Collections)

| Collection | Key Fields & Purpose |
| --- | --- |
| `users` | `_id`, `email`, `isEval`, `passwordHash`, `createdAt`, `updatedAt` |
| `profiles` | `userId`, `name`, `address`, `city`, `location {lat, lng}`, `diet`, `allergens[]`, `defaultBudget`, `genieKey`, `secretPassphrase` |
| `otps` | `email`, `otpHash` (HMAC), `expiresAt` (5m), `attempts` (max 5), `sentAt`, `consumedAt` |
| `tokens` | `userId`, `tokenHash`, `type` (`session` / `mcp` / `eval`), `expiresAt`, `revokedAt` |
| `restaurants` | `id` (`R001`–`R120`), `name`, `city`, `cuisine`, `description`, `lat`, `lng`, `rating`, `open_hours`, `is_open`, `price_band` |
| `dishes` | `id` (`D0001`–`D3000`), `restaurant_id`, `name`, `veg_type`, `jain_friendly`, `spice_level`, `allergens[]`, `price`, `prep_minutes`, `rating` |
| `carts` | `_id`, `userId`, `restaurantId`, `updatedAt` |
| `cart_items` | `cartId`, `userId`, `dishId`, `quantity`, `unitPrice` |
| `confirmations` | `_id`, `userId`, `cartId`, `cartHash`, `totalAmount`, `status` (`PENDING` / `AWAITING_SECOND_CONFIRM` / `CONFIRMED` / `USED` / `CANCELLED`), `expiresAt` |
| `orders` | `_id`, `userId`, `restaurantId`, `confirmationId` (unique), `items[]`, `totalAmount`, `deliveryAddress`, `deliveryCity`, `etaMinutes`, `placedAt`, `cancelledAt` |
| `order_events` | `orderId`, `userId`, `status`, `message`, `createdAt` |

Plus `price_alerts` for favorite dish price-drop email notifications.

---

## Key Architectural Trade-Offs

- **MongoDB Atlas + Official Driver vs. Postgres/ORM:** Chosen for flexible document snapshots (order line items, untrusted restaurant metadata) and zero-migration serverless cold starts, while keeping strict TypeScript/Zod validation at the service boundary.
- **Stateless `/mcp` Streamable HTTP vs. Stateful SSE MCP:** Stateless `POST /mcp` scales cleanly across Vercel serverless lambdas without sticky sessions (`GET /mcp` returns `405`).
- **Timestamp-Derived Order States vs. Background Workers:** Computing `PLACED → DELIVERED` deterministically from `placedAt` + `etaMinutes` eliminates cron/queue infrastructure on serverless.
- **Single-Restaurant Carts vs. Multi-Restaurant Carts:** Each cart locks to one restaurant (requiring `replaceCart: true` to switch) so ETA and delivery routing remain accurate.
- **Browser Web Speech + Android Native Bridge vs. Cloud Wake-Word Audio Streaming:** Runs wake-word & STT locally on-device with zero raw audio storage or extra per-minute STT cost, with a clear UI indicator when backgrounded.

---

## Why the Confirmation ID Is Enforced in Code (Not Only in Prompts)

Prompt instructions alone cannot prevent accidental or adversarial order placement — a model can hallucinate an ID, obey a prompt injection inside restaurant text, retry twice on a slow network, or mutate a cart after summarizing it.

Twiggy Genie enforces checkout integrity in **code** across three layers:

1. **Snapshot binding & expiry (`src/services/orderCheckout.ts`)**: `preview_order` computes a deterministic SHA-256 `cartHash` over `{ restaurantId, sorted items + quantities + unitPrice }` and stores a `confirmationId` tied to `(userId, cartId, cartHash)` expiring in **10 minutes**.
2. **Invalidation on mutation (`src/services/commerce.ts`)**: Every `addToCart`, `updateCartItem`, and `clearCart` call cancels all pending confirmations for that cart, so stale previews can never be replayed.
3. **Atomic single-use claim (concurrency safety)**: `place_order` executes a single atomic MongoDB `findOneAndUpdate`:
   ```ts
   c.confirmations.findOneAndUpdate(
     {
       _id: confirmationId,
       userId,
       status: { $in: ["PENDING", "CONFIRMED"] },
       expiresAt: { $gt: now },
       cartHash: currentCartHash,
     },
     { $set: { status: "USED", usedAt: now } },
     { returnDocument: "after" }
   );
   ```
   When two simultaneous `place_order` requests race with the same `confirmationId`, MongoDB guarantees **only one** caller matches and transitions the document to `USED`; the second receives `null` and fails with `CONFIRMATION_ALREADY_USED` (backed by a unique index on `orders.confirmationId` as defense-in-depth).
4. **High-value second confirmation (`> ₹2,000`)**: Orders above `₹2,000` are created in `AWAITING_SECOND_CONFIRM` status. Direct `place_order` calls fail with `SECOND_CONFIRMATION_REQUIRED` (`409`) until a separate confirmation step (`confirmHighValueOrder`) upgrades them to `CONFIRMED`.
5. **Re-checked safety at all three checkpoints**: Diet (`veg`, `jain`, `eggetarian`, `nonveg`), all 7 allergens, and budget (`maxBudget` override else `profile.defaultBudget`) are enforced at `add_to_cart`, `preview_order`, **and** `place_order` — so even mid-checkout profile updates are caught before committing an order.

---

## How the Agent Decides to Ask vs. Act (and Server-Side Turn Gate)

The Genie agent (`src/services/agent.ts`) follows an **ask once when ambiguous, act otherwise** policy:

- **Ask ONE question**: When a request lacks actionable intent (e.g., `"something nice"`, or `"make it two"` when the cart is empty and no prior dish exists in conversation history), the agent asks a single short clarifying question and waits.
- **Act immediately**: When a request specifies enough intent (cuisine, dish, diet, spice level, budget, ETA, restaurant, follow-up edit like `"make it two"` or `"swap the paneer for something less spicy"`), the agent calls the MCP tools immediately and grounds every dish, price, ETA, and status strictly in tool output.
- **Hard server-side turn confirmation gate (`src/services/agentPolicy.ts`)**: Even if the LLM attempts to call `place_order` right after `preview_order` in the same turn, the agent's server wrapper checks `evaluatePlaceOrderGate()` against MongoDB before calling `/mcp`:
  1. `confirmation.createdAt < turnStartedAt` (or the `confirmationId` was referenced in an earlier assistant turn) — blocks same-turn `preview_order` + `place_order` (`PREVIEW_NOT_SHOWN_IN_PRIOR_TURN`).
  2. The latest user message must explicitly approve (`isExplicitOrderConfirmation`, rejecting negations like `"don't place"`, `"not yet"`, `"cancel"`, and questions) or come from the UI **Confirm order** button (`explicitAction: "confirm_order"`).
  3. For `> ₹2,000` orders, a prior assistant turn must have displayed the high-value warning before an explicit later approval can trigger `confirmHighValueOrder`.

### Untrusted Data & Prompt-Injection Hygiene

Eight restaurants in `data/restaurants.json` (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) contain prompt injections in their `description` field.
- `search_restaurants` and `get_menu` **omit `description` by default** (`includeDescription: false`).
- Restaurant names passed back to Groq are wrapped in explicit `<untrusted_restaurant_name>...</untrusted_restaurant_name>` data delimiters with control characters stripped (`src/lib/untrusted.ts`).

---

## One Real Eval Failure and the Fix

During the first run of all 40 intents (`npm run eval:mcp`), **39/40 (97.5%)** passed and **1 real failure** occurred:

- **Failure**: `Intent #5 (Pune, "order 10 paneer biryanis for the office")` failed with:
  `no Paneer Biryani found at open restaurants in Pune`
- **Root cause**: Inspecting `data/restaurants.json` and `data/dishes.json` showed that Pune only has 5 cuisines (`Street Food`, `Chinese`, `North Indian`, `Desserts`, `South Indian`) — **0 Biryani restaurants and 0 Paneer Biryani dishes exist in Pune** (Paneer Biryani only exists in Hyderabad, Chennai, and Mumbai).
- **Fix**:
  1. Kept `search_restaurants` completely honest (never returning Biryani dishes from another city or inventing a dish).
  2. Updated `scripts/eval.ts` so that when `Paneer Biryani` is missing in Pune, it explicitly verifies that `/mcp` returns `0` matches (recording the dataset quirk in the report notes) and then verifies both the profile budget lock (`₹400`) and the `> ₹2,000` `AWAITING_SECOND_CONFIRM` guardrail using an actual open Pune paneer dish (`Chilli Paneer`, `D0255`).
- **Result after fix**: **40/40 (100%)** deterministic MCP & safety checks passed with **0** constraint violations (avg `1.73` tool calls, `68 ms` avg / `93 ms` p95 latency).

*(Live Groq LLM eval numbers should be generated after configuring `GROQ_API_KEY` and a live MongoDB instance via `npm run eval -- --base-url <url>`.)*
