import { NextRequest, NextResponse } from "next/server";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { getAuthFromRequest } from "@/lib/http";
import { createTwiggyMcpServer } from "@/mcp/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function jsonRpcError(status: number, code: number, message: string): NextResponse {
  return NextResponse.json(
    {
      jsonrpc: "2.0",
      error: { code, message },
      id: null,
    },
    { status }
  );
}

export async function POST(req: NextRequest): Promise<Response> {
  const auth = await getAuthFromRequest(req, ["session", "mcp", "eval"]);
  if (!auth) {
    return jsonRpcError(
      401,
      -32001,
      "Unauthorized. Provide a valid Bearer token in the Authorization header."
    );
  }

  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, // Stateless mode for serverless deployment
    enableJsonResponse: true,
  });

  const server = createTwiggyMcpServer(auth.user._id);

  try {
    await server.connect(transport);
    return await transport.handleRequest(req);
  } catch (err) {
    console.error("MCP request error:", err);
    return jsonRpcError(500, -32603, "Internal MCP server error.");
  } finally {
    await server.close().catch(() => {});
  }
}

export async function GET(): Promise<NextResponse> {
  return jsonRpcError(
    405,
    -32000,
    "Method not allowed. /mcp operates in stateless Streamable HTTP mode (use POST)."
  );
}

export async function DELETE(): Promise<NextResponse> {
  return jsonRpcError(
    405,
    -32000,
    "Method not allowed. /mcp is stateless and does not maintain sessions."
  );
}
