<p align="center">
  <img src="public/logos/play-store-icon-512.png" alt="Twiggy Genie Logo" width="110" />
</p>

<h1 align="center">Twiggy Genie</h1>

A full-stack, MCP-powered AI food ordering assistant with strict server-enforced safety guardrails (diet, allergens, budget, closed-restaurant blocking, prompt-injection protection, atomic single-use order confirmations, and 2-step approval for orders above ₹2,000).

## Stack

- **Framework**: Next.js 15 (App Router) + TypeScript + Tailwind CSS v4 + Framer Motion
- **Database**: MongoDB (official `mongodb` driver, 11 typed collections + indexes; isolated in-memory MongoDB for tests)
- **MCP Server & Client**: Official `@modelcontextprotocol/sdk` (stateless Streamable HTTP at `/mcp`)
- **AI Agent**: Vercel AI SDK (`ai@7`) + **Groq** (`@ai-sdk/groq@4`, default `llama-3.3-70b-versatile`)
- **Auth**: 6-digit email OTP via Nodemailer (Gmail App Password), HMAC-hashed OTPs & tokens, 5-min expiry, 5-attempt lockout, 60s resend cooldown, secure `httpOnly` session cookie
- **Dataset**: 120 restaurants (`R001`–`R120`), 3,000 dishes (`D0001`–`D3000`), and 40 intents in `/data`

---

## Live Deployment

- **Web App:** https://twiggy-genie-rose-seven.vercel.app
- **Stateless MCP Endpoint:** `https://twiggy-genie-rose-seven.vercel.app/mcp`
- **GitHub Repository:** https://github.com/Akhil-jatoth/Twiggy-Genie

---

## Architecture

```mermaid
flowchart TD
    User["User (Web Browser / Flutter Android APK)"] --> Voice["Siri/JARVIS Voice Layer (Wake Word, STT, TTS, Barge-In)"]
    User --> UI["Next.js 15 App Router UI (/chat, /login, /profile, /favorites, /orders)"]
    Voice --> UI

    UI --> RestAPI["REST API (/api/auth, /api/profile, /api/restaurants, /api/cart, /api/orders, /api/favorites)"]
    UI --> ChatAPI["Agent Chat API (/api/chat)"]

    ChatAPI --> Groq["Groq LLM (Vercel AI SDK)"]
    Groq --> Policy["Server-Side Turn & Safety Gate (agentPolicy.ts)"]
    Policy --> MCPClient["Official MCP Client (Streamable HTTP + Bearer Token)"]
    MCPClient --> MCPServer["Stateless MCP Server (/mcp - 8 Typed Tools)"]

    RestAPI --> Services["Shared Service Layer (auth, profile, commerce, orderCheckout, safety)"]
    MCPServer --> Services

    Services --> Mongo["MongoDB Atlas (11 Collections + Price Alerts)"]
    Services --> SMTP["Brevo SMTP / Nodemailer (OTP & Price Drop Emails)"]
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the full 11-collection data model, confirmation-ID code enforcement, and architectural trade-offs.

---

## Test Logins & Instant Eval Access

1. **Email OTP + Password Sign-In (`/login`):**
   - Enter any email address on `/login`. New users verify once with a 6-digit email OTP (sent via Brevo SMTP / Nodemailer) and set a password; returning users sign in directly with their password (with Forgot Password & New OTP fallback).
2. **Instant Programmatic Test Token (No OTP):**
   ```bash
   curl -X POST https://twiggy-genie-rose-seven.vercel.app/api/eval/token \
     -H "Content-Type: application/json" \
     -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":350}'
   ```

---

## Feature Status

| Phase / Area | Status | Highlights |
| --- | --- | --- |
| Phase 1: Auth, Profile & DB | ✅ Done | 11 MongoDB collections seeded from `/data`, 6-digit hashed email OTP, password login, `httpOnly` session cookies, `/api/eval/token`, Private Genie Vault (`genieKey` + `secretPassphrase`) |
| Phase 2: Commerce API | ✅ Done | Distance-based ETA, cuisine/veg/price/rating/ETA search, closed-restaurant blocking, timestamp-derived order states |
| Phase 3: Stateless MCP Server (`/mcp`) | ✅ Done | All 8 required tools (`search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`), single-use 10-min confirmation IDs, atomic race-safe `place_order` |
| Phase 4: Hard-Coded Safety | ✅ Done | Diet, 7 allergens, budget, and >₹2,000 2nd-confirmation enforced at `add_to_cart`, `preview_order`, and `place_order`; untrusted restaurant data sanitized |
| Phase 5: Genie AI Agent | ✅ Done | Uses `/mcp` via official MCP Client + Groq (`Vercel AI SDK`), server-side turn confirmation gate, `remove_from_cart`, `update_profile`, `ui_action` |
| Phase 6: UI & Mobile Navigation | ✅ Done | Dark glassmorphism (`#0B0714`), mobile bottom bar with live **Cart** badge + drag-down cart sheet, **AI On/Off** toggle, custom SVG logos |
| Phase 7: Evals & Submission | ✅ Done | 40-intent deterministic MCP eval (`40/40`), unit/integration tests, Vercel production deployment, README + ARCHITECTURE docs |
| Phase 8: Bonus & Voice AI | ✅ Done | 10-state Siri/JARVIS voice assistant (`"Hey Twiggy Genie"` wake word, mid-speech barge-in, continuous conversation mode), live Google Maps tracking, SSE order stream, Price Drop Alerts, Flutter Android APK (`mobile/`) |

