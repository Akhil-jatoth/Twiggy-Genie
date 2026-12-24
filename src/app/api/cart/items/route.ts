import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireAuth } from "@/lib/http";
import { addToCart, addToCartSchema } from "@/services/commerce";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    const body = addToCartSchema.parse(await req.json());
    const cart = await addToCart(auth.user._id, body);
    return NextResponse.json({ cart });
  } catch (err) {
    return jsonError(err);
  }
}
