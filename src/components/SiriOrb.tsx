"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  VOICE_STATE_LABELS,
  isAssistantOverlayActive,
  type AssistantState,
} from "@/lib/voiceState";

export interface HudToolStep {
  tool: string;
  ok: boolean;
  summary: string;
}

interface SiriOrbOverlayProps {
  state: AssistantState;
  transcript?: string;
  lastReply?: string;
  currentAction?: string | null;
  toolSteps?: HudToolStep[];
  muted?: boolean;
  micEnabled?: boolean;
  errorMessage?: string | null;
  onToggleMute?: () => void;
  onToggleMic?: () => void;
  onStopSpeaking?: () => void;
  onDismiss?: () => void;
  onTextSubmit?: (text: string) => void;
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
  lastReply,
  currentAction,
  toolSteps = [],
  muted = false,
  micEnabled = true,
  errorMessage,
  onToggleMute,
  onToggleMic,
  onStopSpeaking,
  onDismiss,
  onTextSubmit,
}: SiriOrbOverlayProps) {
  const [fallbackText, setFallbackText] = useState("");
  const showOverlay = isAssistantOverlayActive(state);
  const isAnimated =
    state === "WAKE_WORD_DETECTED" ||
    state === "LISTENING" ||
    state === "PROCESSING" ||
    state === "EXECUTING_TOOL" ||
    state === "SPEAKING";

  const handleFallbackSend = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = fallbackText.trim();
    if (!trimmed || !onTextSubmit) return;
    setFallbackText("");
    onTextSubmit(trimmed);
  };

  return (
    <AnimatePresence>
      {showOverlay && (
        <motion.div
          key="siri-orb-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onDismiss}
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#06030D]/82 px-4 backdrop-blur-xl"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.92, y: 18 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.92, y: 18 }}
            transition={{ duration: 0.22 }}
            onClick={(e) => e.stopPropagation()}
            className="flex w-full max-w-md flex-col items-center gap-4 rounded-3xl border border-white/15 bg-[#0D0819]/92 px-6 py-7 text-center shadow-[0_0_90px_rgba(255,61,129,0.28)] backdrop-blur-2xl"
          >
            {/* State pill */}
            <span className="inline-flex items-center gap-2 rounded-full border border-white/12 bg-white/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#F7F3FF]/80">
              <span
                className={`h-2 w-2 rounded-full ${
                  state === "ERROR"
                    ? "bg-[#FF3D81]"
                    : state === "AWAITING_CONFIRMATION"
                      ? "bg-[#FF6B2C]"
                      : "animate-pulse bg-[#2EE6A6]"
                }`}
              />
              {state.replace(/_/g, " ")}
            </span>

            <SiriOrbGraphic active={isAnimated} size="lg" />

            <div className="w-full space-y-2">
              <p className="font-display text-base font-bold text-[#F7F3FF]">
                {VOICE_STATE_LABELS[state]}
              </p>

              {transcript && (
                <p className="mx-auto max-w-sm rounded-xl border border-[#2EE6A6]/25 bg-[#2EE6A6]/10 px-3 py-2 text-sm font-medium text-[#2EE6A6]">
                  “{transcript}”
                </p>
              )}

              {errorMessage && state === "ERROR" && (
                <p className="mx-auto max-w-sm rounded-xl border border-[#FF3D81]/35 bg-[#FF3D81]/12 px-3 py-2 text-xs text-[#FF3D81]">
                  {errorMessage}
                </p>
              )}

              {currentAction && (
                <p className="mx-auto max-w-sm rounded-xl border border-[#FF6B2C]/30 bg-[#FF6B2C]/12 px-3 py-1.5 text-xs font-medium text-[#FF6B2C]">
                  Action: {currentAction}
                </p>
              )}

              {toolSteps.length > 0 && (
                <div className="flex flex-wrap justify-center gap-1.5 pt-1">
                  {toolSteps.slice(-4).map((t, i) => (
                    <span
                      key={`${t.tool}-${i}`}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] ${
                        t.ok
                          ? "border-[#2EE6A6]/30 bg-[#2EE6A6]/10 text-[#2EE6A6]"
                          : "border-[#FF3D81]/35 bg-[#FF3D81]/10 text-[#FF3D81]"
                      }`}
                    >
                      {t.tool}: {t.summary}
                    </span>
                  ))}
                </div>
              )}

              {lastReply && (state === "SPEAKING" || state === "AWAITING_CONFIRMATION") && (
                <p className="mx-auto max-h-28 overflow-y-auto rounded-2xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-left text-xs leading-relaxed text-[#F7F3FF]/85">
                  {lastReply}
                </p>
              )}
            </div>

            {onTextSubmit && (
              <form onSubmit={handleFallbackSend} className="flex w-full gap-2 pt-1">
                <input
                  type="text"
                  value={fallbackText}
                  onChange={(e) => setFallbackText(e.target.value)}
                  placeholder="Or type a command…"
                  className="focus-ring min-w-0 flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-[#F7F3FF] placeholder:text-[#F7F3FF]/40"
                />
                <button
                  type="submit"
                  disabled={!fallbackText.trim()}
                  className="btn-primary rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-45"
                >
                  Send
                </button>
              </form>
            )}

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {state === "SPEAKING" && onStopSpeaking && (
                <button
                  type="button"
                  onClick={onStopSpeaking}
                  className="focus-ring rounded-full border border-[#FF6B2C]/40 bg-[#FF6B2C]/15 px-3.5 py-1.5 text-xs font-semibold text-[#FF6B2C] hover:bg-[#FF6B2C]/25"
                >
                  Stop speaking
                </button>
              )}
              {onToggleMute && (
                <button
                  type="button"
                  onClick={onToggleMute}
                  className="focus-ring rounded-full border border-white/15 bg-white/6 px-3.5 py-1.5 text-xs font-semibold text-[#F7F3FF]/80 hover:bg-white/12"
                >
                  {muted ? "Unmute voice" : "Mute voice"}
                </button>
              )}
              {onToggleMic && (
                <button
                  type="button"
                  onClick={onToggleMic}
                  className="focus-ring rounded-full border border-white/15 bg-white/6 px-3.5 py-1.5 text-xs font-semibold text-[#F7F3FF]/80 hover:bg-white/12"
                >
                  {micEnabled ? "Mic Off" : "Mic On"}
                </button>
              )}
              {onDismiss && (
                <button
                  type="button"
                  onClick={onDismiss}
                  className="focus-ring rounded-full border border-white/15 bg-white/6 px-3.5 py-1.5 text-xs font-semibold text-[#F7F3FF]/80 hover:bg-white/12"
                >
                  Standby
                </button>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
