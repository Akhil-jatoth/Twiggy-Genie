import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireAuth } from "@/lib/http";
import { removeFavoriteAlert } from "@/services/favorites";

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ dishId: string }> }
) {
  try {
    const auth = await requireAuth(req);
    const { dishId } = await context.params;
    await removeFavoriteAlert(auth.user._id, dishId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return jsonError(err);
  }
}
