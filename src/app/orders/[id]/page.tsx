"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { GlassCard } from "@/components/GlassCard";

interface OrderDetail {
  id: string;
  restaurantName: string;
  totalAmount: number;
  deliveryAddress: string;
  deliveryCity: string;
  restaurantLocation?: { lat: number; lng: number };
  deliveryLocation?: { lat: number; lng: number };
  etaMinutes: number;
  placedAt: string;
  status: string;
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    lineTotal: number;
  }>;
  tracking: {
    status: string;
    remainingMinutes: number;
    progressPct: number;
    canCancel: boolean;
    steps: Array<{
      status: string;
      reached: boolean;
      estimatedAt: string;
    }>;
  };
}

export default function OrderTrackingPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const [liveMode, setLiveMode] = useState<"sse" | "polling">("sse");
  const [mapView, setMapView] = useState<"route" | "rider">("route");

  const loadOrder = useCallback(async () => {
    if (!params?.id) return;
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(params.id)}`, {
        credentials: "include",
      });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message || "Order not found.");
        return;
      }
      setOrder(json.order);
    } catch {
      setError("Network error loading order.");
    } finally {
      setLoading(false);
    }
  }, [params?.id, router]);

  useEffect(() => {
    if (!params?.id) return;
    let pollTimer: number | undefined;
    let es: EventSource | null = null;

    const startPolling = () => {
      setLiveMode("polling");
      void loadOrder();
      if (!pollTimer) {
        pollTimer = window.setInterval(() => void loadOrder(), 10000);
      }
    };

    if (typeof EventSource !== "undefined") {
      es = new EventSource(`/api/orders/${encodeURIComponent(params.id)}/stream`, {
        withCredentials: true,
      });
      es.addEventListener("order", (evt) => {
        try {
          const data = JSON.parse((evt as MessageEvent).data) as OrderDetail;
          setOrder(data);
          setLoading(false);
          setLiveMode("sse");
        } catch {
          // ignore malformed frame
        }
      });
      es.addEventListener("done", () => {
        es?.close();
      });
      es.onerror = () => {
        es?.close();
        startPolling();
      };
    } else {
      startPolling();
    }

    return () => {
      es?.close();
      if (pollTimer) window.clearInterval(pollTimer);
    };
  }, [params?.id, loadOrder]);

  const handleCancel = async () => {
    if (!order) return;
    setCancelling(true);
    setError(null);
    try {
      const res = await fetch(`/api/orders/${encodeURIComponent(order.id)}/cancel`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ reason: "Cancelled by user from tracker" }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message || "Could not cancel order.");
        return;
      }
      setOrder(json.order);
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16 text-center text-sm text-[#F7F3FF]/60">
        Loading order tracker…
      </main>
    );
  }

  if (!order) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-16">
        <GlassCard className="p-8 text-center">
          <p className="text-sm text-[#FF3D81]">{error || "Order not found."}</p>
          <Link href="/orders" className="btn-primary focus-ring mt-4 inline-block rounded-full px-5 py-2 text-xs">
            Back to orders
          </Link>
        </GlassCard>
      </main>
    );
  }

  const isCancelled = order.status === "CANCELLED";

  return (
    <main className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      <Link
        href="/orders"
        className="focus-ring mb-4 inline-block rounded text-xs text-[#F7F3FF]/65 hover:text-white"
      >
        ← All orders
      </Link>

      <GlassCard className="p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`inline-block rounded-full px-3 py-1 text-xs font-bold ${
                  isCancelled
                    ? "bg-white/10 text-[#F7F3FF]/60"
                    : order.status === "DELIVERED"
                      ? "bg-[#2EE6A6]/15 text-[#2EE6A6]"
                      : "bg-[#FF6B2C]/15 text-[#FF6B2C]"
                }`}
              >
                {order.status.replace(/_/g, " ")}
              </span>
              {!isCancelled && order.status !== "DELIVERED" && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2EE6A6]/30 bg-[#2EE6A6]/10 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#2EE6A6]">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#2EE6A6]" />
                  {liveMode === "sse" ? "Live SSE" : "Live"}
                </span>
              )}
            </div>
            <h1 className="mt-2 font-display text-2xl font-bold text-[#F7F3FF]">
              {order.restaurantName}
            </h1>
            <p className="text-xs text-[#F7F3FF]/60">
              Order {order.id} · Delivering to {order.deliveryAddress}
            </p>
          </div>
          <div className="text-right">
            <p className="font-display text-2xl font-bold text-[#2EE6A6]">
              ₹{order.totalAmount}
            </p>
            {!isCancelled && order.status !== "DELIVERED" && (
              <p className="text-xs text-[#F7F3FF]/65">
                {order.tracking.remainingMinutes} min remaining
              </p>
            )}
          </div>
        </div>

        {error && (
          <div role="alert" className="mt-4 rounded-xl border border-[#FF3D81]/40 bg-[#FF3D81]/12 px-3.5 py-2 text-xs text-[#FF3D81]">
            {error}
          </div>
        )}

        {/* Progress Bar */}
        {!isCancelled && (
          <div className="mt-6">
            <div className="h-2.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full transition-all duration-700"
                style={{
                  width: `${Math.max(6, order.tracking.progressPct)}%`,
                  background: "linear-gradient(90deg, #FF6B2C 0%, #FF3D81 55%, #2EE6A6 100%)",
                }}
              />
            </div>

            <ol className="mt-5 grid gap-2.5 sm:grid-cols-5">
              {order.tracking.steps.map((step) => (
                <li
                  key={step.status}
                  className={`rounded-xl border p-2.5 text-center ${
                    step.reached
                      ? "border-[#2EE6A6]/40 bg-[#2EE6A6]/10"
                      : "border-white/10 bg-white/3 opacity-55"
                  }`}
                >
                  <p className="text-[10px] font-bold tracking-wider text-[#F7F3FF]">
                    {step.status.replace(/_/g, " ")}
                  </p>
                  <p className="mt-0.5 text-[10px] text-[#F7F3FF]/60">
                    {new Date(step.estimatedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </p>
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Live Google Map Delivery Tracker */}
        {!isCancelled && order.restaurantLocation && order.deliveryLocation && (() => {
          const rLat = order.restaurantLocation.lat;
          const rLng = order.restaurantLocation.lng;
          const dLat = order.deliveryLocation.lat;
          const dLng = order.deliveryLocation.lng;
          const t = Math.min(1, Math.max(0, order.tracking.progressPct / 100));
          const riderLat = Number((rLat + (dLat - rLat) * t).toFixed(5));
          const riderLng = Number((rLng + (dLng - rLng) * t).toFixed(5));
          const embedUrl =
            mapView === "route"
              ? `https://maps.google.com/maps?f=d&source=s_d&saddr=${rLat},${rLng}&daddr=${dLat},${dLng}&output=embed`
              : `https://maps.google.com/maps?q=${riderLat},${riderLng}&z=15&output=embed`;
          const externalMapsUrl = `https://www.google.com/maps/dir/?api=1&origin=${rLat},${rLng}&destination=${dLat},${dLng}&travelmode=driving`;

          return (
            <div className="mt-6 rounded-2xl border border-white/12 bg-black/25 p-3.5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-sm font-bold text-[#F7F3FF]">
                    Live Google Maps Tracking
                  </h2>
                  <p className="text-[11px] text-[#F7F3FF]/60">
                    {order.restaurantName} → {order.deliveryAddress}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setMapView("route")}
                    className={`focus-ring rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      mapView === "route"
                        ? "border-[#FF6B2C]/60 bg-[#FF6B2C]/20 text-[#FF6B2C]"
                        : "border-white/15 bg-white/5 text-[#F7F3FF]/70 hover:text-white"
                    }`}
                  >
                    Delivery Route
                  </button>
                  <button
                    type="button"
                    onClick={() => setMapView("rider")}
                    className={`focus-ring rounded-full border px-2.5 py-1 text-[11px] font-semibold transition ${
                      mapView === "rider"
                        ? "border-[#2EE6A6]/60 bg-[#2EE6A6]/20 text-[#2EE6A6]"
                        : "border-white/15 bg-white/5 text-[#F7F3FF]/70 hover:text-white"
                    }`}
                  >
                    Live Rider Pin
                  </button>
                  <a
                    href={externalMapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="focus-ring rounded-full border border-white/15 bg-white/6 px-2.5 py-1 text-[11px] font-semibold text-[#F7F3FF]/85 hover:border-[#2EE6A6]/50 hover:text-white"
                  >
                    Open in Google Maps ↗
                  </a>
                </div>
              </div>

              <div className="overflow-hidden rounded-xl border border-white/10 bg-[#080512]">
                <iframe
                  title={`Google Map tracking for order ${order.id}`}
                  src={embedUrl}
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  className="h-64 w-full border-0 sm:h-72"
                />
              </div>
            </div>
          );
        })()}

        <div className="mt-6 border-t border-white/10 pt-4">
          <h2 className="font-display text-sm font-bold text-[#F7F3FF]">Items</h2>
          <ul className="mt-2 space-y-1.5 text-sm text-[#F7F3FF]/80">
            {order.items.map((item) => (
              <li key={item.dishId} className="flex justify-between">
                <span>
                  {item.quantity}× {item.name}
                </span>
                <span>₹{item.lineTotal}</span>
              </li>
            ))}
          </ul>
        </div>

        {order.tracking.canCancel && (
          <button
            type="button"
            disabled={cancelling}
            onClick={() => void handleCancel()}
            className="focus-ring mt-6 rounded-xl border border-[#FF3D81]/50 px-4 py-2 text-xs font-semibold text-[#FF3D81] transition hover:bg-[#FF3D81]/15 disabled:opacity-50"
          >
            {cancelling ? "Cancelling…" : "Cancel order"}
          </button>
        )}
      </GlassCard>
    </main>
  );
}
