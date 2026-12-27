export type AssistantState =
  | "INITIALIZING"
  | "WELCOME"
  | "STANDBY"
  | "WAKE_WORD_DETECTED"
  | "LISTENING"
  | "USER_INTERRUPTION_DETECTED"
  | "STOP_SPEAKING"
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
  USER_INTERRUPTION_DETECTED: "Interruption detected…",
  STOP_SPEAKING: "Stopping speech…",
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
 * Silent no-op: user requested no mic-on chime sound.
 */
export function playActivationChime(): void {
  // Intentionally silent
}
