"use client";

import { useState } from "react";
import { GlassCard } from "./GlassCard";

export interface DishCardData {
  id: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  veg_type: "veg" | "egg" | "nonveg";
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  etaMinutes: number;
  rating: number;
}

interface DishCardProps {
  dish: DishCardData;
  onAdd?: (dish: DishCardData, quantity: number) => void;
  onOpenAlert?: (dish: DishCardData) => void;
  adding?: boolean;
}

export function VegMark({ vegType }: { vegType: "veg" | "egg" | "nonveg" }) {
  const color =
    vegType === "veg"
      ? "#2EE6A6"
      : vegType === "egg"
        ? "#F5B841"
        : "#FF3D81";
  const label =
    vegType === "veg" ? "Vegetarian" : vegType === "egg" ? "Contains egg" : "Non-vegetarian";

  return (
    <span
      title={label}
      aria-label={label}
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border"
      style={{ borderColor: color }}
    >
      <span
        className="h-2 w-2 rounded-full"
        style={{ backgroundColor: color }}
      />
    </span>
  );
}

export function DishCard({ dish, onAdd, onOpenAlert, adding }: DishCardProps) {
  const [qty, setQty] = useState(1);

  return (
    <GlassCard className="p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <VegMark vegType={dish.veg_type} />
            <h4 className="truncate font-display text-sm font-semibold text-[#F7F3FF]">
              {dish.name}
            </h4>
          </div>
          <p className="mt-0.5 truncate text-xs text-[#F7F3FF]/60">
            {dish.restaurantName} · ★ {dish.rating.toFixed(1)}
          </p>
        </div>
        <span className="shrink-0 font-display text-sm font-bold text-[#F7F3FF]">
          ₹{dish.price}
        </span>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-1.5 text-[11px]">
        <span className="rounded-full bg-white/8 px-2 py-0.5 text-[#F7F3FF]/80">
          {dish.etaMinutes} min
        </span>
        {dish.jain_friendly && (
          <span className="rounded-full bg-[#2EE6A6]/15 px-2 py-0.5 font-medium text-[#2EE6A6]">
            Jain
          </span>
        )}
        {dish.spice_level > 0 && (
          <span
            className="rounded-full bg-[#FF6B2C]/15 px-2 py-0.5 text-[#FF6B2C]"
            title={`Spice level ${dish.spice_level}/5`}
          >
            Spice {dish.spice_level}/5
          </span>
        )}
        {dish.allergens.map((a) => (
          <span
            key={a}
            className="rounded-full bg-[#FF3D81]/15 px-2 py-0.5 text-[#FF3D81]"
          >
            {a.replace("_", " ")}
          </span>
        ))}
      </div>

      {onAdd && (
        <div className="mt-3 flex items-center gap-2">
          <div className="flex items-center rounded-xl border border-white/15 bg-black/25 px-1 py-0.5">
            <button
              type="button"
              aria-label={`Decrease quantity for ${dish.name}`}
              onClick={() => setQty((q) => Math.max(1, q - 1))}
              className="focus-ring h-6 w-6 rounded-lg text-xs font-bold text-[#F7F3FF]/80 hover:bg-white/10"
            >
              −
            </button>
            <span className="min-w-[1.25rem] text-center text-xs font-semibold text-[#F7F3FF]">
              {qty}
            </span>
            <button
              type="button"
              aria-label={`Increase quantity for ${dish.name}`}
              onClick={() => setQty((q) => Math.min(20, q + 1))}
              className="focus-ring h-6 w-6 rounded-lg text-xs font-bold text-[#F7F3FF]/80 hover:bg-white/10"
            >
              +
            </button>
          </div>
          <button
            type="button"
            disabled={adding}
            onClick={() => onAdd(dish, qty)}
            className="focus-ring flex-1 rounded-xl border border-white/15 bg-white/6 py-1.5 text-xs font-semibold text-[#F7F3FF] transition hover:border-[#2EE6A6]/60 hover:bg-[#2EE6A6]/15 hover:text-[#2EE6A6] disabled:opacity-50"
          >
            {adding ? "Adding…" : `Add ${qty > 1 ? `${qty} ` : ""}to cart`}
          </button>
          {onOpenAlert && (
            <button
              type="button"
              onClick={() => onOpenAlert(dish)}
              title="Favorite & set price-drop email alert"
              className="focus-ring rounded-xl border border-white/15 bg-white/6 px-2.5 py-1.5 text-xs font-semibold text-[#FF3D81] transition hover:border-[#FF3D81]/60 hover:bg-[#FF3D81]/15"
            >
              ♡ Alert
            </button>
          )}
        </div>
      )}
    </GlassCard>
  );
}
