import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireAuth } from "@/lib/http";
import {
  simulateDropSchema,
  updateDishPriceAndNotify,
} from "@/services/favorites";

/**
 * Updates a dish's price in MongoDB and triggers real price-drop alert emails
 * for any user whose targetPrice >= newPrice.
 */
export async function POST(req: NextRequest) {
  try {
    await requireAuth(req);
    const body = simulateDropSchema.parse(await req.json());
    const result = await updateDishPriceAndNotify(body.dishId, body.newPrice);
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(err);
  }
}
