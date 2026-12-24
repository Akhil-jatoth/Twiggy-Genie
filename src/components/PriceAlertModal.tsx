"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import type { DishCardData } from "./DishCard";

interface PriceAlertModalProps {
  dish: DishCardData | null;
  onClose: () => void;
  onSave: (dish: DishCardData, targetPrice: number) => Promise<void>;
}

export function PriceAlertModal({
  dish,
  onClose,
  onSave,
}: PriceAlertModalProps) {
  const [targetPrice, setTargetPrice] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (dish) {
      setTargetPrice(String(Math.max(50, Math.round(dish.price * 0.75))));
    }
  }, [dish]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dish) return;
    const num = Number(targetPrice);
    if (!Number.isFinite(num) || num <= 0) return;
    setSaving(true);
    try {
      await onSave(dish, Math.round(num));
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <AnimatePresence>
      {dish && (
        <motion.div
          key="alert-backdrop"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
        >
          <motion.div
            key="alert-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="Set price drop alert"
            initial={{ opacity: 0, scale: 0.94, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.94, y: 10 }}
            onClick={(e) => e.stopPropagation()}
            className="glass-panel w-full max-w-md rounded-3xl border border-[#FF3D81]/35 bg-[#120C21]/95 p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-block rounded-full bg-[#FF3D81]/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#FF3D81]">
                  ♡ Favorite &amp; Price Alert
                </span>
                <h2 className="mt-2 font-display text-lg font-bold text-[#F7F3FF]">
                  {dish.name}
                </h2>
                <p className="text-xs text-[#F7F3FF]/60">
                  {dish.restaurantName} · Current price:{" "}
                  <span className="font-semibold text-[#F7F3FF]">₹{dish.price}</span>
                </p>
              </div>
              <button
                type="button"
                aria-label="Close popup"
                onClick={onClose}
                className="focus-ring rounded-lg px-2 py-1 text-xs text-[#F7F3FF]/60 hover:bg-white/10 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label
                  htmlFor="alert-target-input"
                  className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-[#F7F3FF]/70"
                >
                  Email me when price drops to or below (₹)
                </label>
                <div className="flex items-center gap-2">
                  <span className="font-display text-lg font-bold text-[#2EE6A6]">₹</span>
                  <input
                    id="alert-target-input"
                    type="number"
                    min={1}
                    max={100000}
                    required
                    autoFocus
                    value={targetPrice}
                    onChange={(e) => setTargetPrice(e.target.value)}
                    className="focus-ring w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 font-display text-lg font-bold text-[#F7F3FF]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {[0.85, 0.75, 0.6].map((factor) => {
                  const preset = Math.max(50, Math.round(dish.price * factor));
                  const pct = Math.round((1 - factor) * 100);
                  return (
                    <button
                      key={factor}
                      type="button"
                      onClick={() => setTargetPrice(String(preset))}
                      className="focus-ring rounded-full border border-white/15 bg-white/6 px-3 py-1 text-xs font-medium text-[#F7F3FF]/85 hover:border-[#2EE6A6]/60 hover:text-[#2EE6A6]"
                    >
                      -{pct}% (₹{preset})
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="focus-ring flex-1 rounded-xl border border-white/15 bg-white/5 py-2.5 text-xs font-semibold text-[#F7F3FF]/80 hover:bg-white/10"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="btn-primary focus-ring flex-1 rounded-xl py-2.5 text-xs"
                >
                  {saving ? "Saving…" : "Save Price Alert"}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
