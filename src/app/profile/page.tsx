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
  const [genieKey, setGenieKey] = useState<string>("");
  const [secretPassphrase, setSecretPassphrase] = useState<string>("");
  const [showSecret, setShowSecret] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);

  const createClientGenieKey = () => {
    const bytes = new Uint8Array(6);
    crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase();
    return `TG-${hex.slice(0, 4)}-${hex.slice(4, 8)}-${hex.slice(8, 12)}`;
  };

  const createUnguessablePassphrase = () => {
    const adj = ["Saffron", "Obsidian", "Velvet", "Cosmic", "Emerald", "Nebula", "Royal", "Amber"];
    const noun = ["Biryani", "Mango", "Cardamom", "Pepper", "Lotus", "Truffle", "Clove", "Pistachio"];
    const nums = new Uint32Array(3);
    crypto.getRandomValues(nums);
    return `${adj[nums[0] % adj.length]}-${noun[nums[1] % noun.length]}-${100 + (nums[2] % 900)}`;
  };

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
          setGenieKey(json.profile.genieKey || "");
          setSecretPassphrase(json.profile.secretPassphrase || "");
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
          ...(genieKey.trim() ? { genieKey: genieKey.trim() } : {}),
          secretPassphrase: secretPassphrase.trim() || null,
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

          {/* Unique Unguessable Genie Key & Secret Voice Pass */}
          <div className="rounded-2xl border border-[#2EE6A6]/30 bg-gradient-to-br from-[#2EE6A6]/8 via-black/30 to-[#FF6B2C]/8 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-[#2EE6A6]">
                  Private Genie Vault
                </span>
                <p className="mt-0.5 text-[11px] text-[#F7F3FF]/65">
                  Cryptographically unique ID &amp; secret code only you know.
                </p>
              </div>
              <span className="rounded-full border border-[#2EE6A6]/35 bg-[#2EE6A6]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-[#2EE6A6]">
                Unguessable
              </span>
            </div>

            <div className="mt-3">
              <span className="mb-1 block text-[11px] font-semibold text-[#F7F3FF]/70">
                Your Unique Genie Key
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <code className="flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 font-mono text-xs font-bold tracking-wider text-[#2EE6A6]">
                  {genieKey || "TG-••••-••••-••••"}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    if (!genieKey) return;
                    void navigator.clipboard?.writeText(genieKey);
                    setCopiedKey(true);
                    window.setTimeout(() => setCopiedKey(false), 1800);
                  }}
                  className="focus-ring rounded-xl border border-white/15 bg-white/8 px-3 py-2 text-xs font-semibold text-[#F7F3FF] hover:bg-white/15"
                >
                  {copiedKey ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  onClick={() => setGenieKey(createClientGenieKey())}
                  className="focus-ring rounded-xl border border-[#FF6B2C]/45 bg-[#FF6B2C]/15 px-3 py-2 text-xs font-semibold text-[#FF6B2C] hover:bg-[#FF6B2C]/25"
                >
                  Regenerate
                </button>
              </div>
            </div>

            <div className="mt-3">
              <label
                htmlFor="prof-secret-pass"
                className="mb-1 block text-[11px] font-semibold text-[#F7F3FF]/70"
              >
                Secret Delivery / Voice Code (optional)
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  id="prof-secret-pass"
                  type={showSecret ? "text" : "password"}
                  value={secretPassphrase}
                  onChange={(e) => setSecretPassphrase(e.target.value)}
                  placeholder="Tap Randomize or type a secret code…"
                  className="focus-ring min-w-[180px] flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-[#F7F3FF]"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((v) => !v)}
                  className="focus-ring rounded-xl border border-white/15 bg-white/8 px-3 py-2 text-xs font-semibold text-[#F7F3FF]/85 hover:text-white"
                >
                  {showSecret ? "Hide" : "Show"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSecretPassphrase(createUnguessablePassphrase());
                    setShowSecret(true);
                  }}
                  className="focus-ring rounded-xl border border-[#2EE6A6]/45 bg-[#2EE6A6]/15 px-3 py-2 text-xs font-semibold text-[#2EE6A6] hover:bg-[#2EE6A6]/25"
                >
                  Randomize
                </button>
              </div>
            </div>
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
