import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireAuth } from "@/lib/http";
import {
  confirmHighValueOrder,
  confirmHighValueSchema,
} from "@/services/orderCheckout";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    const body = confirmHighValueSchema.parse(await req.json());
    const confirmation = await confirmHighValueOrder(
      auth.user._id,
      body.confirmationId
    );
    return NextResponse.json({ confirmation });
  } catch (err) {
    return jsonError(err);
  }
}
