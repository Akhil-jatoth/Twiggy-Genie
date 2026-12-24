import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, requireAuth } from "@/lib/http";
import { updateCartItem } from "@/services/commerce";

const patchSchema = z.object({
  quantity: z.number().int().min(0).max(50),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ dishId: string }> }
) {
  try {
    const auth = await requireAuth(req);
    const { dishId } = await context.params;
    const body = patchSchema.parse(await req.json());
    const cart = await updateCartItem(auth.user._id, {
      dishId,
      quantity: body.quantity,
    });
    return NextResponse.json({ cart });
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ dishId: string }> }
) {
  try {
    const auth = await requireAuth(req);
    const { dishId } = await context.params;
    const cart = await updateCartItem(auth.user._id, { dishId, quantity: 0 });
    return NextResponse.json({ cart });
  } catch (err) {
    return jsonError(err);
  }
}