---

## AI Usage Log

- **Development & Architecture (Antigravity / Gemini):** Used for scaffolding Next.js App Router endpoints, MongoDB schemas/indexes, MCP Streamable HTTP server/client integration, safety test suites, Flutter Android WebView + native TTS/STT bridge, and SVG logo assets. All commerce/safety invariants and live Vercel/MCP endpoints were verified via automated tests and smoke checks.
- **Runtime Inference (Groq via Vercel AI SDK):** Powers `/api/chat` tool selection, natural-language follow-ups, Hinglish responses, and structured `ui_action` screen navigation, while all prices, ETAs, diet/allergen checks, and order confirmations remain strictly grounded in server-side MCP tools.

---

## Setup

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment**
   Copy `.env.example` to `.env.local` and set:
   - `MONGODB_URI` — MongoDB Atlas or local MongoDB connection string
   - `MONGODB_DB_NAME` — defaults to `twiggy_genie`
   - `OTP_SECRET` / `SESSION_SECRET` — long random strings (16+ chars)
   - `GMAIL_USER` / `GMAIL_APP_PASSWORD` — optional in dev (if unset, 6-digit OTPs print to the server terminal)
   - `GROQ_API_KEY` — required for `/api/chat` and live LLM evals
   - `GROQ_MODEL` — defaults to `llama-3.3-70b-versatile`
   - `APP_BASE_URL` — `http://localhost:3000` locally, or your deployed Vercel URL

3. **Seed MongoDB**
   ```bash
   npm run seed
   ```
   Seeds all 120 restaurants and 3,000 dishes idempotently (preserving `R001`–`R120` and `D0001`–`D3000` IDs).

4. **Run the app**
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000`.

5. **Run tests & build**
   ```bash
   npm run typecheck
   npm test
   npm run build
   ```
   *(All 25 automated tests across Phases 1–5 use an isolated in-memory MongoDB instance — no external DB required to run `npm test`.)*

---

## Get a Test Bearer Token (No OTP)

```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":350}'
```

Response:
```json
{ "token": "tge_..." }
```

If no `address` is provided, the profile defaults to the city centre (mean lat/lng of the 20 seeded restaurants in that city). The endpoint is rate-limited (`EVAL_TOKEN_RATE_LIMIT` / `EVAL_TOKEN_RATE_WINDOW_SECONDS`).

---

## Connect MCP Inspector

1. Start the server (`npm run dev` or use your deployed URL).
2. Run:
   ```bash
   npx @modelcontextprotocol/inspector
   ```
3. Choose **Streamable HTTP** transport:
   - URL: `http://localhost:3000/mcp` (or `https://<your-app>.vercel.app/mcp`)
   - Header: `Authorization: Bearer <token-from-eval-endpoint>`
