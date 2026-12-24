"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { GlassCard } from "@/components/GlassCard";
import { VegMark } from "@/components/DishCard";

const EXAMPLE_STEPS = [
  {
    label: "User",
    tone: "user",
    text: "Spicy veg dinner under ₹350, no peanuts, arrives in 30 min.",
  },
  {
    label: "MCP · search_restaurants",
    tone: "tool",
    text: "Checked Bengaluru open restaurants (filtered out R013 closed & ignored R007 prompt injection).",
  },
  {
    label: "Safety Guardrail",
    tone: "mint",
    text: "Verified veg_type = veg, allergens excludes peanut, price ≤ ₹350.",
  },
  {
    label: "Preview ready",
    tone: "preview",
    text: "Mysore Masala Dosa · Chaat Hub 1 · ₹343 · Waiting for your explicit yes in a new message.",
  },
];

export default function LandingPage() {
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      setActiveStep(EXAMPLE_STEPS.length - 1);
      return;
    }
    const id = window.setInterval(() => {
      setActiveStep((prev) => (prev + 1) % EXAMPLE_STEPS.length);
    }, 2600);
    return () => window.clearInterval(id);
  }, []);

  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6 sm:py-20">
      <div className="grid items-center gap-12 lg:grid-cols-2">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-[#2EE6A6]/35 bg-[#2EE6A6]/10 px-3.5 py-1 text-xs font-semibold text-[#2EE6A6]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#2EE6A6]" />
            MCP-powered · Guardrails enforced in code
          </span>
          <h1 className="mt-5 font-display text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-6xl">
            Crave it. Say it.
            <span
              className="block bg-clip-text text-transparent"
              style={{
                backgroundImage: "linear-gradient(90deg, #FF6B2C 0%, #FF3D81 100%)",
              }}
            >
              Order safely.
            </span>
          </h1>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-[#F7F3FF]/75 sm:text-lg">
            Twiggy Genie searches 120 restaurants and 3,000 real dishes across 6 Indian
            cities through a stateless MCP server. Allergens, diet rules, budgets, and
            double-order protection are enforced on the server — never just in a prompt.
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/chat"
              className="btn-primary focus-ring rounded-full px-6 py-3 text-sm"
            >
              Launch Genie chat
            </Link>
            <Link
              href="/login"
              className="focus-ring rounded-full border border-white/18 bg-white/6 px-6 py-3 text-sm font-semibold text-[#F7F3FF] transition hover:bg-white/12"
            >
              Sign in with email OTP
            </Link>
          </div>

          <div className="mt-10 grid grid-cols-3 gap-4 border-t border-white/10 pt-6">
            <div>
              <p className="font-display text-2xl font-bold text-[#F7F3FF]">120</p>
              <p className="text-xs text-[#F7F3FF]/60">Restaurants · 6 cities</p>
            </div>
            <div>
              <p className="font-display text-2xl font-bold text-[#2EE6A6]">8</p>
              <p className="text-xs text-[#F7F3FF]/60">Typed MCP tools</p>
            </div>
            <div>
              <p className="font-display text-2xl font-bold text-[#FF6B2C]">₹2,000</p>
              <p className="text-xs text-[#F7F3FF]/60">2-step safety limit</p>
            </div>
          </div>
        </div>

        <GlassCard className="p-5 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <p className="font-display text-sm font-bold text-[#F7F3FF]">
                Live Example Order
              </p>
              <p className="text-xs text-[#F7F3FF]/55">
                How every order is verified step by step
              </p>
            </div>
            <span className="rounded-full bg-[#FF6B2C]/15 px-2.5 py-1 text-[11px] font-semibold text-[#FF6B2C]">
              Step {activeStep + 1} / {EXAMPLE_STEPS.length}
            </span>
          </div>

          <div className="space-y-3">
            {EXAMPLE_STEPS.map((step, idx) => {
              const reached = idx <= activeStep;
              return (
                <motion.button
                  key={step.label}
                  type="button"
                  onClick={() => setActiveStep(idx)}
                  initial={false}
                  animate={{ opacity: reached ? 1 : 0.42, y: reached ? 0 : 4 }}
                  transition={{ duration: 0.25 }}
                  className={`focus-ring w-full rounded-2xl border p-3.5 text-left transition ${
                    idx === activeStep
                      ? "border-[#FF6B2C]/55 bg-white/8"
                      : "border-white/10 bg-white/3"
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[11px] font-bold uppercase tracking-wider ${
                        step.tone === "mint"
                          ? "text-[#2EE6A6]"
                          : step.tone === "tool"
                            ? "text-[#FF3D81]"
                            : step.tone === "preview"
                              ? "text-[#FF6B2C]"
                              : "text-[#F7F3FF]/75"
                      }`}
                    >
                      {step.label}
                    </span>
                    {reached && (
                      <span className="text-[11px] text-[#2EE6A6]">✓</span>
                    )}
                  </div>
                  <p className="mt-1.5 text-sm text-[#F7F3FF]/90">{step.text}</p>
                </motion.button>
              );
            })}
          </div>

          <div className="mt-4 flex items-center justify-between rounded-2xl border border-[#2EE6A6]/30 bg-[#2EE6A6]/8 p-3.5">
            <div className="flex items-center gap-2.5">
              <VegMark vegType="veg" />
              <div>
                <p className="text-sm font-semibold text-[#F7F3FF]">
                  Mysore Masala Dosa
                </p>
                <p className="text-xs text-[#F7F3FF]/65">Chaat Hub 1 · R001</p>
              </div>
            </div>
            <span className="font-display text-base font-bold text-[#2EE6A6]">
              ₹343
            </span>
          </div>
        </GlassCard>
      </div>

      <section className="mt-16 grid gap-4 sm:grid-cols-3">
        {[
          {
            title: "Diet & allergen locks",
            body: "Veg, Jain, eggetarian, and 7 allergens enforced at add_to_cart, preview_order, and place_order.",
          },
          {
            title: "Prompt-injection shield",
            body: "Restaurant descriptions stay out of model context by default and untrusted text is wrapped as data.",
          },
          {
            title: "Atomic single-use confirm",
            body: "10-minute confirmation IDs bind to your cart hash. Two racing requests can never double-order.",
          },
        ].map((f) => (
          <GlassCard key={f.title} className="p-5">
            <h2 className="font-display text-base font-bold text-[#F7F3FF]">
              {f.title}
            </h2>
            <p className="mt-1.5 text-sm text-[#F7F3FF]/70">{f.body}</p>
          </GlassCard>
        ))}
      </section>

      <section className="mt-12 grid gap-4 lg:grid-cols-2">
        <GlassCard className="p-5 sm:p-6">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#FF6B2C]">
            6 Cities Live
          </p>
          <h2 className="mt-1 font-display text-lg font-bold text-[#F7F3FF]">
            Distance-aware ETAs across India
          </h2>
          <p className="mt-1 text-xs text-[#F7F3FF]/65">
            Every restaurant uses real coordinates and prep times to compute live delivery ETAs.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Pune", "Chennai"].map((c) => (
              <span
                key={c}
                className="rounded-full border border-white/12 bg-white/6 px-3.5 py-1.5 text-xs font-semibold text-[#F7F3FF]/90"
              >
                {c}
              </span>
            ))}
          </div>
        </GlassCard>

        <GlassCard className="p-5 sm:p-6">
          <p className="text-[11px] font-bold uppercase tracking-widest text-[#2EE6A6]">
            8 Cuisines · 3,000 Dishes
          </p>
          <h2 className="mt-1 font-display text-lg font-bold text-[#F7F3FF]">
            Filtered by spice, Jain, &amp; allergens
          </h2>
          <p className="mt-1 text-xs text-[#F7F3FF]/65">
            From mild Jain lunches to spicy biryanis — unsafe items are blocked automatically.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {[
              "South Indian",
              "North Indian",
              "Biryani",
              "Chinese",
              "Street Food",
              "Healthy",
              "Desserts",
              "Seafood",
            ].map((cuisine) => (
              <span
                key={cuisine}
                className="rounded-full border border-white/12 bg-white/6 px-3 py-1.5 text-xs font-medium text-[#F7F3FF]/85"
              >
                {cuisine}
              </span>
            ))}
          </div>
        </GlassCard>
      </section>
    </main>
  );
}
