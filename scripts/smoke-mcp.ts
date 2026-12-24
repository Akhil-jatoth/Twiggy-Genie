/**
 * Live /mcp endpoint smoke test.
 * Usage:
 *   npm run smoke:mcp -- --base-url https://your-app.vercel.app
 */

const idx = process.argv.indexOf("--base-url");
const baseUrl = (
  (idx !== -1 ? process.argv[idx + 1] : undefined) ||
  process.env.APP_BASE_URL ||
  "http://localhost:3000"
).replace(/\/$/, "");

async function mcpCall(token: string | null, body: Record<string, unknown>) {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  if (token) headers.authorization = `Bearer ${token}`;
  const res = await fetch(`${baseUrl}/mcp`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = { raw: text };
  }
  return { status: res.status, json };
}

function assert(cond: unknown, msg: string) {
  if (!cond) throw new Error(`Smoke test FAILED: ${msg}`);
}

async function main() {
  console.log(`Testing live Twiggy Genie MCP server at ${baseUrl} ...\n`);

  // 1. GET /mcp must return 405 (stateless)
  const getRes = await fetch(`${baseUrl}/mcp`);
  assert(getRes.status === 405, `Expected GET /mcp -> 405, got ${getRes.status}`);
  console.log("PASS  GET /mcp -> 405 (stateless)");

  // 2. Unauthenticated POST /mcp must return 401
  const unauth = await mcpCall(null, { jsonrpc: "2.0", id: 1, method: "tools/list" });
  assert(unauth.status === 401, `Expected unauth POST /mcp -> 401, got ${unauth.status}`);
  console.log("PASS  Unauthenticated POST /mcp -> 401");

  // 3. Mint eval token
  const tokRes = await fetch(`${baseUrl}/api/eval/token`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      diet: "veg",
      allergens: ["peanut"],
      city: "Bengaluru",
      budget: 500,
    }),
  });
  assert(tokRes.ok, `POST /api/eval/token failed with ${tokRes.status}`);
  const { token } = (await tokRes.json()) as { token: string };
  assert(typeof token === "string" && token.length > 20, "Invalid token returned");
  console.log("PASS  POST /api/eval/token minted bearer token");

  // 4. List all 8 tools
  const listRes = await mcpCall(token, { jsonrpc: "2.0", id: 2, method: "tools/list" });
  assert(listRes.status === 200, `tools/list HTTP ${listRes.status}`);
  const tools = ((listRes.json.result as { tools?: Array<{ name: string }> })?.tools || []).map(
    (t) => t.name
  );
  assert(tools.length === 8, `Expected 8 MCP tools, got ${tools.length}: ${tools.join(", ")}`);
  console.log(`PASS  tools/list returned all 8 tools: ${tools.join(", ")}`);

  // 5. get_menu on R001
  const menuRes = await mcpCall(token, {
    jsonrpc: "2.0",
    id: 3,
    method: "tools/call",
    params: { name: "get_menu", arguments: { restaurantId: "R001" } },
  });
  assert(menuRes.status === 200, `get_menu HTTP ${menuRes.status}`);
  const menuText = (menuRes.json.result as { content: Array<{ text: string }> }).content[0].text;
  const menu = JSON.parse(menuText) as { restaurant: { id: string }; dishes: unknown[] };
  assert(menu.restaurant.id === "R001" && menu.dishes.length === 25, "R001 menu mismatch");
  console.log("PASS  get_menu(R001) returned 25 dishes");

  // 6. Block non-veg dish D0002 for veg user
  const blocked = await mcpCall(token, {
    jsonrpc: "2.0",
    id: 4,
    method: "tools/call",
    params: { name: "add_to_cart", arguments: { dishId: "D0002", quantity: 1 } },
  });
  const blockedResult = blocked.json.result as { isError?: boolean; content: Array<{ text: string }> };
  assert(blockedResult.isError === true, "Expected D0002 to be blocked for veg user");
  console.log(`PASS  add_to_cart(D0002) blocked for veg user (${blockedResult.content[0].text.slice(0, 90)}...)`);

  console.log("\nAll live /mcp smoke checks PASSED!");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
