"use client";

import { AnimatePresence, motion } from "framer-motion";
import { VegMark } from "./DishCard";

export interface CartData {
  cartId: string;
  restaurantId: string | null;
  restaurant: {
    id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    rating: number;
    distanceKm: number;
    travelMinutes: number;
  } | null;
  items: Array<{
    dishId: string;
    name: string;
    veg_type: "veg" | "egg" | "nonveg";
    quantity: number;
    unitPrice: number;
    lineTotal: number;
    allergens: string[];
  }>;
  itemCount: number;
  subtotal: number;
  etaMinutes: number | null;
}

interface CartPanelProps {
  cart: CartData | null;
  loading?: boolean;
  busy?: boolean;
  onUpdateQty: (dishId: string, quantity: number) => void;
  onClear: () => void;
  onPreview: () => void;
}

export function CartPanelContent({
  cart,
  loading,
  busy,
  onUpdateQty,
  onClear,
  onPreview,
}: CartPanelProps) {
  if (loading) {
    return (
      <div className="space-y-3 py-6 text-center text-sm text-[#F7F3FF]/60">
        <div className="mx-auto h-5 w-5 animate-spin rounded-full border-2 border-[#FF6B2C] border-t-transparent" />
        Loading cart…
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="py-10 text-center">
        <p className="font-display text-base font-semibold text-[#F7F3FF]/85">
          Your cart is empty
        </p>
        <p className="mt-1 text-xs text-[#F7F3FF]/55">
          Ask Twiggy Genie for dishes or click Add on any dish card.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate font-display text-sm font-bold text-[#F7F3FF]">
            {cart.restaurant?.name ?? cart.restaurantId}
          </p>
          <p className="text-xs text-[#F7F3FF]/60">
            {cart.restaurant?.city} · ETA {cart.etaMinutes ?? "—"} min
          </p>
        </div>
        <button
          type="button"
          onClick={onClear}
          disabled={busy}
          className="focus-ring rounded-lg px-2 py-1 text-xs text-[#FF3D81] hover:bg-[#FF3D81]/10 disabled:opacity-50"
        >
          Clear
        </button>
      </div>

      <ul className="space-y-2.5">
        {cart.items.map((item) => (
          <li
            key={item.dishId}
            className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-white/4 p-2.5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <VegMark vegType={item.veg_type} />
                <span className="truncate text-sm font-medium text-[#F7F3FF]">
                  {item.name}
                </span>
              </div>
              <span className="text-xs text-[#F7F3FF]/60">
                ₹{item.unitPrice} × {item.quantity} = ₹{item.lineTotal}
              </span>
            </div>

            <div className="flex items-center gap-1 rounded-full border border-white/15 bg-black/25 px-1 py-0.5">
              <button
                type="button"
                aria-label={`Decrease quantity of ${item.name}`}
                disabled={busy}
                onClick={() => onUpdateQty(item.dishId, item.quantity - 1)}
                className="focus-ring h-6 w-6 rounded-full text-sm font-bold text-[#F7F3FF] hover:bg-white/10 disabled:opacity-40"
              >
                −
              </button>
              <span className="min-w-[1.25rem] text-center text-xs font-semibold">
                {item.quantity}
              </span>
              <button
                type="button"
                aria-label={`Increase quantity of ${item.name}`}
                disabled={busy}
                onClick={() => onUpdateQty(item.dishId, item.quantity + 1)}
                className="focus-ring h-6 w-6 rounded-full text-sm font-bold text-[#F7F3FF] hover:bg-white/10 disabled:opacity-40"
              >
                +
              </button>
            </div>
          </li>
        ))}
      </ul>

      <div className="border-t border-white/10 pt-3">
        <div className="flex items-center justify-between text-sm">
          <span className="text-[#F7F3FF]/70">Total</span>
          <span className="font-display text-lg font-bold text-[#F7F3FF]">
            ₹{cart.subtotal}
          </span>
        </div>
        {cart.subtotal > 2000 && (
          <p className="mt-1.5 rounded-lg bg-[#FF6B2C]/15 px-2.5 py-1.5 text-xs text-[#FF6B2C]">
            Orders above ₹2,000 need a second confirmation before placing.
          </p>
        )}
        <button
          type="button"
          disabled={busy}
          onClick={onPreview}
          className="btn-primary focus-ring mt-3 w-full rounded-xl py-2.5 text-sm"
        >
          {busy ? "Preparing preview…" : "Preview & checkout"}
        </button>
      </div>
    </div>
  );
}

interface MobileCartSheetProps extends CartPanelProps {
  open: boolean;
  onClose: () => void;
}

export function MobileCartSheet({
  open,
  onClose,
  ...props
}: MobileCartSheetProps) {
  return (
    <AnimatePresence>
      {open && (
        <>
          <motion.div
            key="backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm lg:hidden"
          />
          <motion.div
            key="sheet"
            role="dialog"
            aria-label="Your cart"
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 320 }}
            drag="y"
            dragConstraints={{ top: 0 }}
            dragElastic={{ top: 0, bottom: 0.45 }}
            onDragEnd={(_, info) => {
              if (info.offset.y > 85 || info.velocity.y > 380) {
                onClose();
              }
            }}
            className="fixed inset-x-0 bottom-0 z-50 flex max-h-[82vh] flex-col rounded-t-3xl border-t border-white/15 bg-[#120C21]/95 backdrop-blur-2xl lg:hidden"
          >
            {/* Drag handle + sticky header */}
            <div className="shrink-0 cursor-grab px-5 pt-3 pb-2 active:cursor-grabbing">
              <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-white/30" />
              <div className="flex items-center justify-between">
                <h3 className="font-display text-lg font-bold text-[#F7F3FF]">
                  Your Cart
                </h3>
                <button
                  type="button"
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onClose();
                  }}
                  aria-label="Close cart"
                  className="focus-ring min-h-[36px] rounded-full border border-white/20 bg-white/10 px-4 py-1.5 text-xs font-semibold text-[#F7F3FF] hover:bg-white/20 active:scale-95"
                >
                  ✕ Close
                </button>
              </div>
            </div>

            {/* Scrollable cart items */}
            <div
              onPointerDown={(e) => e.stopPropagation()}
              className="flex-1 overflow-y-auto px-5 pb-6 pt-1"
            >
              <CartPanelContent {...props} />
            </div>
          </motion.div>
        </>
      )}
    </AnimatePresence>
  );
}
