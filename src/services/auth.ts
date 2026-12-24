import { z } from "zod";
import { getDb } from "@/db/client";
import { getCollections } from "@/db/collections";
import type { ProfileDoc, TokenType, UserDoc } from "@/db/types";
import {
  ALLERGENS,
  CITIES,
  CITY_CENTERS,
  DIETS,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  OTP_TTL_MS,
  type Allergen,
  type City,
  type Diet,
} from "@/lib/constants";
import {
  generateId,
  generateNumericOtp,
  generateOpaqueToken,
  hashOtp,
  hashPassword,
  hashToken,
  timingSafeEqualHex,
  verifyPassword,
} from "@/lib/crypto";
import { sendOtpEmail } from "@/lib/email";
import { AppError } from "@/lib/errors";

export const emailSchema = z.string().trim().toLowerCase().email("Valid email is required.");

export const otpVerifySchema = z.object({
  email: emailSchema,
  otp: z
    .string()
    .trim()
    .regex(/^\d{6}$/, "OTP must be exactly 6 digits."),
});

export const evalTokenInputSchema = z.object({
  diet: z.enum(DIETS).default("veg"),
  allergens: z.array(z.enum(ALLERGENS)).default([]),
  city: z.enum(CITIES),
  budget: z.number().int().positive().max(100000).nullable().optional(),
  address: z.string().trim().max(300).optional(),
  name: z.string().trim().max(120).optional(),
});

export type EvalTokenInput = z.input<typeof evalTokenInputSchema>;

function getSessionTtlDays(): number {
  const raw = Number(process.env.SESSION_TTL_DAYS || "7");
  return Number.isFinite(raw) && raw > 0 ? raw : 7;
}

export async function requestOtp(
  rawEmail: string,
  now = new Date()
): Promise<{
  email: string;
  expiresAt: string;
  resendAfterSeconds: number;
  deliveryMode: "brevo" | "gmail" | "console";
}> {
  const email = emailSchema.parse(rawEmail);
  const db = await getDb();
  const c = getCollections(db);

  const latest = await c.otps.findOne(
    { email },
    { sort: { sentAt: -1 } }
  );

  if (latest) {
    const elapsed = now.getTime() - latest.sentAt.getTime();
    if (elapsed < OTP_RESEND_COOLDOWN_MS) {
      const waitSeconds = Math.ceil((OTP_RESEND_COOLDOWN_MS - elapsed) / 1000);
      throw new AppError(
        "OTP_COOLDOWN",
        `Please wait ${waitSeconds} seconds before requesting a new code.`,
        429,
        { retryAfterSeconds: waitSeconds }
      );
    }
  }

  const otp = generateNumericOtp(6);
  const otpHash = hashOtp(email, otp);
  const expiresAt = new Date(now.getTime() + OTP_TTL_MS);

  // Invalidate any older unconsumed OTPs for this email
  await c.otps.updateMany(
    { email, consumedAt: null },
    { $set: { consumedAt: now } }
  );

  await c.otps.insertOne({
    _id: generateId("otp"),
    email,
    otpHash,
    expiresAt,
    attempts: 0,
    maxAttempts: OTP_MAX_ATTEMPTS,
    sentAt: now,
    consumedAt: null,
  });

  const emailResult = await sendOtpEmail({
    to: email,
    otp,
    expiresMinutes: Math.round(OTP_TTL_MS / 60000),
  });

  return {
    email,
    expiresAt: expiresAt.toISOString(),
    resendAfterSeconds: Math.round(OTP_RESEND_COOLDOWN_MS / 1000),
    deliveryMode: emailResult.mode,
  };
}

export async function createToken(
  userId: string,
  type: TokenType,
  ttlDays = getSessionTtlDays(),
  now = new Date()
): Promise<{ token: string; tokenId: string; expiresAt: Date }> {
  const db = await getDb();
  const c = getCollections(db);

  const prefix = type === "eval" ? "tge" : type === "mcp" ? "tgm" : "tgs";
  const token = generateOpaqueToken(prefix);
  const tokenHash = hashToken(token);
  const tokenId = generateId("tok");
  const expiresAt = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);

  await c.tokens.insertOne({
    _id: tokenId,
    userId,
    tokenHash,
    type,
    expiresAt,
    createdAt: now,
    lastUsedAt: null,
    revokedAt: null,
  });

  return { token, tokenId, expiresAt };
}

