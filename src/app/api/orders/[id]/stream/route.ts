import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireAuth } from "@/lib/http";
import { getOrder } from "@/services/commerce";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Live Server-Sent Events (SSE) endpoint for tracking an order's timestamp-derived
 * status in real time without polling. Closes cleanly once DELIVERED/CANCELLED.
 */
export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth(req);
    const { id } = await context.params;

    // Validate ownership & existence before opening the SSE stream.
    const initialOrder = await getOrder(auth.user._id, id);

    const encoder = new TextEncoder();
    const intervalMs = 2000;
    const maxTicks = 60; // ~2 min per connection; EventSource auto-reconnects seamlessly

    const stream = new ReadableStream({
      async start(controller) {
        let closed = false;
        let ticks = 0;
        let timer: ReturnType<typeof setInterval> | null = null;

        const cleanup = () => {
          if (closed) return;
          closed = true;
          if (timer) clearInterval(timer);
          try {
            controller.close();
          } catch {
            // already closed
          }
        };

        const sendOrder = (order: typeof initialOrder) => {
          if (closed) return;
          controller.enqueue(
            encoder.encode(`event: order\ndata: ${JSON.stringify(order)}\n\n`)
          );
          if (order.status === "DELIVERED" || order.status === "CANCELLED") {
            controller.enqueue(encoder.encode("event: done\ndata: {}\n\n"));
            cleanup();
          }
        };

        req.signal.addEventListener("abort", cleanup);
        sendOrder(initialOrder);

        if (!closed) {
          timer = setInterval(async () => {
            if (closed) return;
            ticks += 1;
            if (ticks > maxTicks) {
              cleanup();
              return;
            }
            try {
              const latest = await getOrder(auth.user._id, id);
              sendOrder(latest);
            } catch {
              cleanup();
            }
          }, intervalMs);
        }
      },
    });

    return new NextResponse(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
      },
    });
  } catch (err) {
    return jsonError(err);
  }
}
