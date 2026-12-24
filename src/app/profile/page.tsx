"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ALLERGENS, CITIES, DIETS, type Allergen, type City, type Diet } from "@/lib/constants";
import { GlassCard } from "@/components/GlassCard";

export default function ProfilePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState<City>("Bengaluru");
  const [diet, setDiet] = useState<Diet>("veg");
  const [allergens, setAllergens] = useState<Allergen[]>([]);
  const [defaultBudget, setDefaultBudget] = useState<string>("500");

  useEffect(() => {
    fetch("/api/profile", { credentials: "include" })
      .then(async (res) => {
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        const json = await res.json();
        if (json.profile) {
          setName(json.profile.name || "");
          setAddress(json.profile.address || "");
          setCity(json.profile.city || "Bengaluru");
          setDiet(json.profile.diet || "veg");
          setAllergens(json.profile.allergens || []);
          setDefaultBudget(
            json.profile.defaultBudget ? String(json.profile.defaultBudget) : ""
          );
        }
      })
      .catch(() => setError("Could not load your profile."))
      .finally(() => setLoading(false));
  }, [router]);

  const toggleAllergen = (a: Allergen) => {
    setAllergens((prev) =>
      prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaved(false);
    setSaving(true);
    try {
      const budgetNum = defaultBudget.trim() ? Number(defaultBudget) : null;
      const res = await fetch("/api/profile", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          name: name.trim(),
          address: address.trim(),
          city,
          diet,
          allergens,
          defaultBudget: budgetNum && budgetNum > 0 ? Math.round(budgetNum) : null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message || "Failed to save profile.");
        return;
      }
      setSaved(true);
    } catch {
      setError("Network error while saving.");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-16 text-center text-[#F7F3FF]/60">
        <div className="mx-auto mb-3 h-6 w-6 animate-spin rounded-full border-2 border-[#FF6B2C] border-t-transparent" />
        Loading profile…
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-10 sm:px-6">
      <GlassCard className="p-6 sm:p-8">
        <h1 className="font-display text-2xl font-bold text-[#F7F3FF]">
          Your Taste & Safety Profile
        </h1>
        <p className="mt-1 text-sm text-[#F7F3FF]/65">
          Twiggy Genie enforces your diet, allergens, and default budget in server code on every order.
        </p>

        {error && (
          <div
            role="alert"
            className="mt-4 rounded-xl border border-[#FF3D81]/40 bg-[#FF3D81]/12 px-3.5 py-2.5 text-sm text-[#FF3D81]"
          >
            {error}
          </div>
        )}
        {saved && (
          <div className="mt-4 flex items-center justify-between rounded-xl border border-[#2EE6A6]/35 bg-[#2EE6A6]/10 px-3.5 py-2.5 text-sm text-[#2EE6A6]">
            <span>Profile saved! Guardrails are now active.</span>
            <button
              type="button"
              onClick={() => router.push("/chat")}
              className="focus-ring font-semibold underline"
            >
              Open Genie →
            </button>
          </div>
        )}

        <form onSubmit={handleSave} className="mt-6 space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="prof-name"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#F7F3FF]/70"
              >
                Name
              </label>
              <input
                id="prof-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="focus-ring w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-sm text-[#F7F3FF]"
              />
            </div>

            <div>
              <label
                htmlFor="prof-city"
                className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#F7F3FF]/70"
              >
                City
              </label>
              <select
                id="prof-city"
                value={city}
                onChange={(e) => setCity(e.target.value as City)}
                className="focus-ring w-full rounded-xl border border-white/15 bg-[#150E24] px-3.5 py-2.5 text-sm text-[#F7F3FF]"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="prof-address"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#F7F3FF]/70"
            >
              Delivery address
            </label>
            <input
              id="prof-address"
              required
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="House / street / area"
              className="focus-ring w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-sm text-[#F7F3FF]"
            />
          </div>

          <div>
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#F7F3FF]/70">
              Diet preference
            </span>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {DIETS.map((d) => {
                const active = diet === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDiet(d)}
                    className={`focus-ring rounded-xl border px-3 py-2 text-sm font-semibold capitalize transition ${
                      active
                        ? "border-[#2EE6A6] bg-[#2EE6A6]/15 text-[#2EE6A6]"
                        : "border-white/15 bg-white/4 text-[#F7F3FF]/75 hover:bg-white/8"
                    }`}
                  >
                    {d}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className="mb-2 block text-xs font-semibold uppercase tracking-wider text-[#F7F3FF]/70">
              Allergens to strictly block
            </span>
            <div className="flex flex-wrap gap-2">
              {ALLERGENS.map((a) => {
                const active = allergens.includes(a);
                return (
                  <button
                    key={a}
                    type="button"
                    onClick={() => toggleAllergen(a)}
                    className={`focus-ring rounded-full border px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                      active
                        ? "border-[#FF3D81] bg-[#FF3D81]/20 text-[#FF3D81]"
                        : "border-white/15 bg-white/4 text-[#F7F3FF]/75 hover:bg-white/8"
                    }`}
                  >
                    {active ? "✕ " : ""}
                    {a.replace("_", " ")}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="prof-budget"
              className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#F7F3FF]/70"
            >
              Default budget per order (₹, optional)
            </label>
            <input
              id="prof-budget"
              type="number"
              min={50}
              max={100000}
              value={defaultBudget}
              onChange={(e) => setDefaultBudget(e.target.value)}
              placeholder="e.g. 500"
              className="focus-ring w-full rounded-xl border border-white/15 bg-black/30 px-3.5 py-2.5 text-sm text-[#F7F3FF]"
            />
          </div>

          <button
            type="submit"
            disabled={saving}
            className="btn-primary focus-ring w-full rounded-xl py-3 text-sm"
          >
            {saving ? "Saving…" : "Save profile"}
          </button>
        </form>
      </GlassCard>
    </main>
  );
}
