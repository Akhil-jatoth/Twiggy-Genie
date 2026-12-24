import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { extractBearerToken, jsonError, requireAuth } from "@/lib/http";
import { runGenieAgent } from "@/services/agent";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const chatBodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant", "system"]),
        content: z.string().max(4000),
        previewConfirmationId: z.string().nullable().optional(),
        requiresSecondConfirm: z.boolean().optional(),
      })
    )
    .min(1, "At least one message is required."),
  stream: z.boolean().optional().default(true),
  hinglish: z.boolean().optional().default(false),
  explicitAction: z.enum(["confirm_order", "confirm_high_value"]).nullable().optional(),
  confirmationId: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    const body = chatBodySchema.parse(await req.json());

    // Prefer bearer token; if authenticated via httpOnly cookie, mint/pass the raw session token.
    const bearer = extractBearerToken(req);
    const sessionCookie = req.cookies.get("tg_session")?.value;
    const token = bearer ?? sessionCookie ?? "";

    const origin = req.nextUrl.origin;

    if (!body.stream) {
      const result = await runGenieAgent({
        userId: auth.user._id,
        token,
        messages: body.messages,
        explicitAction: body.explicitAction ?? null,
        confirmationId: body.confirmationId,
        hinglish: body.hinglish,
        stream: false,
        mcpBaseUrl: process.env.APP_BASE_URL || origin,
      });
      return NextResponse.json(result);
    }

    const encoder = new TextEncoder();
    const readable = new ReadableStream({
      async start(controller) {
        const emit = (event: unknown) => {
          controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
        };
        try {
          await runGenieAgent({
            userId: auth.user._id,
            token,
            messages: body.messages,
            explicitAction: body.explicitAction ?? null,
            confirmationId: body.confirmationId,
            hinglish: body.hinglish,
            stream: true,
            mcpBaseUrl: process.env.APP_BASE_URL || origin,
            onEvent: emit,
          });
        } catch (err) {
          emit({
            type: "error",
            data: {
              message:
                err instanceof Error ? err.message : "Genie failed to respond.",
            },
          });
        } finally {
          controller.close();
        }
      },
    });

    return new NextResponse(readable, {
      status: 200,
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
