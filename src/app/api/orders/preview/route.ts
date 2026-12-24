import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireAuth } from "@/lib/http";
import { previewOrder, previewOrderOptionsSchema } from "@/services/orderCheckout";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    let maxBudget: number | null | undefined;
    try {
      const text = await req.text();
      if (text.trim()) {
        const parsed = previewOrderOptionsSchema.parse(JSON.parse(text));
        maxBudget = parsed.maxBudget;
      }
    } catch {
      maxBudget = undefined;
    }
    const preview = await previewOrder(auth.user._id, new Date(), { maxBudget });
    return NextResponse.json({ preview });
  } catch (err) {
    return jsonError(err);
  }
}
