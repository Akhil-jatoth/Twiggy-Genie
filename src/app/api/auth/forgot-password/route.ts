import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, setSessionCookie } from "@/lib/http";
import { emailSchema, passwordSchema, resetPasswordWithOtp } from "@/services/auth";

const bodySchema = z.object({
  email: emailSchema,
  otp: z.string().trim().regex(/^\d{6}$/, "OTP must be 6 digits."),
  newPassword: passwordSchema,
});

export async function POST(req: NextRequest) {
  try {
    const body = bodySchema.parse(await req.json());
    const result = await resetPasswordWithOtp(
      body.email,
      body.otp,
      body.newPassword
    );

    const res = NextResponse.json({
      ok: true,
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
