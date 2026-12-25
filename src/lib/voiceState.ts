export type AssistantState =
  | "INITIALIZING"
  | "WELCOME"
  | "STANDBY"
  | "WAKE_WORD_DETECTED"
  | "LISTENING"
  | "PROCESSING"
  | "EXECUTING_TOOL"
  | "SPEAKING"
  | "AWAITING_CONFIRMATION"
  | "ERROR";

export type VoiceLocale = "en-IN" | "hi-IN" | "te-IN";

export const VOICE_STATE_LABELS: Record<AssistantState, string> = {
  INITIALIZING: "Initializing voice engine…",
  WELCOME: "Welcoming you…",
  STANDBY: "Standby · Say “Hey Twiggy Genie”",
  WAKE_WORD_DETECTED: "Wake word detected",
  LISTENING: "Listening to your command…",
  PROCESSING: "Understanding your request…",
  EXECUTING_TOOL: "Running Twiggy Genie tools…",
  SPEAKING: "Twiggy Genie is speaking…",
  AWAITING_CONFIRMATION: "Waiting for your confirmation…",
  ERROR: "Voice attention needed",
};

export function isAssistantOverlayActive(state: AssistantState): boolean {
  return (
    state === "WAKE_WORD_DETECTED" ||
    state === "LISTENING" ||
    state === "PROCESSING" ||
    state === "EXECUTING_TOOL" ||
    state === "SPEAKING" ||
    state === "AWAITING_CONFIRMATION" ||
    state === "ERROR"
  );
}

/**
 * Prevents duplicate speech recognition events and double-fired commands
 * within a short window.
 */
export class CommandDeduper {
  private lastCommand = "";
  private lastTimestamp = 0;

  constructor(private readonly windowMs = 2500) {}

  shouldAccept(raw: string, now = Date.now()): boolean {
    const normalized = raw.trim().toLowerCase().replace(/\s+/g, " ");
    if (!normalized) return false;
    if (normalized === this.lastCommand && now - this.lastTimestamp < this.windowMs) {
      return false;
    }
    this.lastCommand = normalized;
    this.lastTimestamp = now;
    return true;
  }

  reset(): void {
    this.lastCommand = "";
    this.lastTimestamp = 0;
  }
}

/**
 * Plays a subtle two-tone Siri-style activation chime via Web Audio API.
 * Safe no-op if AudioContext is unavailable or blocked before user gesture.
 */
export function playActivationChime(): void {
  if (typeof window === "undefined") return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    if (ctx.state === "suspended") {
      void ctx.resume().catch(() => {});
    }

    const now = ctx.currentTime;
    const tones = [
      { freq: 587.33, start: 0, dur: 0.09 },
      { freq: 880.0, start: 0.08, dur: 0.14 },
    ];

    for (const t of tones) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(t.freq, now + t.start);
      gain.gain.setValueAtTime(0.001, now + t.start);
      gain.gain.exponentialRampToValueAtTime(0.08, now + t.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + t.start + t.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + t.start);
      osc.stop(now + t.start + t.dur + 0.02);
    }

    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 400);
  } catch {
    // Ignore audio errors
  }
}
