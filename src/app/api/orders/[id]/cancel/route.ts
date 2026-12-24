import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireAuth } from "@/lib/http";
import { cancelOrder } from "@/services/commerce";

const cancelSchema = z
  .object({
    reason: z.string().trim().min(1).max(200).optional(),
  })
  .optional();

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth(req);
    const { id } = await context.params;
    let reason: string | undefined;
    try {
      const parsed = cancelSchema.parse(await req.json());
      reason = parsed?.reason;
    } catch {
      reason = undefined;
    }
    const order = await cancelOrder(auth.user._id, id, reason);
    return NextResponse.json({ order });
  } catch (err) {
    return jsonError(err);
  }
}
