import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonError, setSessionCookie } from "@/lib/http";
import { emailSchema, loginWithPassword } from "@/services/auth";

const bodySchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required."),
});

export async function POST(req: NextRequest) {
  try {
    const body = bodySchema.parse(await req.json());
    const result = await loginWithPassword(body.email, body.password);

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
