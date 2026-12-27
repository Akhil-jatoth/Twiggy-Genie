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
  const [cartSummary, setCartSummary] = useState<{
    itemCount: number;
    subtotal: number;
  }>({ itemCount: 0, subtotal: 0 });

  useEffect(() => {
    let active = true;
    fetch("/api/auth/me", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        setMe(data);
        if (data?.user) {
          fetch("/api/cart", { credentials: "include" })
            .then((r) => (r.ok ? r.json() : null))
            .then((c) => {
              if (active && c?.cart) {
                setCartSummary({
                  itemCount: Number(c.cart.itemCount || 0),
                  subtotal: Number(c.cart.subtotal || 0),
                });
              }
            })
            .catch(() => {});
        } else {
          setCartSummary({ itemCount: 0, subtotal: 0 });
        }
      })
      .catch(() => {
        if (active) setMe(null);
      });
    return () => {
      active = false;
    };
  }, [pathname]);

  useEffect(() => {
    const handleCartUpdated = (ev: Event) => {
      const detail = (
        ev as CustomEvent<{ itemCount?: number; subtotal?: number }>
      ).detail;
      if (detail) {
        setCartSummary({
          itemCount: Number(detail.itemCount || 0),
          subtotal: Number(detail.subtotal || 0),
        });
      }
    };
    window.addEventListener("tg-cart-updated", handleCartUpdated);
    const handleProfileUpdated = () => {
      fetch("/api/auth/me", { credentials: "include" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data) setMe(data);
        })
        .catch(() => {});
    };
    window.addEventListener("tg-profile-updated", handleProfileUpdated);
    return () => {
      window.removeEventListener("tg-cart-updated", handleCartUpdated);
      window.removeEventListener("tg-profile-updated", handleProfileUpdated);
    };
  }, []);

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

  const displayName =
    me?.profile?.name?.trim().split(/\s+/)[0] ||
    me?.user?.email?.split("@")[0] ||
    null;
  const initial = displayName ? displayName[0].toUpperCase() : "G";

  const mobileTab = (href: string, label: string, icon: React.ReactNode) => {
    const active = pathname === href || (href !== "/" && pathname?.startsWith(href));
    return (
      <Link
        href={href}
        className={`focus-ring flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium transition ${
          active ? "text-[#FF6B2C]" : "text-[#F7F3FF]/60 hover:text-[#F7F3FF]"
        }`}
      >
        <span className="flex h-5 w-5 items-center justify-center">{icon}</span>
        <span>{label}</span>
      </Link>
    );
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-white/10 bg-[#0B0714]/85 backdrop-blur-2xl">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-4 sm:h-16 sm:px-6">
          <Link
            href="/"
            className="focus-ring flex shrink-0 items-center gap-2.5 rounded-full pr-2"
          >
            <img
              src="/logos/twiggy-genie-icon.svg"
              alt="Twiggy Genie logo"
              className="h-8 w-8 rounded-xl shadow-lg shadow-[#FF6B2C]/25 sm:h-9 sm:w-9"
            />
            <div className="leading-tight">
              <span className="block whitespace-nowrap font-display text-base font-bold tracking-tight text-[#F7F3FF] sm:text-lg">
                Twiggy Genie
              </span>
              <span className="hidden text-[10px] font-medium uppercase tracking-widest text-[#F7F3FF]/50 md:block">
                Safe AI Food Concierge
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            {me?.profile?.city && (
              <Link
                href="/profile"
                className="focus-ring hidden items-center gap-2 rounded-full border border-white/12 bg-white/5 px-3 py-1 text-xs lg:inline-flex"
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

            {/* Desktop Nav Links */}
            <nav className="hidden items-center gap-1.5 md:flex" aria-label="Primary navigation">
              {navLink("/chat", "Genie")}
              {navLink("/favorites", "Alerts")}
              {navLink("/orders", "Orders")}
              {navLink("/profile", "Profile")}
            </nav>

            {/* User Pill + Sign in/out (clean on both mobile & desktop) */}
            {me?.user ? (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/profile"
                  className="focus-ring inline-flex items-center gap-1.5 rounded-full border border-[#FF6B2C]/40 bg-white/5 py-1 pl-1 pr-2.5 text-xs font-semibold text-[#F7F3FF]"
                >
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-bold text-[#0B0714]"
                    style={{
                      background: "linear-gradient(135deg, #FF6B2C 0%, #FF3D81 100%)",
                    }}
                  >
                    {initial}
                  </span>
                  <span className="max-w-[90px] truncate">{displayName}</span>
                </Link>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="focus-ring rounded-full border border-white/15 bg-white/4 px-3 py-1.5 text-xs font-semibold text-[#F7F3FF]/85 transition hover:border-[#FF3D81]/60 hover:bg-[#FF3D81]/12 hover:text-white"
                >
                  <span className="hidden sm:inline">Sign out</span>
                  <span className="sm:hidden">↪</span>
                </button>
              </div>
            ) : (
              <Link
                href="/login"
                className="btn-primary focus-ring rounded-full px-4 py-1.5 text-xs sm:text-sm"
              >
                Sign in
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Bottom Navigation Bar (like CogniCart reference) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex h-14 items-center border-t border-white/12 bg-[#0B0714]/95 px-2 backdrop-blur-2xl md:hidden"
      >
        {mobileTab(
          "/chat",
          "Genie",
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
            <path d="M12 3l1.9 4.7L18.5 9.5l-4.6 1.8L12 16l-1.9-4.7L5.5 9.5l4.6-1.8L12 3z" />
          </svg>
        )}
        {mobileTab(
          "/favorites",
          "Alerts",
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
            <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
            <path d="M13.73 21a2 2 0 0 1-3.46 0" />
          </svg>
        )}
        <button
          type="button"
          onClick={() => {
            if (pathname === "/chat") {
              window.dispatchEvent(new Event("tg-open-cart"));
            } else {
              router.push("/chat?cart=1");
            }
          }}
          aria-label={`Cart${cartSummary.itemCount > 0 ? ` (${cartSummary.itemCount} items, ₹${cartSummary.subtotal})` : ""}`}
          className={`focus-ring relative flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[11px] font-medium transition ${
            cartSummary.itemCount > 0
              ? "text-[#2EE6A6]"
              : "text-[#F7F3FF]/60 hover:text-[#F7F3FF]"
          }`}
        >
          <span className="relative flex h-5 w-5 items-center justify-center">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
              <circle cx="9" cy="21" r="1" />
              <circle cx="20" cy="21" r="1" />
              <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
            </svg>
            {cartSummary.itemCount > 0 && (
              <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#FF6B2C] px-1 text-[9px] font-extrabold text-[#0B0714]">
                {cartSummary.itemCount}
              </span>
            )}
          </span>
          <span>
            {cartSummary.itemCount > 0 ? `₹${cartSummary.subtotal}` : "Cart"}
          </span>
        </button>
        {mobileTab(
          "/orders",
          "Orders",
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
            <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" />
            <line x1="3" y1="6" x2="21" y2="6" />
            <path d="M16 10a4 4 0 0 1-8 0" />
          </svg>
        )}
        {mobileTab(
          "/profile",
          "Profile",
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-5 w-5">
            <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
            <circle cx="12" cy="7" r="4" />
          </svg>
        )}
      </nav>
    </>
  );
}
