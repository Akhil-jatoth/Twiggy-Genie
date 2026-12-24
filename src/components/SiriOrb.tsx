"use client";

import { AnimatePresence, motion } from "framer-motion";
import type { VoiceGenieState } from "@/hooks/useWakeWordGenie";

interface SiriOrbOverlayProps {
  state: VoiceGenieState;
  transcript?: string;
  onStop?: () => void;
}

export function SiriOrbGraphic({
  active,
  size = "lg",
}: {
  active: boolean;
  size?: "sm" | "lg";
}) {
  const dim = size === "sm" ? "h-7 w-7" : "h-28 w-28";

  return (
    <div
      className={`relative flex items-center justify-center rounded-full ${dim}`}
      aria-hidden="true"
    >
      {/* Outer ambient halo */}
      <motion.div
        animate={
          active
            ? { scale: [1, 1.18, 1], opacity: [0.55, 0.9, 0.55] }
            : { scale: 1, opacity: 0.3 }
        }
        transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
        className="absolute inset-[-18%] rounded-full blur-xl"
        style={{
          background:
            "radial-gradient(circle, rgba(46,230,166,0.55) 0%, rgba(255,61,129,0.45) 50%, rgba(255,107,44,0.35) 100%)",
        }}
      />

      {/* Deep sphere shell */}
      <div className="relative h-full w-full overflow-hidden rounded-full border border-white/25 bg-[#080512] shadow-[0_0_40px_rgba(255,61,129,0.35)]">
        {/* Swirling Ribbon 1 (Mint / Cyan) */}
        <motion.div
          animate={
            active
              ? { rotate: 360, scale: [1, 1.15, 0.95, 1] }
              : { rotate: 0, scale: 1 }
          }
          transition={{ duration: 4.5, repeat: Infinity, ease: "linear" }}
          className="absolute inset-[-25%] rounded-[42%] opacity-85 mix-blend-screen blur-[6px]"
          style={{
            background:
              "conic-gradient(from 0deg, transparent 0%, #2EE6A6 30%, #38BDF8 55%, transparent 80%)",
          }}
        />

        {/* Swirling Ribbon 2 (Pink / Magenta) */}
        <motion.div
          animate={
            active
              ? { rotate: -360, scale: [1.05, 0.92, 1.12, 1.05] }
              : { rotate: 0, scale: 1 }
          }
          transition={{ duration: 3.6, repeat: Infinity, ease: "linear" }}
          className="absolute inset-[-22%] rounded-[45%] opacity-85 mix-blend-screen blur-[6px]"
          style={{
            background:
              "conic-gradient(from 120deg, transparent 0%, #FF3D81 35%, #A855F7 65%, transparent 90%)",
          }}
        />

        {/* Swirling Ribbon 3 (Saffron / Warm Glow) */}
        <motion.div
          animate={
            active
              ? { rotate: 360, scale: [0.95, 1.1, 1] }
              : { rotate: 0, scale: 1 }
          }
          transition={{ duration: 5.4, repeat: Infinity, ease: "linear" }}
          className="absolute inset-[-20%] rounded-[38%] opacity-80 mix-blend-screen blur-[7px]"
          style={{
            background:
              "conic-gradient(from 240deg, transparent 0%, #FF6B2C 40%, #F472B6 70%, transparent 95%)",
          }}
        />

        {/* Bright Siri Core */}
        <motion.div
          animate={
            active
              ? { scale: [0.9, 1.18, 0.9], opacity: [0.85, 1, 0.85] }
              : { scale: 0.9, opacity: 0.65 }
          }
          transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
          className="absolute inset-[28%] rounded-full blur-[5px]"
          style={{
            background:
              "radial-gradient(circle, #FFFFFF 0%, rgba(255,255,255,0.6) 45%, transparent 80%)",
          }}
        />
      </div>
    </div>
  );
}

export function SiriOrbOverlay({
  state,
  transcript,
  onStop,
}: SiriOrbOverlayProps) {
  const showOverlay = state === "speaking" || state === "listening_command";

  return (
    <AnimatePresence>
      {showOverlay && (
        <motion.div
          key="siri-orb-overlay"
          initial={{ opacity: 0, scale: 0.9, y: 16 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.9, y: 16 }}
          transition={{ duration: 0.22 }}
          className="pointer-events-none fixed inset-x-0 bottom-24 z-50 flex justify-center px-4"
        >
          <div className="pointer-events-auto flex flex-col items-center gap-3 rounded-3xl border border-white/15 bg-[#0D0819]/90 px-8 py-6 text-center shadow-2xl backdrop-blur-2xl">
            <SiriOrbGraphic active={true} size="lg" />
            <div>
              <p className="font-display text-sm font-bold text-[#F7F3FF]">
                {state === "speaking"
                  ? "Twiggy Genie is speaking…"
                  : "Listening to your order…"}
              </p>
              {transcript ? (
                <p className="mt-1 max-w-xs text-xs text-[#2EE6A6]">
                  “{transcript}”
                </p>
              ) : (
                <p className="mt-1 text-xs text-[#F7F3FF]/60">
                  {state === "listening_command"
                    ? "Speak now — e.g. 'Order biryani under 300'"
                    : "Listening automatically after greeting"}
                </p>
              )}
            </div>
            {onStop && (
              <button
                type="button"
                onClick={onStop}
                className="focus-ring rounded-full border border-white/15 bg-white/6 px-3.5 py-1 text-[11px] font-semibold text-[#F7F3FF]/75 hover:bg-white/12 hover:text-white"
              >
                Pause voice
              </button>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