export async function verifyOtp(
  rawEmail: string,
  rawOtp: string,
  now = new Date()
): Promise<{
  user: UserDoc;
  profile: ProfileDoc | null;
  sessionToken: string;
  expiresAt: Date;
  isNewUser: boolean;
}> {
  const { email, otp } = otpVerifySchema.parse({ email: rawEmail, otp: rawOtp });
  const db = await getDb();
  const c = getCollections(db);

  const otpDoc = await c.otps.findOne(
    { email, consumedAt: null },
    { sort: { sentAt: -1 } }
  );

  if (!otpDoc) {
    throw new AppError(
      "OTP_NOT_FOUND",
      "No active verification code found. Please request a new one.",
      400
    );
  }

  if (otpDoc.expiresAt.getTime() <= now.getTime()) {
    await c.otps.updateOne({ _id: otpDoc._id }, { $set: { consumedAt: now } });
    throw new AppError(
      "OTP_EXPIRED",
      "This verification code has expired. Please request a new one.",
      400
    );
  }

  // Atomically reserve an attempt so concurrent guesses cannot bypass the limit.
  const updated = await c.otps.findOneAndUpdate(
    {
      _id: otpDoc._id,
      consumedAt: null,
      attempts: { $lt: otpDoc.maxAttempts },
    },
    { $inc: { attempts: 1 } },
    { returnDocument: "after" }
  );

  if (!updated) {
    throw new AppError(
      "OTP_MAX_ATTEMPTS",
      "Maximum verification attempts exceeded. Please request a new code.",
      429
    );
  }

  const candidateHash = hashOtp(email, otp);
  const matches = timingSafeEqualHex(candidateHash, updated.otpHash);

  if (!matches) {
    const remaining = Math.max(0, updated.maxAttempts - updated.attempts);
    if (remaining === 0) {
      await c.otps.updateOne({ _id: updated._id }, { $set: { consumedAt: now } });
      throw new AppError(
        "OTP_MAX_ATTEMPTS",
        "Too many incorrect attempts. Please request a new code.",
        429,
        { remainingAttempts: 0 }
      );
    }
    throw new AppError(
      "OTP_INVALID",
      `Incorrect verification code. ${remaining} attempt${remaining === 1 ? "" : "s"} remaining.`,
      401,
      { remainingAttempts: remaining }
    );
  }

  // Mark OTP as consumed so it can never be reused.
  const consumed = await c.otps.findOneAndUpdate(
    { _id: updated._id, consumedAt: null },
    { $set: { consumedAt: now } },
    { returnDocument: "after" }
  );

  if (!consumed) {
    throw new AppError("OTP_ALREADY_USED", "This code was already used.", 400);
  }

  let user = await c.users.findOne({ email });
  let isNewUser = false;
  if (!user) {
    isNewUser = true;
    user = {
      _id: generateId("usr"),
      email,
      isEval: false,
      createdAt: now,
      updatedAt: now,
    };
    await c.users.insertOne(user);
  }

  const profile = await c.profiles.findOne({ userId: user._id });
  const { token: sessionToken, expiresAt } = await createToken(user._id, "session", undefined, now);

  return { user, profile, sessionToken, expiresAt, isNewUser };
}

export interface AuthContext {
  user: UserDoc;
  profile: ProfileDoc | null;
  tokenId: string;
  tokenType: TokenType;
}

export async function authenticateToken(
  rawToken: string,
  allowedTypes: TokenType[] = ["session", "mcp", "eval"],
  now = new Date()
): Promise<AuthContext | null> {
  if (!rawToken || rawToken.length < 10) return null;

  const db = await getDb();
  const c = getCollections(db);
  const tokenHash = hashToken(rawToken);

  const tokenDoc = await c.tokens.findOne({
    tokenHash,
    type: { $in: allowedTypes },
    revokedAt: null,
    expiresAt: { $gt: now },
  });

  if (!tokenDoc) return null;

  const user = await c.users.findOne({ _id: tokenDoc.userId });
  if (!user) return null;

  const profile = await c.profiles.findOne({ userId: user._id });
  await c.tokens.updateOne({ _id: tokenDoc._id }, { $set: { lastUsedAt: now } });

  return {
    user,
    profile,
    tokenId: tokenDoc._id,
    tokenType: tokenDoc.type,
  };
}

