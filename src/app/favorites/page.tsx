"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { GlassCard } from "@/components/GlassCard";
import { useToast } from "@/components/ToastProvider";

interface FavoriteAlertItem {
  id: string;
  dishId: string;
  dishName: string;
  restaurantId: string;
  restaurantName: string;
  initialPrice: number;
  currentPrice: number;
  targetPrice: number;
  notifiedAt: string | null;
  status: "WATCHING" | "TARGET_REACHED";
  updatedAt: string;
}

export default function FavoritesPage() {
  const router = useRouter();
  const { pushToast } = useToast();
  const [alerts, setAlerts] = useState<FavoriteAlertItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [editTargets, setEditTargets] = useState<Record<string, string>>({});
  const [dropPrices, setDropPrices] = useState<Record<string, string>>({});

  const loadAlerts = useCallback(async () => {
    try {
      const res = await fetch("/api/favorites", { credentials: "include" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (res.ok) {
        const json = await res.json();
        const list = (json.alerts || []) as FavoriteAlertItem[];
        setAlerts(list);
        const targets: Record<string, string> = {};
        const drops: Record<string, string> = {};
        for (const a of list) {
          targets[a.dishId] = String(a.targetPrice);
          drops[a.dishId] = String(a.targetPrice);
        }
        setEditTargets(targets);
        setDropPrices(drops);
      }
    } catch {
      setNotice({ tone: "error", text: "Could not load favorite alerts." });
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  const handleUpdateTarget = async (dishId: string) => {
    const val = Number(editTargets[dishId]);
    if (!Number.isFinite(val) || val <= 0) return;
    setBusyId(dishId);
    setNotice(null);
    try {
      const res = await fetch("/api/favorites", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ dishId, targetPrice: Math.round(val) }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ tone: "error", text: json?.error?.message || "Update failed." });
        return;
      }
      const msg = json.emailSent
        ? `Target updated to ₹${Math.round(val)} — price already qualifies, alert email sent!`
        : `Alert target updated to ₹${Math.round(val)}.`;
      setNotice({ tone: "ok", text: msg });
      pushToast({ tone: "ok", title: "Target Updated", description: msg });
      await loadAlerts();
    } finally {
      setBusyId(null);
    }
  };

  const handleSimulateDrop = async (dishId: string) => {
    const newPrice = Number(dropPrices[dishId]);
    if (!Number.isFinite(newPrice) || newPrice <= 0) return;
    setBusyId(dishId);
    setNotice(null);
    try {
      const res = await fetch("/api/favorites/simulate-drop", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ dishId, newPrice: Math.round(newPrice) }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({ tone: "error", text: json?.error?.message || "Price update failed." });
        return;
      }
      const msg =
        json.notifiedCount > 0
          ? `Price dropped from ₹${json.oldPrice} to ₹${json.newPrice}! Sent alert email to ${json.notifiedEmails.join(", ")}.`
          : `Price updated to ₹${json.newPrice} (no new alert emails triggered).`;
      setNotice({ tone: "ok", text: msg });
      pushToast({
        tone: "ok",
        title: json.notifiedCount > 0 ? "Price Drop Email Sent!" : "Price Updated",
        description: msg,
      });
      await loadAlerts();
    } finally {
      setBusyId(null);
    }
  };

  const handleRemove = async (dishId: string) => {
    setBusyId(dishId);
    setNotice(null);
    try {
      const res = await fetch(`/api/favorites/${encodeURIComponent(dishId)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        setAlerts((prev) => prev.filter((a) => a.dishId !== dishId));
        setNotice({ tone: "ok", text: "Removed from Favorites & Alerts." });
        pushToast({
          tone: "ok",
          title: "Alert Removed",
          description: "Dish removed from Favorites & Alerts.",
        });
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F7F3FF]">
            Favorites &amp; Price Drop Alerts
          </h1>
          <p className="text-sm text-[#F7F3FF]/65">
            Set your target price (₹) on any favorite dish. As soon as its price drops to or below your target, we email you automatically.
          </p>
        </div>
        <Link href="/chat" className="btn-primary focus-ring rounded-full px-4 py-2 text-xs">
          Browse dishes in Genie
        </Link>
      </div>

      {notice && (
        <div
          role="status"
          className={`mb-5 rounded-xl border px-4 py-3 text-sm ${
            notice.tone === "error"
              ? "border-[#FF3D81]/40 bg-[#FF3D81]/12 text-[#FF3D81]"
              : "border-[#2EE6A6]/35 bg-[#2EE6A6]/10 text-[#2EE6A6]"
          }`}
        >
          {notice.text}
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-sm text-[#F7F3FF]/60">
          Loading your favorite alerts…
        </div>
      ) : alerts.length === 0 ? (
        <GlassCard className="p-10 text-center">
          <p className="font-display text-lg font-bold text-[#F7F3FF]">
            No favorite price alerts yet
          </p>
          <p className="mx-auto mt-1.5 max-w-md text-sm text-[#F7F3FF]/60">
            In Genie Chat, click the <span className="text-[#FF3D81]">♡ Alert</span> button on any dish card to set a target price (e.g. ₹200 dish → alert me at ₹150).
          </p>
          <Link
            href="/chat"
            className="btn-mint focus-ring mt-5 inline-block rounded-full px-6 py-2.5 text-sm"
          >
            Open Genie chat
          </Link>
        </GlassCard>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {alerts.map((item) => {
            const reached = item.status === "TARGET_REACHED";
            return (
              <GlassCard key={item.id} className="p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider ${
                        reached
                          ? "bg-[#2EE6A6]/15 text-[#2EE6A6]"
                          : "bg-[#FF6B2C]/15 text-[#FF6B2C]"
                      }`}
                    >
                      {reached ? "Target Reached · Emailed" : "Watching Price"}
                    </span>
                    <h2 className="mt-2 font-display text-base font-bold text-[#F7F3FF]">
                      {item.dishName}
                    </h2>
                    <p className="text-xs text-[#F7F3FF]/60">
                      {item.restaurantName} · {item.dishId}
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={busyId === item.dishId}
                    onClick={() => void handleRemove(item.dishId)}
                    className="focus-ring rounded-lg px-2 py-1 text-xs text-[#FF3D81] hover:bg-[#FF3D81]/12 disabled:opacity-50"
                  >
                    Remove
                  </button>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-white/10 bg-black/25 p-3">
                  <div>
                    <span className="block text-[10px] uppercase tracking-wider text-[#F7F3FF]/55">
                      Current Price
                    </span>
                    <span className="font-display text-lg font-bold text-[#F7F3FF]">
                      ₹{item.currentPrice}
                    </span>
                  </div>
                  <div>
                    <span className="block text-[10px] uppercase tracking-wider text-[#F7F3FF]/55">
                      Your Target
                    </span>
                    <span className="font-display text-lg font-bold text-[#2EE6A6]">
                      ≤ ₹{item.targetPrice}
                    </span>
                  </div>
                </div>

                <div className="mt-4 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <label className="text-xs text-[#F7F3FF]/65">Target ₹</label>
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      value={editTargets[item.dishId] ?? ""}
                      onChange={(e) =>
                        setEditTargets((prev) => ({
                          ...prev,
                          [item.dishId]: e.target.value,
                        }))
                      }
                      className="focus-ring w-24 rounded-lg border border-white/15 bg-black/30 px-2.5 py-1 text-xs text-[#F7F3FF]"
                    />
                    <button
                      type="button"
                      disabled={busyId === item.dishId}
                      onClick={() => void handleUpdateTarget(item.dishId)}
                      className="focus-ring rounded-lg border border-white/15 bg-white/8 px-3 py-1 text-xs font-semibold text-[#F7F3FF] hover:bg-white/15 disabled:opacity-50"
                    >
                      Save target
                    </button>
                  </div>

                  <div className="flex items-center gap-2 border-t border-white/10 pt-2.5">
                    <label className="text-xs text-[#F7F3FF]/65">Test drop to ₹</label>
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      value={dropPrices[item.dishId] ?? ""}
                      onChange={(e) =>
                        setDropPrices((prev) => ({
                          ...prev,
                          [item.dishId]: e.target.value,
                        }))
                      }
                      className="focus-ring w-24 rounded-lg border border-white/15 bg-black/30 px-2.5 py-1 text-xs text-[#F7F3FF]"
                    />
                    <button
                      type="button"
                      disabled={busyId === item.dishId}
                      onClick={() => void handleSimulateDrop(item.dishId)}
                      className="btn-mint focus-ring rounded-lg px-3 py-1 text-xs disabled:opacity-50"
                    >
                      Trigger Price Drop &amp; Email
                    </button>
                  </div>
                </div>
              </GlassCard>
            );
          })}
        </div>
      )}
    </main>
  );
}
