import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireAuth } from "@/lib/http";
import { clearCart, viewCart } from "@/services/commerce";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    const cart = await viewCart(auth.user._id);
    return NextResponse.json({ cart });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    const cart = await clearCart(auth.user._id);
    return NextResponse.json({ cart });
  } catch (err) {
    return jsonError(err);
  }
}