export async function revokeToken(rawToken: string, now = new Date()): Promise<void> {
  if (!rawToken) return;
  const db = await getDb();
  const c = getCollections(db);
  await c.tokens.updateOne(
    { tokenHash: hashToken(rawToken), revokedAt: null },
    { $set: { revokedAt: now } }
  );
}

export async function createEvalUserAndToken(
  rawInput: EvalTokenInput,
  now = new Date()
): Promise<{
  token: string;
  userId: string;
  profile: ProfileDoc;
}> {
  const input = evalTokenInputSchema.parse(rawInput);
  const db = await getDb();
  const c = getCollections(db);

  const userId = generateId("usr");
  const email = `eval+${userId}@twiggy-genie.local`;
  const user: UserDoc = {
    _id: userId,
    email,
    isEval: true,
    createdAt: now,
    updatedAt: now,
  };

  const city: City = input.city;
  const diet: Diet = input.diet;
  const allergens: Allergen[] = [...new Set(input.allergens)];
  const center = CITY_CENTERS[city];
  const address =
    input.address && input.address.length > 0
      ? input.address
      : `${city} City Centre`;

  const profile: ProfileDoc = {
    _id: generateId("prf"),
    userId,
    name: input.name || "Eval User",
    address,
    city,
    location: { lat: center.lat, lng: center.lng },
    diet,
    allergens,
    defaultBudget: input.budget ?? null,
    updatedAt: now,
  };

  await c.users.insertOne(user);
  await c.profiles.insertOne(profile);

  const { token } = await createToken(userId, "eval", 1, now);
  return { token, userId, profile };
}

export const passwordSchema = z
  .string()
  .min(6, "Password must be at least 6 characters.")
  .max(128);

export async function checkEmailAccount(
  rawEmail: string
): Promise<{ exists: boolean; hasPassword: boolean }> {
  const email = emailSchema.parse(rawEmail);
  const db = await getDb();
  const user = await getCollections(db).users.findOne({ email });
  return {
    exists: Boolean(user),
    hasPassword: Boolean(user?.passwordHash),
  };
}

export async function loginWithPassword(
  rawEmail: string,
  password: string,
  now = new Date()
): Promise<{
  user: UserDoc;
  profile: ProfileDoc | null;
  sessionToken: string;
  expiresAt: Date;
}> {
  const email = emailSchema.parse(rawEmail);
  const db = await getDb();
  const c = getCollections(db);

  const user = await c.users.findOne({ email });
  if (!user || !user.passwordHash) {
    throw new AppError(
      "PASSWORD_NOT_SET",
      "No password is set for this email. Sign in with an OTP first.",
      401
    );
  }

  if (!verifyPassword(password, user.passwordHash)) {
    throw new AppError("INVALID_PASSWORD", "Incorrect email or password.", 401);
  }

  const profile = await c.profiles.findOne({ userId: user._id });
  const { token: sessionToken, expiresAt } = await createToken(
    user._id,
    "session",
    undefined,
    now
  );

  return { user, profile, sessionToken, expiresAt };
}

export async function setUserPassword(
  userId: string,
  rawPassword: string,
  now = new Date()
): Promise<void> {
  const password = passwordSchema.parse(rawPassword);
  const db = await getDb();
  const c = getCollections(db);

  const res = await c.users.updateOne(
    { _id: userId },
    { $set: { passwordHash: hashPassword(password), updatedAt: now } }
  );
  if (res.matchedCount === 0) {
    throw new AppError("USER_NOT_FOUND", "User not found.", 404);
  }
}

export async function resetPasswordWithOtp(
  rawEmail: string,
  otp: string,
  rawNewPassword: string,
  now = new Date()
) {
  const newPassword = passwordSchema.parse(rawNewPassword);
  const verified = await verifyOtp(rawEmail, otp, now);
  await setUserPassword(verified.user._id, newPassword, now);
  return verified;
}
