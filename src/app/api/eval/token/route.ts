import { NextRequest, NextResponse } from "next/server";
import { AppError } from "@/lib/errors";
import { getClientIp, jsonError } from "@/lib/http";
import { checkRateLimit } from "@/lib/rateLimit";
import { createEvalUserAndToken, evalTokenInputSchema } from "@/services/auth";

export async function POST(req: NextRequest) {
  try {
    const maxRequests = Number(process.env.EVAL_TOKEN_RATE_LIMIT || "30");
    const windowSeconds = Number(process.env.EVAL_TOKEN_RATE_WINDOW_SECONDS || "60");
    const ip = getClientIp(req);

    const limit = checkRateLimit(
      `eval_token:${ip}`,
      Number.isFinite(maxRequests) && maxRequests > 0 ? maxRequests : 30,
      (Number.isFinite(windowSeconds) && windowSeconds > 0 ? windowSeconds : 60) * 1000
    );

    if (!limit.allowed) {
      throw new AppError(
        "RATE_LIMITED",
        `Rate limit exceeded. Try again in ${limit.retryAfterSeconds}s.`,
        429,
        { retryAfterSeconds: limit.retryAfterSeconds }
      );
    }

    const body = evalTokenInputSchema.parse(await req.json());
    const result = await createEvalUserAndToken(body);

    const res = NextResponse.json({ token: result.token });
    res.headers.set("X-RateLimit-Remaining", String(limit.remaining));
    return res;
  } catch (err) {
    return jsonError(err);
  }
}
