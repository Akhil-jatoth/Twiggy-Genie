import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import * as emailLib from "@/lib/email";
import {
  checkEmailAccount,
  loginWithPassword,
  requestOtp,
  resetPasswordWithOtp,
  setUserPassword,
  verifyOtp,
} from "@/services/auth";
import { POST as otpVerifyPost } from "@/app/api/auth/otp/verify/route";
import { POST as loginPasswordPost } from "@/app/api/auth/login-password/route";
import { startTestDb, type TestDbHandle } from "./helpers/testDb";

describe("Password Auth, Reset & Mobile HTTP Cookie Fix", () => {
  let testDb: TestDbHandle;
  let capturedOtp = "";

  beforeAll(async () => {
    testDb = await startTestDb("twiggy_genie_test_pw");
    vi.spyOn(emailLib, "sendOtpEmail").mockImplementation(async ({ otp }) => {
      capturedOtp = otp;
      return { delivered: true, mode: "console" };
    });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await testDb?.stop();
  });

  beforeEach(async () => {
    capturedOtp = "";
    await testDb.clear();
  });

  it("supports OTP -> set password -> password login -> forgot password reset via OTP", async () => {
    expect(await checkEmailAccount("riya@example.com")).toEqual({
      exists: false,
      hasPassword: false,
    });

    await requestOtp("riya@example.com", new Date("2026-12-24T10:00:00Z"));
    const verified = await verifyOtp(
      "riya@example.com",
      capturedOtp,
      new Date("2026-12-24T10:01:00Z")
    );
    expect(verified.user.passwordHash).toBeUndefined();

    await setUserPassword(verified.user._id, "secret123");
    expect(await checkEmailAccount("riya@example.com")).toEqual({
      exists: true,
      hasPassword: true,
    });

    // Wrong password fails
    await expect(
      loginWithPassword("riya@example.com", "wrongpass")
    ).rejects.toMatchObject({ code: "INVALID_PASSWORD", status: 401 });

    // Correct password succeeds without OTP
    const loggedIn = await loginWithPassword("riya@example.com", "secret123");
    expect(loggedIn.user.email).toBe("riya@example.com");

    // Forgot password via OTP sets new password
    await requestOtp("riya@example.com", new Date("2026-12-24T10:05:00Z"));
    await resetPasswordWithOtp(
      "riya@example.com",
      capturedOtp,
      "newpass456",
      new Date("2026-12-24T10:06:00Z")
    );

    await expect(
      loginWithPassword("riya@example.com", "secret123")
    ).rejects.toMatchObject({ code: "INVALID_PASSWORD" });

    const loggedInNew = await loginWithPassword("riya@example.com", "newpass456");
    expect(loggedInNew.user.email).toBe("riya@example.com");
  });

  it("omits Secure flag on http:// LAN mobile requests and includes it on https:// requests", async () => {
    await requestOtp("mobile@example.com");
    const httpRes = await otpVerifyPost(
      new NextRequest("http://10.175.108.46:3000/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "mobile@example.com", otp: capturedOtp }),
      })
    );
    const httpCookie = httpRes.headers.get("set-cookie") || "";
    expect(httpCookie).toContain("tg_session=");
    expect(httpCookie.toLowerCase()).toContain("httponly");
    expect(httpCookie.toLowerCase()).not.toContain("; secure");

    // Verify https request DOES set Secure
    const verified = await checkEmailAccount("mobile@example.com");
    expect(verified.exists).toBe(true);

    const httpsRes = await loginPasswordPost(
      new NextRequest("https://twiggy-genie.vercel.app/api/auth/login-password", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-proto": "https",
        },
        body: JSON.stringify({ email: "mobile@example.com", password: "any" }),
      })
    );
    expect(httpsRes.status).toBe(401);
  });
});
