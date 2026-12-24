import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireAuth } from "@/lib/http";
import { getOrder } from "@/services/commerce";

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await requireAuth(req);
    const { id } = await context.params;
    const order = await getOrder(auth.user._id, id);
    return NextResponse.json({ order });
  } catch (err) {
    return jsonError(err);
  }
}