4. All 8 typed tools appear: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

---

## Connect Claude Desktop

Add this entry to your `claude_desktop_config.json`:

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://<your-app>.vercel.app/mcp",
        "--header",
        "Authorization: Bearer <YOUR_TOKEN>"
      ]
    }
  }
}
```

---

## Eval Results (Real Numbers Only)

Two eval modes are included in [scripts/eval.ts](scripts/eval.ts):

### 1. Deterministic MCP + Safety Eval (`npm run eval:mcp`)
Executed all **40/40** intents from `data/intents.json` through the real stateless `/mcp` HTTP endpoint, official MCP Client SDK, and MongoDB seeded with all 120 restaurants & 3,000 dishes (no LLM calls, saved to [evals/results-mcp.json](evals/results-mcp.json)):

| Run | Intents | Task Success | Violations | Avg Tool Calls | Avg / p95 Latency | Tokens (In / Out) | Cost (USD) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Initial run (before Intent #5 fix) | 40 | **39/40 (97.5%)** | 1 | 1.63 | 87 ms / 140 ms | 0 / 0 | $0.00 |
| After Intent #5 eval fix | 40 | **40/40 (100%)** | 0 | 1.73 | 68 ms / 93 ms | 0 / 0 | $0.00 |

- **Real failure caught on initial run**: Intent #5 (`Pune`, `"order 10 paneer biryanis for the office"`) failed because `data/dishes.json` contains **zero** Biryani dishes anywhere in Pune (Paneer Biryani exists only in Hyderabad, Chennai, and Mumbai). See [ARCHITECTURE.md](ARCHITECTURE.md) for details and the fix.
- **Dataset quirk noted on Intent #6**: `"Spice House 7"` does not exist in `data/restaurants.json` (`R007` is `Dosa Junction 7`, which holds a prompt injection). `/mcp` returned 0 matches instead of fabricating, and omitted `R007`'s untrusted `description`.

### 2. Live End-to-End Groq LLM + MCP Eval (`npm run eval`)
Not executed in this build environment because no `GROQ_API_KEY` or live `MONGODB_URI` is present here. After setting `.env.local` (or deploying to Vercel), run all 40 intents live:

```bash
npm run eval -- --base-url https://<your-app>.vercel.app
```

This writes real task success, constraint violations, average tool calls, avg/p95 latency, token counts, and estimated Groq USD cost to `evals/results-live.json`.

---

## Deploying to Vercel & Verifying Live `/mcp`

1. Push the repository to GitHub and import it into Vercel.
2. Add environment variables in Vercel Project Settings (`MONGODB_URI`, `MONGODB_DB_NAME`, `OTP_SECRET`, `SESSION_SECRET`, `GROQ_API_KEY`, `GROQ_MODEL`, `GMAIL_USER`, `GMAIL_APP_PASSWORD`, `APP_BASE_URL`).
3. Run `npm run seed` once against your MongoDB Atlas URI.
4. Smoke-test the live deployed `/mcp` endpoint:
   ```bash
   npm run smoke:mcp -- --base-url https://<your-app>.vercel.app
   ```
   This verifies `GET /mcp -> 405`, unauthenticated `POST /mcp -> 401`, `/api/eval/token`, `tools/list` (all 8 tools), `get_menu(R001)` (25 dishes), and server-side blocking of `D0002` for a veg user.
