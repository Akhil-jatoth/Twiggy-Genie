import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireAuth } from "@/lib/http";

export async function GET(req: NextRequest) {
  try {
    const auth = await requireAuth(req);
    return NextResponse.json({
      user: {
        id: auth.user._id,
        email: auth.user.email,
        isEval: auth.user.isEval,
      },
      tokenType: auth.tokenType,
      profile: auth.profile,
    });
  } catch (err) {
    return jsonError(err);
  }
}
