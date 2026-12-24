import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireAuth } from "@/lib/http";
import { listOrders } from "@/services/commerce";
import { placeOrder, placeOrderSchema } from "@/services/orderCheckout";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    const orders = await listOrders(auth.user._id);
    return NextResponse.json({ orders });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    const body = placeOrderSchema.parse(await req.json());
    const order = await placeOrder(auth.user._id, body);
    return NextResponse.json({ order }, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
