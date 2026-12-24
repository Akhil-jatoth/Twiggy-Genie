import crypto from "crypto";

function getSecret(name: "OTP_SECRET" | "SESSION_SECRET"): string {
  const value = process.env[name];
  if (value && value.length >= 16) return value;
  if (process.env.NODE_ENV === "production") {
    throw new Error(`Missing or weak ${name} (must be at least 16 chars in production).`);
  }
  return `dev-only-${name.toLowerCase()}-change-me`;
}

export function generateNumericOtp(digits = 6): string {
  const max = 10 ** digits;
  const num = crypto.randomInt(0, max);
  return String(num).padStart(digits, "0");
}

export function hashOtp(email: string, otp: string): string {
  const secret = getSecret("OTP_SECRET");
  return crypto
    .createHmac("sha256", secret)
    .update(`${email.trim().toLowerCase()}:${otp}`)
    .digest("hex");
}

export function timingSafeEqualHex(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function generateOpaqueToken(prefix = "tg"): string {
  return `${prefix}_${crypto.randomBytes(32).toString("base64url")}`;
}

export function hashToken(token: string): string {
  const secret = getSecret("SESSION_SECRET");
  return crypto.createHmac("sha256", secret).update(token).digest("hex");
}

export function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, "hex");
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}
