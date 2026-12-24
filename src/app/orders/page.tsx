"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { GlassCard } from "@/components/GlassCard";

interface OrderSummary {
  id: string;
  restaurantName: string;
  totalAmount: number;
  status: string;
  etaMinutes: number;
  placedAt: string;
  items: Array<{ name: string; quantity: number }>;
}

const STATUS_STYLE: Record<string, string> = {
  PLACED: "bg-[#FF6B2C]/15 text-[#FF6B2C]",
  ACCEPTED: "bg-[#FF6B2C]/20 text-[#FF6B2C]",
  PREPARING: "bg-[#FF3D81]/15 text-[#FF3D81]",
  OUT_FOR_DELIVERY: "bg-[#FF6B2C]/25 text-[#F7F3FF]",
  DELIVERED: "bg-[#2EE6A6]/15 text-[#2EE6A6]",
  CANCELLED: "bg-white/10 text-[#F7F3FF]/55",
};

export default function OrdersPage() {
  const router = useRouter();
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/orders", { credentials: "include" })
      .then(async (res) => {
        if (res.status === 401) {
          router.push("/login");
          return;
        }
        const json = await res.json();
        setOrders(json.orders || []);
      })
      .catch(() => setError("Could not load orders."))
      .finally(() => setLoading(false));
  }, [router]);

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F7F3FF]">
            Your Orders
          </h1>
          <p className="text-sm text-[#F7F3FF]/60">
            Status updates automatically from server timestamps.
          </p>
        </div>
        <Link href="/chat" className="btn-primary focus-ring rounded-full px-4 py-2 text-xs">
          New order
        </Link>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-[#FF3D81]/40 bg-[#FF3D81]/12 p-4 text-sm text-[#FF3D81]">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-sm text-[#F7F3FF]/60">
          Loading orders…
        </div>
      ) : orders.length === 0 ? (
        <GlassCard className="p-10 text-center">
          <p className="font-display text-lg font-bold text-[#F7F3FF]">
            No orders yet
          </p>
          <p className="mt-1 text-sm text-[#F7F3FF]/60">
            Start a conversation with Twiggy Genie to place your first safe order.
          </p>
          <Link
            href="/chat"
            className="btn-mint focus-ring mt-5 inline-block rounded-full px-6 py-2.5 text-sm"
          >
            Open Genie chat
          </Link>
        </GlassCard>
      ) : (
        <div className="space-y-3">
          {orders.map((order) => (
            <Link key={order.id} href={`/orders/${order.id}`} className="block focus-ring rounded-2xl">
              <GlassCard className="p-5">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h2 className="font-display text-base font-bold text-[#F7F3FF]">
                      {order.restaurantName}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#F7F3FF]/60">
                      {order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
                    </p>
                  </div>
                  <div className="text-right">
                    <span
                      className={`inline-block rounded-full px-3 py-0.5 text-[11px] font-bold ${
                        STATUS_STYLE[order.status] || "bg-white/10 text-white"
                      }`}
                    >
                      {order.status.replace(/_/g, " ")}
                    </span>
                    <p className="mt-1 font-display text-base font-bold text-[#F7F3FF]">
                      ₹{order.totalAmount}
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-[11px] text-[#F7F3FF]/50">
                  ID: {order.id} · ETA {order.etaMinutes} min · Placed{" "}
                  {new Date(order.placedAt).toLocaleString()}
                </p>
              </GlassCard>
            </Link>
          ))}
        </div>
      )}
    </main>
  );
}
