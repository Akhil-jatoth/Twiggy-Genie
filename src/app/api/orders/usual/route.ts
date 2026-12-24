import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireAuth } from "@/lib/http";
import { getUserUsualOrder } from "@/services/memory";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    const usual = await getUserUsualOrder(auth.user._id);
    return NextResponse.json({ usual });
  } catch (err) {
    return jsonError(err);
  }
}
