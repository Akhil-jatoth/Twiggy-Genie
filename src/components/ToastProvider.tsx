"use client";

import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  createContext,
  useCallback,
  useContext,
  useState,
  type ReactNode,
} from "react";

export interface ToastItem {
  id: string;
  tone: "ok" | "error";
  title: string;
  description?: string;
  href?: string;
  hrefLabel?: string;
}

interface ToastContextValue {
  pushToast: (toast: Omit<ToastItem, "id">) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const pushToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const id = `tst_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-2), { ...toast, id }]);
      window.setTimeout(() => {
        dismiss(id);
      }, 4500);
    },
    [dismiss]
  );

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 px-4"
      >
        <AnimatePresence>
          {toasts.map((t) => {
            const isOk = t.tone === "ok";
            return (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, scale: 0.92, y: 12 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.92, y: -12 }}
                transition={{ duration: 0.2 }}
                className={`pointer-events-auto w-full max-w-md rounded-2xl border p-4 shadow-2xl backdrop-blur-2xl ${
                  isOk
                    ? "border-[#2EE6A6]/50 bg-[#0F1A1B]/95 text-[#F7F3FF]"
                    : "border-[#FF3D81]/55 bg-[#1B0D18]/95 text-[#F7F3FF]"
                }`}
              >
                <div className="flex items-start gap-3">
                  <span
                    className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      isOk
                        ? "bg-[#2EE6A6]/20 text-[#2EE6A6]"
                        : "bg-[#FF3D81]/20 text-[#FF3D81]"
                    }`}
                  >
                    {isOk ? "✓" : "!"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="font-display text-base font-bold text-[#F7F3FF]">
                      {t.title}
                    </p>
                    {t.description && (
                      <p className="mt-1 text-xs leading-relaxed text-[#F7F3FF]/80">
                        {t.description}
                      </p>
                    )}
                    {t.href && (
                      <Link
                        href={t.href}
                        onClick={() => dismiss(t.id)}
                        className="mt-2 inline-block text-xs font-semibold text-[#2EE6A6] hover:underline"
                      >
                        {t.hrefLabel || "Open →"}
                      </Link>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label="Dismiss notification"
                    onClick={() => dismiss(t.id)}
                    className="focus-ring rounded-lg px-2 py-1 text-xs text-[#F7F3FF]/60 hover:bg-white/10 hover:text-white"
                  >
                    ✕
                  </button>
                </div>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    return { pushToast: () => {} };
  }
  return ctx;
}
