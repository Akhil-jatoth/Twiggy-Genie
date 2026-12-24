import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { SESSION_COOKIE_NAME } from "@/lib/constants";
import { AppError, isAppError } from "@/lib/errors";
import { authenticateToken, type AuthContext } from "@/services/auth";
import type { TokenType } from "@/db/types";

export function extractBearerToken(req: Request | NextRequest): string | null {
  const auth = req.headers.get("authorization");
  if (!auth) return null;
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : null;
}

export function extractSessionCookie(req: NextRequest): string | null {
  return req.cookies.get(SESSION_COOKIE_NAME)?.value ?? null;
}

export async function getAuthFromRequest(
  req: NextRequest,
  allowedTypes: TokenType[] = ["session", "mcp", "eval"]
): Promise<AuthContext | null> {
  const bearer = extractBearerToken(req);
  if (bearer) {
    return authenticateToken(bearer, allowedTypes);
  }
  const cookie = extractSessionCookie(req);
  if (cookie) {
    return authenticateToken(cookie, ["session"]);
  }
  return null;
}

export async function requireAuth(
  req: NextRequest,
  allowedTypes: TokenType[] = ["session", "mcp", "eval"]
): Promise<AuthContext> {
  const auth = await getAuthFromRequest(req, allowedTypes);
  if (!auth) {
    throw new AppError("UNAUTHORIZED", "Authentication required.", 401);
  }
  return auth;
}

export function isHttpsRequest(req?: NextRequest): boolean {
  if (!req) return process.env.NODE_ENV === "production";
  const proto = req.headers.get("x-forwarded-proto");
  if (proto) return proto.split(",")[0].trim().toLowerCase() === "https";
  return req.nextUrl.protocol === "https:";
}

export function setSessionCookie(
  res: NextResponse,
  token: string,
  expiresAt: Date,
  req?: NextRequest
): void {
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    secure: isHttpsRequest(req),
    sameSite: "lax",
    path: "/",
    expires: expiresAt,
  });
}

export function clearSessionCookie(res: NextResponse, req?: NextRequest): void {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    secure: isHttpsRequest(req),
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  const realIp = req.headers.get("x-real-ip");
  if (realIp) return realIp.trim();
  return "unknown";
}

export function jsonError(err: unknown): NextResponse {
  if (isAppError(err)) {
    return NextResponse.json(
      {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details ? { details: err.details } : {}),
        },
      },
      { status: err.status }
    );
  }

  if (err instanceof ZodError) {
    return NextResponse.json(
      {
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid request payload.",
          details: { issues: err.issues },
        },
      },
      { status: 400 }
    );
  }

  console.error("Unhandled API error:", err);
  return NextResponse.json(
    {
      error: {
        code: "INTERNAL_ERROR",
        message: "An unexpected server error occurred.",
      },
    },
    { status: 500 }
  );
}
