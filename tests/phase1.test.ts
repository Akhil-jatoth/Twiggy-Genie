import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { getCollections } from "@/db/collections";
import { seedDatabase } from "@/db/seed";
import { CITY_CENTERS, OTP_RESEND_COOLDOWN_MS, OTP_TTL_MS } from "@/lib/constants";
import * as emailLib from "@/lib/email";
import { resetRateLimits } from "@/lib/rateLimit";
import { authenticateToken, requestOtp, verifyOtp } from "@/services/auth";
import { getProfile, upsertProfile } from "@/services/profile";
import { POST as evalTokenPost } from "@/app/api/eval/token/route";
import { GET as meGet } from "@/app/api/auth/me/route";
import { POST as otpRequestPost } from "@/app/api/auth/otp/request/route";
import { POST as otpVerifyPost } from "@/app/api/auth/otp/verify/route";
import { POST as logoutPost } from "@/app/api/auth/logout/route";
import { GET as profileGet, PUT as profilePut } from "@/app/api/profile/route";
import { startTestDb, type TestDbHandle } from "./helpers/testDb";

describe("Phase 1: Database, Seeding, Email OTP Auth, Profile & Eval Token", () => {
  let testDb: TestDbHandle;
  let capturedOtp = "";

  beforeAll(async () => {
    testDb = await startTestDb("twiggy_genie_test_p1");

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
    resetRateLimits();
    await testDb.clear();
  });

  it("seeds all 120 restaurants and 3,000 dishes with exact IDs and field names", async () => {
    const db = testDb.db;
    const first = await seedDatabase(db);
    expect(first.restaurantsCount).toBe(120);
    expect(first.dishesCount).toBe(3000);

    // Idempotent second run should not duplicate rows
    await seedDatabase(db);
    const c = getCollections(db);
    expect(await c.restaurants.countDocuments()).toBe(120);
    expect(await c.dishes.countDocuments()).toBe(3000);

    const r001 = await c.restaurants.findOne({ id: "R001" });
    expect(r001?.name).toBe("Chaat Hub 1");
    expect(r001?.city).toBe("Bengaluru");
    expect(r001?.is_open).toBe(true);

    const r013 = await c.restaurants.findOne({ id: "R013" });
    expect(r013?.is_open).toBe(false);

    const d0001 = await c.dishes.findOne({ id: "D0001" });
    expect(d0001?.restaurant_id).toBe("R001");
    expect(d0001?.name).toBe("Mysore Masala Dosa");
    expect(d0001?.veg_type).toBe("veg");

    // Verify all 12 collection helpers exist
    expect(Object.keys(c).sort()).toEqual([
      "cart_items",
      "carts",
      "confirmations",
      "dishes",
      "favorite_alerts",
      "order_events",
      "orders",
      "otps",
      "profiles",
      "restaurants",
      "tokens",
      "users",
    ]);
  });

  it("stores only a hash of the OTP, enforces 60s resend cooldown, 5-min expiry, and 5 attempts", async () => {
    const db = testDb.db;
    const c = getCollections(db);
    const baseTime = new Date("2026-12-21T10:00:00Z");

    await requestOtp("alice@example.com", baseTime);
    expect(capturedOtp).toMatch(/^\d{6}$/);

    // Verify plaintext OTP is NOT stored in MongoDB
    const otpDoc = await c.otps.findOne({ email: "alice@example.com" });
    expect(otpDoc).not.toBeNull();
    expect(otpDoc?.otpHash).not.toBe(capturedOtp);
    expect(otpDoc?.otpHash).toHaveLength(64);
    expect(JSON.stringify(otpDoc)).not.toContain(capturedOtp);

    // Resend cooldown within 60 seconds should fail
    await expect(
      requestOtp("alice@example.com", new Date(baseTime.getTime() + 10_000))
    ).rejects.toMatchObject({ code: "OTP_COOLDOWN", status: 429 });

    // Resend after 60 seconds should succeed
    const firstOtp = capturedOtp;
    const t2 = new Date(baseTime.getTime() + OTP_RESEND_COOLDOWN_MS + 1000);
    await requestOtp("alice@example.com", t2);
    const secondOtp = capturedOtp;
    expect(secondOtp).toMatch(/^\d{6}$/);

    // Expired OTP should fail
    await expect(
      verifyOtp("alice@example.com", secondOtp, new Date(t2.getTime() + OTP_TTL_MS + 1000))
    ).rejects.toMatchObject({ code: "OTP_EXPIRED", status: 400 });

    // Request a fresh OTP for attempt-limit check
    const t3 = new Date(t2.getTime() + OTP_RESEND_COOLDOWN_MS + 2000);
    await requestOtp("alice@example.com", t3);
    const validOtp = capturedOtp;
    const wrongOtp = validOtp === "000000" ? "111111" : "000000";

    // 4 wrong attempts -> OTP_INVALID
    for (let i = 0; i < 4; i++) {
      await expect(
        verifyOtp("alice@example.com", wrongOtp, new Date(t3.getTime() + 1000))
      ).rejects.toMatchObject({ code: "OTP_INVALID", status: 401 });
    }

    // 5th wrong attempt -> OTP_MAX_ATTEMPTS
    await expect(
      verifyOtp("alice@example.com", wrongOtp, new Date(t3.getTime() + 2000))
    ).rejects.toMatchObject({ code: "OTP_MAX_ATTEMPTS", status: 429 });

    // Even valid OTP now fails because it hit max attempts
    await expect(
      verifyOtp("alice@example.com", validOtp, new Date(t3.getTime() + 3000))
    ).rejects.toMatchObject({ code: "OTP_NOT_FOUND", status: 400 });

    // Keep reference to satisfy lint
    expect(firstOtp).toMatch(/^\d{6}$/);
  });

  it("logs in via OTP routes with httpOnly cookie, updates profile, and logs out cleanly", async () => {
    const req1 = new NextRequest("http://localhost/api/auth/otp/request", {
      method: "POST",
      body: JSON.stringify({ email: "bob@example.com" }),
      headers: { "content-type": "application/json" },
    });
    const res1 = await otpRequestPost(req1);
    expect(res1.status).toBe(200);
    expect(capturedOtp).toMatch(/^\d{6}$/);

    const req2 = new NextRequest("http://localhost/api/auth/otp/verify", {
      method: "POST",
      body: JSON.stringify({ email: "bob@example.com", otp: capturedOtp }),
      headers: { "content-type": "application/json" },
    });
    const res2 = await otpVerifyPost(req2);
    expect(res2.status).toBe(200);
    const setCookie = res2.headers.get("set-cookie") || "";
    expect(setCookie).toContain("tg_session=");
    expect(setCookie.toLowerCase()).toContain("httponly");

    const cookiePair = setCookie.split(";")[0];

    // Check /api/auth/me works with cookie
    const meRes = await meGet(
      new NextRequest("http://localhost/api/auth/me", {
        headers: { cookie: cookiePair },
      })
    );
    expect(meRes.status).toBe(200);
    const meJson = await meRes.json();
    expect(meJson.user.email).toBe("bob@example.com");

    // Reusing the same OTP must fail
    const reuseRes = await otpVerifyPost(
      new NextRequest("http://localhost/api/auth/otp/verify", {
        method: "POST",
        body: JSON.stringify({ email: "bob@example.com", otp: capturedOtp }),
        headers: { "content-type": "application/json" },
      })
    );
    expect(reuseRes.status).toBe(400);

    // Update profile via PUT /api/profile
    const putRes = await profilePut(
      new NextRequest("http://localhost/api/profile", {
        method: "PUT",
        body: JSON.stringify({
          name: "Bob Rao",
          address: "MG Road, Bengaluru",
          city: "Bengaluru",
          diet: "jain",
          allergens: ["peanut", "dairy", "peanut"],
          defaultBudget: 350,
        }),
        headers: {
          "content-type": "application/json",
          cookie: cookiePair,
        },
      })
    );
    expect(putRes.status).toBe(200);
    const putJson = await putRes.json();
    expect(putJson.profile.diet).toBe("jain");
    expect(putJson.profile.allergens).toEqual(["peanut", "dairy"]);
    expect(putJson.profile.location).toEqual(CITY_CENTERS.Bengaluru);
    expect(putJson.profile.defaultBudget).toBe(350);

    const getRes = await profileGet(
      new NextRequest("http://localhost/api/profile", {
        headers: { cookie: cookiePair },
      })
    );
    expect(getRes.status).toBe(200);
    expect((await getRes.json()).profile.name).toBe("Bob Rao");

    // Logout revokes token
    const logoutRes = await logoutPost(
      new NextRequest("http://localhost/api/auth/logout", {
        method: "POST",
        headers: { cookie: cookiePair },
      })
    );
    expect(logoutRes.status).toBe(200);

    const afterLogout = await meGet(
      new NextRequest("http://localhost/api/auth/me", {
        headers: { cookie: cookiePair },
      })
    );
    expect(afterLogout.status).toBe(401);
  });

  it("supports profile service upsert/get directly", async () => {
    const saved = await upsertProfile("usr_direct", {
      name: "Diya",
      address: "Banjara Hills",
      city: "Hyderabad",
      diet: "eggetarian",
      allergens: ["shellfish"],
      defaultBudget: 500,
    });
    expect(saved.location).toEqual(CITY_CENTERS.Hyderabad);
    const fetched = await getProfile("usr_direct");
    expect(fetched?.diet).toBe("eggetarian");
  });

  it("creates eval user & bearer token with city-centre fallback and enforces rate limiting", async () => {
    process.env.EVAL_TOKEN_RATE_LIMIT = "3";
    process.env.EVAL_TOKEN_RATE_WINDOW_SECONDS = "60";

    const makeReq = () =>
      new NextRequest("http://localhost/api/eval/token", {
        method: "POST",
        body: JSON.stringify({
          diet: "veg",
          allergens: ["peanut"],
          city: "Mumbai",
          budget: 300,
        }),
        headers: {
          "content-type": "application/json",
          "x-forwarded-for": "203.0.113.10",
        },
      });

    const res1 = await evalTokenPost(makeReq());
    expect(res1.status).toBe(200);
    const { token } = await res1.json();
    expect(typeof token).toBe("string");
    expect(token.length).toBeGreaterThan(20);

    // Works as a bearer token
    const auth = await authenticateToken(token, ["eval", "mcp"]);
    expect(auth).not.toBeNull();
    expect(auth?.user.isEval).toBe(true);
    expect(auth?.profile?.city).toBe("Mumbai");
    expect(auth?.profile?.diet).toBe("veg");
    expect(auth?.profile?.allergens).toEqual(["peanut"]);
    expect(auth?.profile?.defaultBudget).toBe(300);
    expect(auth?.profile?.address).toBe("Mumbai City Centre");
    expect(auth?.profile?.location).toEqual(CITY_CENTERS.Mumbai);

    // 2nd and 3rd succeed
    expect((await evalTokenPost(makeReq())).status).toBe(200);
    expect((await evalTokenPost(makeReq())).status).toBe(200);

    // 4th hits rate limit
    const res4 = await evalTokenPost(makeReq());
    expect(res4.status).toBe(429);
    const errBody = await res4.json();
    expect(errBody.error.code).toBe("RATE_LIMITED");
  });
});
