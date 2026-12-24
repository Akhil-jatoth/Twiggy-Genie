import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { jsonError } from "@/lib/http";
import { emailSchema, requestOtp } from "@/services/auth";

const bodySchema = z.object({
  email: emailSchema,
});

export async function POST(req: NextRequest) {
  try {
    const body = bodySchema.parse(await req.json());
    const result = await requestOtp(body.email);
    return NextResponse.json({
      ok: true,
      email: result.email,
      expiresAt: result.expiresAt,
      resendAfterSeconds: result.resendAfterSeconds,
      deliveryMode: result.deliveryMode,
    });
  } catch (err) {
    return jsonError(err);
  }
}
