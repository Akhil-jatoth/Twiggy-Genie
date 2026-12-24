import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";

export interface McpToolResult {
  isError: boolean;
  text: string;
  parsed: Record<string, unknown>;
}

export interface TwiggyMcpClient {
  listTools: () => Promise<
    Array<{
      name: string;
      description?: string;
      inputSchema: Record<string, unknown>;
    }>
  >;
  callTool: (
    name: string,
    args: Record<string, unknown>
  ) => Promise<McpToolResult>;
  close: () => Promise<void>;
}

export interface ConnectMcpOptions {
  baseUrl?: string;
  token: string;
  /** Optional custom fetch (used by tests to route straight into the Next.js /mcp handler). */
  fetchFn?: typeof fetch;
  /** Optional pre-built transport override. */
  transport?: Transport;
}

/**
 * Connects to Twiggy Genie's stateless /mcp endpoint via the official MCP Client
 * using the authenticated user's Bearer token.
 */
export async function connectTwiggyMcpClient(
  options: ConnectMcpOptions
): Promise<TwiggyMcpClient> {
  const baseUrl = (
    options.baseUrl ||
    process.env.APP_BASE_URL ||
    "http://localhost:3000"
  ).replace(/\/$/, "");
  const mcpUrl = new URL(`${baseUrl}/mcp`);

  const transport =
    options.transport ??
    new StreamableHTTPClientTransport(mcpUrl, {
      requestInit: {
        headers: {
          Authorization: `Bearer ${options.token}`,
        },
      },
      fetch: options.fetchFn,
    });

  const client = new Client(
    { name: "twiggy-genie-agent", version: "1.0.0" },
    { capabilities: {} }
  );

  await client.connect(transport);

  return {
    async listTools() {
      const res = await client.listTools();
      return res.tools.map((t) => ({
        name: t.name,
        description: t.description,
        inputSchema: t.inputSchema as unknown as Record<string, unknown>,
      }));
    },
    async callTool(name, args) {
      const res = await client.callTool({ name, arguments: args });
      const content = (res.content as Array<{ type: string; text?: string }>) || [];
      const text = content
        .filter((c) => c.type === "text" && typeof c.text === "string")
        .map((c) => c.text!)
        .join("\n");

      let parsed: Record<string, unknown> = {};
      try {
        parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
      } catch {
        parsed = { rawText: text };
      }

      if (
        !Object.keys(parsed).length &&
        res.structuredContent &&
        typeof res.structuredContent === "object"
      ) {
        parsed = res.structuredContent as Record<string, unknown>;
      }

      return {
        isError: Boolean(res.isError),
        text,
        parsed,
      };
    },
    async close() {
      await client.close().catch(() => {});
    },
  };
}
