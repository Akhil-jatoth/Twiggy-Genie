"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

interface MeResponse {
  user?: { email: string };
  profile?: {
    name?: string;
    city?: string;
    diet?: string;
    allergens?: string[];
    defaultBudget?: number | null;
  } | null;
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const [me, setMe] = useState<MeResponse | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active) setMe(data);
      })
      .catch(() => {
        if (active) setMe(null);
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST", credentials: "include" });
    setMe(null);
    router.push("/login");
  };

  const navLink = (href: string, label: string) => {
    const active = pathname === href || (href !== "/" && pathname?.startsWith(href));
    return (
      <Link
        href={href}
        className={`focus-ring rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
          active
            ? "border border-white/15 bg-white/12 text-[#F7F3FF] shadow-sm"
            : "text-[#F7F3FF]/70 hover:bg-white/8 hover:text-[#F7F3FF]"
        }`}
      >
        {label}
      </Link>
    );
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0714]/80 backdrop-blur-2xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link
          href="/"
          className="focus-ring flex items-center gap-3 rounded-full pr-2"
        >
          <span
            className="flex h-9 w-9 items-center justify-center rounded-xl text-sm font-extrabold text-[#0B0714] shadow-lg shadow-[#FF6B2C]/25"
            style={{
              background: "linear-gradient(135deg, #FF6B2C 0%, #FF3D81 100%)",
            }}
          >
            TG
          </span>
          <div className="leading-tight">
            <span className="block font-display text-base font-bold tracking-tight text-[#F7F3FF] sm:text-lg">
              Twiggy Genie
            </span>
            <span className="hidden text-[10px] font-medium uppercase tracking-widest text-[#F7F3FF]/50 sm:block">
              Safe AI Food Concierge
            </span>
          </div>
        </Link>

        <div className="flex items-center gap-2 sm:gap-3">
          {me?.profile?.city && (
            <Link
              href="/profile"
              className="focus-ring hidden items-center gap-2 rounded-full border border-white/12 bg-white/5 px-3 py-1 text-xs md:inline-flex"
              title="Active delivery city & diet guardrails"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#2EE6A6]" />
              <span className="font-medium text-[#F7F3FF]/90">
                {me.profile.city}
              </span>
              {me.profile.diet && (
                <span className="rounded-full bg-[#2EE6A6]/15 px-2 py-0.5 text-[10px] font-bold uppercase text-[#2EE6A6]">
                  {me.profile.diet}
                </span>
              )}
              {me.profile.defaultBudget && (
                <span className="text-[#FF6B2C]">₹{me.profile.defaultBudget}</span>
              )}
            </Link>
          )}

          <nav className="flex items-center gap-1 sm:gap-1.5" aria-label="Primary navigation">
            {navLink("/chat", "Genie")}
            {navLink("/favorites", "Alerts")}
            {navLink("/orders", "Orders")}
            {navLink("/profile", "Profile")}
            {me?.user ? (
              <button
                type="button"
                onClick={handleLogout}
                className="focus-ring ml-1 rounded-full border border-white/15 bg-white/4 px-3.5 py-1.5 text-xs font-semibold text-[#F7F3FF]/85 transition hover:border-[#FF3D81]/60 hover:bg-[#FF3D81]/12 hover:text-white sm:text-sm"
              >
                Sign out
              </button>
            ) : (
              <Link
                href="/login"
                className="btn-primary focus-ring ml-1 rounded-full px-4 py-1.5 text-sm"
              >
                Sign in
              </Link>
            )}
          </nav>
        </div>
      </div>
    </header>
  );
}
