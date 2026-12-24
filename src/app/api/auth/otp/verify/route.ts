import { NextRequest, NextResponse } from "next/server";
import { jsonError, setSessionCookie } from "@/lib/http";
import { otpVerifySchema, verifyOtp } from "@/services/auth";

export async function POST(req: NextRequest) {
  try {
    const body = otpVerifySchema.parse(await req.json());
    const result = await verifyOtp(body.email, body.otp);

    const res = NextResponse.json({
      ok: true,
      isNewUser: result.isNewUser,
      hasPassword: Boolean(result.user.passwordHash),
      user: {
        id: result.user._id,
        email: result.user.email,
      },
      profile: result.profile,
    });

    setSessionCookie(res, result.sessionToken, result.expiresAt, req);
    return res;
  } catch (err) {
    return jsonError(err);
  }
}
