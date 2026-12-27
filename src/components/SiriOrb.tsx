"use client";

import { motion } from "framer-motion";

export interface HudToolStep {
  tool: string;
  ok: boolean;
  summary: string;
}

export function SiriOrbGraphic({
  active,
  size = "lg",
}: {
  active: boolean;
  size?: "sm" | "md" | "lg";
}) {
  const dim =
    size === "sm" ? "h-8 w-8" : size === "md" ? "h-14 w-14" : "h-20 w-20";

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center rounded-full ${dim}`}
      aria-hidden="true"
    >
      {/* Outer ambient Siri aura */}
      <motion.div
        animate={
          active
            ? { scale: [1, 1.16, 1], opacity: [0.55, 0.9, 0.55] }
            : { scale: 1, opacity: 0.28 }
        }
        transition={{ duration: 2.2, repeat: Infinity, ease: "easeInOut" }}
        className="absolute inset-[-18%] rounded-full blur-xl"
        style={{
          background:
            "radial-gradient(circle, rgba(34,211,238,0.5) 0%, rgba(168,85,247,0.45) 48%, rgba(251,113,133,0.4) 100%)",
        }}
      />

      {/* Deep translucent Siri sphere shell */}
      <div
        className="relative h-full w-full overflow-hidden rounded-full border border-white/25 shadow-[0_0_36px_rgba(34,211,238,0.32),0_0_24px_rgba(255,61,129,0.28)]"
        style={{
          background:
            "radial-gradient(circle at 30% 25%, #0B253B 0%, #0A1026 52%, #2B0924 100%)",
        }}
      >
        {/* Cyan / Aqua overlapping petal */}
        <motion.div
          animate={
            active
              ? { rotate: [0, 360], scale: [1, 1.14, 0.94, 1] }
              : { rotate: 18, scale: 1 }
          }
          transition={{ duration: 5.2, repeat: Infinity, ease: "linear" }}
          className="absolute inset-[10%] rounded-[42%_58%_60%_40%/55%_40%_60%_45%] opacity-90 mix-blend-screen blur-[3px]"
          style={{
            background:
              "radial-gradient(ellipse at 35% 40%, rgba(34,211,238,0.95) 0%, rgba(56,189,248,0.65) 48%, transparent 78%)",
          }}
        />

        {/* Pink / Rose lower petal */}
        <motion.div
          animate={
            active
              ? { rotate: [0, -360], scale: [1.04, 0.92, 1.12, 1.04] }
              : { rotate: -24, scale: 1 }
          }
          transition={{ duration: 4.3, repeat: Infinity, ease: "linear" }}
          className="absolute inset-[8%] rounded-[58%_42%_45%_55%/40%_60%_40%_60%] opacity-90 mix-blend-screen blur-[3px]"
          style={{
            background:
              "radial-gradient(ellipse at 45% 68%, rgba(251,113,133,0.95) 0%, rgba(255,61,129,0.7) 50%, transparent 78%)",
          }}
        />

        {/* Electric Blue / Violet right petal */}
        <motion.div
          animate={
            active
              ? { rotate: [120, 480], scale: [0.96, 1.12, 1] }
              : { rotate: 120, scale: 1 }
          }
          transition={{ duration: 6.0, repeat: Infinity, ease: "linear" }}
          className="absolute inset-[12%] rounded-[46%_54%_38%_62%/60%_44%_56%_40%] opacity-85 mix-blend-screen blur-[3.5px]"
          style={{
            background:
              "radial-gradient(ellipse at 70% 45%, rgba(96,165,250,0.95) 0%, rgba(168,85,247,0.7) 52%, transparent 80%)",
          }}
        />

        {/* Luminous white Siri core */}
        <motion.div
          animate={
            active
              ? { scale: [0.88, 1.18, 0.88], opacity: [0.9, 1, 0.9] }
              : { scale: 0.9, opacity: 0.72 }
          }
          transition={{ duration: 1.6, repeat: Infinity, ease: "easeInOut" }}
          className="absolute inset-[27%] rounded-full blur-[4px]"
          style={{
            background:
              "radial-gradient(circle, #FFFFFF 0%, rgba(255,255,255,0.75) 42%, transparent 78%)",
          }}
        />

        {/* Subtle glass rim highlight */}
        <div
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            boxShadow: "inset 0 1px 6px rgba(255,255,255,0.28)",
          }}
        />
      </div>
    </div>
  );
}

export function VoiceWaveform({ active }: { active: boolean }) {
  const heights = [0.45, 0.9, 0.65, 1, 0.55];
  return (
    <div className="flex h-4 items-center gap-0.5" aria-hidden="true">
      {heights.map((h, i) => (
        <motion.span
          key={i}
          animate={
            active
              ? {
                  scaleY: [0.35, h, 0.4, 0.95, 0.35],
                  opacity: [0.65, 1, 0.75, 1, 0.65],
                }
              : { scaleY: 0.3, opacity: 0.35 }
          }
          transition={
            active
              ? {
                  duration: 0.9 + i * 0.12,
                  repeat: Infinity,
                  ease: "easeInOut",
                  delay: i * 0.08,
                }
              : { duration: 0.2 }
          }
          className="h-3.5 w-0.5 origin-center rounded-full bg-gradient-to-t from-[#22D3EE] via-[#A855F7] to-[#FF3D81]"
        />
      ))}
    </div>
  );
}
