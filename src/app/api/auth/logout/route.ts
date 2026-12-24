import { NextRequest, NextResponse } from "next/server";
import {
  clearSessionCookie,
  extractBearerToken,
  extractSessionCookie,
  jsonError,
} from "@/lib/http";
import { revokeToken } from "@/services/auth";

export async function POST(req: NextRequest) {
  try {
    const token = extractBearerToken(req) ?? extractSessionCookie(req);
    if (token) {
      await revokeToken(token);
    }
    const res = NextResponse.json({ ok: true });
    clearSessionCookie(res, req);
    return res;
  } catch (err) {
    return jsonError(err);
  }
}
