"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { GlassCard } from "@/components/GlassCard";

type LoginStep = "email" | "password" | "otp" | "set_password" | "forgot";

export default function LoginPage() {
  const router = useRouter();
  const [step, setStep] = useState<LoginStep>("email");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [digits, setDigits] = useState<string[]>(["", "", "", "", "", ""]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [nextDestination, setNextDestination] = useState<"/profile" | "/chat">("/chat");
  const inputsRef = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = window.setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearInterval(t);
  }, [cooldown]);

  const sendOtpCode = async (targetStep: "otp" | "forgot" = "otp") => {
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message || "Could not send verification code.");
        return;
      }
      setDigits(["", "", "", "", "", ""]);
      setStep(targetStep);
      setCooldown(json.resendAfterSeconds ?? 60);
      setInfo(
        json.deliveryMode === "brevo" || json.deliveryMode === "gmail"
          ? `We sent a 6-digit code to ${json.email}.`
          : `Dev mode: check your server terminal for the 6-digit code for ${json.email}.`
      );
      window.setTimeout(() => inputsRef.current[0]?.focus(), 50);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleEmailContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    let shouldSendOtp = false;
    try {
      const res = await fetch("/api/auth/check-email", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: email.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message || "Enter a valid email address.");
        return;
      }
      if (json.hasPassword) {
        setPassword("");
        setStep("password");
        setInfo("Welcome back! Enter your password (no OTP needed).");
        return;
      }
      shouldSendOtp = true;
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
    if (shouldSendOtp) {
      await sendOtpCode("otp");
    }
  };

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message || "Incorrect password.");
        return;
      }
      router.push(json.profile ? "/chat" : "/profile");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const verifyCode = async (codeOverride?: string) => {
    const otp = codeOverride ?? digits.join("");
    if (otp.length !== 6) {
      setError("Enter all 6 digits.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ email: email.trim(), otp }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message || "Invalid verification code.");
        return;
      }
      const dest = json.isNewUser || !json.profile ? "/profile" : "/chat";
      setNextDestination(dest);

      if (!json.hasPassword) {
        setNewPassword("");
        setInfo("OTP verified! Create a password so you won't need an OTP next time.");
        setStep("set_password");
      } else {
        router.push(dest);
      }
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/set-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ password: newPassword }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message || "Could not save password.");
        return;
      }
      router.push(nextDestination);
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleForgotReset = async (e: React.FormEvent) => {
    e.preventDefault();
    const otp = digits.join("");
    if (otp.length !== 6) {
      setError("Enter all 6 OTP digits.");
      return;
    }
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          email: email.trim(),
          otp,
          newPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message || "Could not reset password.");
        return;
      }
      router.push(json.profile ? "/chat" : "/profile");
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleDigitChange = (index: number, value: string) => {
    const clean = value.replace(/\D/g, "");
    if (!clean) {
      setDigits((prev) => {
        const next = [...prev];
        next[index] = "";
        return next;
      });
      return;
    }

    if (clean.length > 1) {
      const chars = clean.slice(0, 6).split("");
      const next = ["", "", "", "", "", ""];
      chars.forEach((ch, i) => {
        next[i] = ch;
      });
      setDigits(next);
      inputsRef.current[Math.min(chars.length, 5)]?.focus();
      if (chars.length === 6 && step === "otp") {
        void verifyCode(next.join(""));
      }
      return;
    }

    setDigits((prev) => {
      const next = [...prev];
      next[index] = clean;
      if (index === 5 && next.every(Boolean) && step === "otp") {
        void verifyCode(next.join(""));
      }
      return next;
    });
    if (index < 5) inputsRef.current[index + 1]?.focus();
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace" && !digits[index] && index > 0) {
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowLeft" && index > 0) {
      inputsRef.current[index - 1]?.focus();
    } else if (e.key === "ArrowRight" && index < 5) {
      inputsRef.current[index + 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = e.clipboardData.getData("text").replace(/\D/g, "").slice(0, 6);
    if (!pasted) return;
    const next = ["", "", "", "", "", ""];
    pasted.split("").forEach((ch, i) => {
      next[i] = ch;
    });
    setDigits(next);
    inputsRef.current[Math.min(pasted.length, 5)]?.focus();
    if (pasted.length === 6 && step === "otp") {
      void verifyCode(next.join(""));
    }
  };

  const renderOtpBoxes = () => (
    <div className="flex justify-between gap-2" aria-label="6-digit verification code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            inputsRef.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          maxLength={6}
          aria-label={`OTP digit ${i + 1}`}
          value={d}
          onChange={(e) => handleDigitChange(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={handlePaste}
          className="focus-ring h-14 w-12 rounded-xl border border-white/20 bg-black/35 text-center font-display text-2xl font-bold text-[#2EE6A6] transition focus:border-[#FF6B2C]"
        />
      ))}
    </div>
  );

  const heading =
    step === "email"
      ? "Sign in to Twiggy Genie"
      : step === "password"
        ? "Enter your password"
        : step === "set_password"
          ? "Create your password"
          : step === "forgot"
            ? "Reset your password"
            : "Enter 6-digit code";

  const subtitle =
    step === "email"
      ? "Returning users sign in with their password. New users verify once with a 6-digit email OTP."
      : step === "password"
        ? `Signing in as ${email}`
        : step === "set_password"
          ? "Set a password once so you won't need an OTP next time."
          : step === "forgot"
            ? "Enter the 6-digit OTP we sent and choose a new password."
            : "Paste or type the 6-digit OTP. Expires in 5 minutes.";

  return (
    <main className="mx-auto flex min-h-[calc(100vh-4rem)] max-w-md items-center px-4 py-12">
      <GlassCard className="w-full p-6 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-[#F7F3FF]">{heading}</h1>
        <p className="mt-1.5 text-sm text-[#F7F3FF]/65">{subtitle}</p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[#FF3D81]/40 bg-[#FF3D81]/12 px-3.5 py-2.5 text-sm text-[#FF3D81]"
          >
            {error}
          </div>
        )}
        {info && (
          <div className="mt-4 rounded-xl border border-[#2EE6A6]/35 bg-[#2EE6A6]/10 px-3.5 py-2.5 text-sm text-[#2EE6A6]">
            {info}
          </div>
        )}

        {step === "email" && (
          <form onSubmit={handleEmailContinue} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#F7F3FF]/70"
              >
                Email address
              </label>
              <input
                id="login-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="focus-ring w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-sm text-[#F7F3FF] placeholder:text-[#F7F3FF]/35"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !email.trim()}
              className="btn-primary focus-ring w-full rounded-xl py-3 text-sm"
            >
              {loading ? "Checking…" : "Continue"}
            </button>
          </form>
        )}

        {step === "password" && (
          <form onSubmit={handlePasswordLogin} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="login-password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#F7F3FF]/70"
              >
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                autoFocus
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="focus-ring w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-sm text-[#F7F3FF] placeholder:text-[#F7F3FF]/35"
              />
            </div>

            <button
              type="submit"
              disabled={loading || !password}
              className="btn-mint focus-ring w-full rounded-xl py-3 text-sm"
            >
              {loading ? "Signing in…" : "Sign in with password"}
            </button>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                disabled={loading}
                onClick={() => void sendOtpCode("forgot")}
                className="focus-ring rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-[#FF6B2C] hover:bg-white/10"
              >
                Forgot password?
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => void sendOtpCode("otp")}
                className="focus-ring rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-[#F7F3FF]/85 hover:bg-white/10"
              >
                Login with new OTP
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setStep("email");
                setError(null);
                setInfo(null);
              }}
              className="focus-ring block text-xs text-[#F7F3FF]/60 hover:text-white"
            >
              ← Use a different email
            </button>
          </form>
        )}

        {step === "otp" && (
          <div className="mt-6 space-y-5">
            {renderOtpBoxes()}

            <button
              type="button"
              disabled={loading || digits.join("").length !== 6}
              onClick={() => verifyCode()}
              className="btn-mint focus-ring w-full rounded-xl py-3 text-sm"
            >
              {loading ? "Verifying…" : "Verify & continue"}
            </button>

            <div className="flex items-center justify-between text-xs text-[#F7F3FF]/65">
              <button
                type="button"
                onClick={() => {
                  setStep("email");
                  setDigits(["", "", "", "", "", ""]);
                  setError(null);
                  setInfo(null);
                }}
                className="focus-ring rounded px-1 py-0.5 hover:text-white"
              >
                ← Change email
              </button>
              <button
                type="button"
                disabled={cooldown > 0 || loading}
                onClick={() => void sendOtpCode("otp")}
                className="focus-ring rounded px-1 py-0.5 text-[#FF6B2C] hover:underline disabled:text-[#F7F3FF]/40 disabled:no-underline"
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend code"}
              </button>
            </div>
          </div>
        )}

        {step === "set_password" && (
          <form onSubmit={handleSetPassword} className="mt-6 space-y-4">
            <div>
              <label
                htmlFor="create-password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#F7F3FF]/70"
              >
                New password (min 6 characters)
              </label>
              <input
                id="create-password"
                type="password"
                required
                minLength={6}
                autoFocus
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Choose a password"
                className="focus-ring w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-sm text-[#F7F3FF] placeholder:text-[#F7F3FF]/35"
              />
            </div>

            <button
              type="submit"
              disabled={loading || newPassword.length < 6}
              className="btn-primary focus-ring w-full rounded-xl py-3 text-sm"
            >
              {loading ? "Saving…" : "Save password & continue"}
            </button>

            <button
              type="button"
              onClick={() => router.push(nextDestination)}
              className="focus-ring w-full rounded-xl py-2 text-xs text-[#F7F3FF]/60 hover:text-white"
            >
              Skip for now →
            </button>
          </form>
        )}

        {step === "forgot" && (
          <form onSubmit={handleForgotReset} className="mt-6 space-y-5">
            {renderOtpBoxes()}

            <div>
              <label
                htmlFor="reset-password"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#F7F3FF]/70"
              >
                New password (min 6 characters)
              </label>
              <input
                id="reset-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter new password"
                className="focus-ring w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-sm text-[#F7F3FF] placeholder:text-[#F7F3FF]/35"
              />
            </div>

            <button
              type="submit"
              disabled={loading || digits.join("").length !== 6 || newPassword.length < 6}
              className="btn-mint focus-ring w-full rounded-xl py-3 text-sm"
            >
              {loading ? "Resetting…" : "Reset password & sign in"}
            </button>

            <div className="flex items-center justify-between text-xs text-[#F7F3FF]/65">
              <button
                type="button"
                onClick={() => {
                  setStep("password");
                  setError(null);
                }}
                className="focus-ring rounded px-1 py-0.5 hover:text-white"
              >
                ← Back to password
              </button>
              <button
                type="button"
                disabled={cooldown > 0 || loading}
                onClick={() => void sendOtpCode("forgot")}
                className="focus-ring rounded px-1 py-0.5 text-[#FF6B2C] hover:underline disabled:text-[#F7F3FF]/40 disabled:no-underline"
              >
                {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend OTP"}
              </button>
            </div>
          </form>
        )}
      </GlassCard>
    </main>
  );
}
