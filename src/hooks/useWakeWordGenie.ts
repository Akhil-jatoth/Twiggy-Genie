"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CommandDeduper,
  playActivationChime,
  type AssistantState,
  type VoiceLocale,
} from "@/lib/voiceState";

interface SpeechRecognitionAlternative {
  transcript: string;
}
interface SpeechRecognitionResult {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternative;
}
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResult>;
}
interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface NativeVoiceBridge {
  postMessage: (msg: string) => void;
}

interface UseWakeWordGenieOptions {
  userName?: string;
  locale: VoiceLocale;
  onCommand: (commandText: string) => void;
  onWakeDetected?: (responseText: string) => void;
  onInterruptStop?: () => void;
  onError?: (message: string) => void;
}

const WAKE_WORD_RE =
  /\b(?:hey\s+)?(?:twiggy\s+genie|tiwggy\s+genie|twiggie\s+genie|swiggy\s+genie|twinkie\s+genie|twiggy\s+jeanie|twiggy|genie)\b[,:\s]*/i;

const STOP_COMMAND_RE =
  /^(?:stop|stop\s+speaking|go\s+to\s+sleep|sleep|be\s+quiet|cancel|shut\s+up|never\s*mind)[.!?\s]*$/i;

const FEMALE_VOICE_HINTS = [
  "neerja",
  "heera",
  "swara",
  "aditi",
  "raveena",
  "lekha",
  "aria",
  "jenny",
  "ava",
  "zira",
  "samantha",
  "victoria",
  "karen",
  "female",
  "google uk english female",
  "google हिन्दी",
];

function pickPoliteFemaleVoice(
  voices: SpeechSynthesisVoice[],
  locale: VoiceLocale
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const preferredLang = locale.toLowerCase().slice(0, 2);

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1;

  for (const v of voices) {
    const name = v.name.toLowerCase();
    const lang = v.lang.toLowerCase();
    let score = 0;

    if (lang === locale.toLowerCase()) score += 35;
    else if (lang.startsWith(preferredLang)) score += 25;
    else if (lang.startsWith("en-")) score += 15;

    if (name.includes("online") || name.includes("natural") || name.includes("google")) {
      score += 20;
    }

    const hintIdx = FEMALE_VOICE_HINTS.findIndex((h) => name.includes(h));
    if (hintIdx !== -1) {
      score += 60 - hintIdx;
    }

    if (/\b(male|david|mark|ravi|hemant|prabhat|madhur|daniel|alex|george)\b/i.test(name)) {
      score -= 80;
    }

    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }

  return best;
}

export function stripMarkdownForSpeech(text: string): string {
  const cleaned = text
    .replace(/<\/?untrusted_[a-z_]+>/gi, "")
    .replace(/\((?:R|D)\d{2,5}\)/gi, "")
    .replace(/^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*:?-{2,}:?\s*\|?\s*$/gm, " ")
    .replace(/\|/g, ", ")
    .replace(/₹\s*(\d+(?:,\d+)*(?:\.\d+)?)/g, "$1 rupees")
    .replace(/(\d+)\s*min\b/gi, "$1 minutes")
    .replace(/\bETA\b/g, "estimated delivery time")
    .replace(/&/g, " and ")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}★☆•]/gu, " ")
    .replace(/[*_`#>~]/g, "")
    .replace(/,\s*,+/g, ", ")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= 420) return cleaned;
  const cut = cleaned.slice(0, 420);
  const lastBoundary = Math.max(
    cut.lastIndexOf(". "),
    cut.lastIndexOf(", "),
    cut.lastIndexOf(" ")
  );
  return (lastBoundary > 200 ? cut.slice(0, lastBoundary) : cut).trim();
}

function getNativeBridge(): NativeVoiceBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as unknown as { TwiggyVoiceBridge?: NativeVoiceBridge })
    .TwiggyVoiceBridge;
  return bridge && typeof bridge.postMessage === "function" ? bridge : null;
}

export function useWakeWordGenie({
  userName,
  locale,
  onCommand,
  onWakeDetected,
  onInterruptStop,
  onError,
}: UseWakeWordGenieOptions) {
  const [supported, setSupported] = useState(false);
  const [isNativeBridge, setIsNativeBridge] = useState(false);
  const [state, setState] = useState<AssistantState>("INITIALIZING");
  const [micEnabled, setMicEnabledState] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");

  const micEnabledRef = useRef(false);
  const mutedRef = useRef(false);
  const stateRef = useRef<AssistantState>("INITIALIZING");
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const commandTimerRef = useRef<number | null>(null);
  const speakTimeoutRef = useRef<number | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const deduperRef = useRef(new CommandDeduper(2500));

  const callbacksRef = useRef({
    onCommand,
    onWakeDetected,
    onInterruptStop,
    onError,
    userName,
    locale,
  });
  callbacksRef.current = {
    onCommand,
    onWakeDetected,
    onInterruptStop,
    onError,
    userName,
    locale,
  };

  const setAssistantState = useCallback((next: AssistantState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const clearTimers = useCallback(() => {
    if (commandTimerRef.current) {
      window.clearTimeout(commandTimerRef.current);
      commandTimerRef.current = null;
    }
    if (speakTimeoutRef.current) {
      window.clearTimeout(speakTimeoutRef.current);
      speakTimeoutRef.current = null;
    }
  }, []);

  const armListeningWindow = useCallback(() => {
    if (commandTimerRef.current) window.clearTimeout(commandTimerRef.current);
    commandTimerRef.current = window.setTimeout(() => {
      if (stateRef.current === "LISTENING" || stateRef.current === "WAKE_WORD_DETECTED") {
        setLiveTranscript("");
        setAssistantState("STANDBY");
      }
    }, 20000);
  }, [setAssistantState]);

  const stopSpeaking = useCallback(
    (nextState: AssistantState = "STANDBY") => {
      if (speakTimeoutRef.current) {
        window.clearTimeout(speakTimeoutRef.current);
        speakTimeoutRef.current = null;
      }
      const nativeBridge = getNativeBridge();
      if (nativeBridge) {
        nativeBridge.postMessage(JSON.stringify({ action: "stopSpeaking" }));
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setAssistantState(nextState);
    },
    [setAssistantState]
  );

  const speak = useCallback(
    (
      rawText: string,
      afterSpeakState: AssistantState = "STANDBY",
      speakingState: AssistantState = "SPEAKING"
    ): Promise<boolean> => {
      return new Promise((resolve) => {
        if (speakTimeoutRef.current) {
          window.clearTimeout(speakTimeoutRef.current);
          speakTimeoutRef.current = null;
        }

        const clean = stripMarkdownForSpeech(rawText);
        if (!clean || mutedRef.current) {
          setAssistantState(afterSpeakState);
          if (afterSpeakState === "LISTENING") armListeningWindow();
          resolve(true);
          return;
        }

        const nativeBridge = getNativeBridge();
        let settled = false;
        const finishSpeak = (played: boolean) => {
          if (settled) return;
          settled = true;
          if (speakTimeoutRef.current) {
            window.clearTimeout(speakTimeoutRef.current);
            speakTimeoutRef.current = null;
          }
          setAssistantState(afterSpeakState);
          if (afterSpeakState === "LISTENING") armListeningWindow();
          resolve(played);
        };

        if (nativeBridge) {
          setAssistantState(speakingState);
          speakTimeoutRef.current = window.setTimeout(
            () => finishSpeak(true),
            Math.max(6000, clean.length * 95)
          );
          nativeBridge.postMessage(
            JSON.stringify({
              action: "speak",
              text: clean,
              afterState: afterSpeakState,
              hinglish: callbacksRef.current.locale !== "en-IN",
              locale: callbacksRef.current.locale,
            })
          );
          return;
        }

        if (typeof window === "undefined" || !("speechSynthesis" in window)) {
          setAssistantState(afterSpeakState);
          resolve(false);
          return;
        }

        window.speechSynthesis.cancel();
        setAssistantState(speakingState);

        const utter = new SpeechSynthesisUtterance(clean);
        const voices =
          voicesRef.current.length > 0
            ? voicesRef.current
            : window.speechSynthesis.getVoices();
        const femaleVoice = pickPoliteFemaleVoice(voices, callbacksRef.current.locale);
        if (femaleVoice) {
          utter.voice = femaleVoice;
          utter.lang = femaleVoice.lang;
        } else {
          utter.lang = callbacksRef.current.locale;
        }
        utter.pitch = 1.05;
        utter.rate = 0.96;

        let started = false;
        utter.onstart = () => {
          started = true;
          setAutoplayBlocked(false);
        };
        utter.onend = () => finishSpeak(true);
        utter.onerror = (ev) => {
          const errName = (ev as unknown as { error?: string })?.error;
          if (errName === "not-allowed") {
            setAutoplayBlocked(true);
            finishSpeak(false);
            return;
          }
          finishSpeak(started);
        };

        speakTimeoutRef.current = window.setTimeout(() => {
          if (!started) {
            setAutoplayBlocked(true);
          }
          finishSpeak(started);
        }, Math.max(4500, clean.length * 85));

        window.speechSynthesis.speak(utter);
      });
    },
    [armListeningWindow, setAssistantState]
  );

  const handleRecognizedText = useCallback(
    (rawText: string, isFinal: boolean) => {
      const trimmed = rawText.trim();
      if (!trimmed) return;

      // Barge-in / Stop command works even while speaking
      if (STOP_COMMAND_RE.test(trimmed) && isFinal) {
        clearTimers();
        setLiveTranscript("");
        stopSpeaking("STANDBY");
        callbacksRef.current.onInterruptStop?.();
        return;
      }

      // Allow wake-word interruption while AI is speaking
      if (stateRef.current === "SPEAKING" || stateRef.current === "WELCOME") {
        if (isFinal && WAKE_WORD_RE.test(trimmed)) {
          stopSpeaking("WAKE_WORD_DETECTED");
        } else {
          return;
        }
      }

      setLiveTranscript(trimmed);
      if (!isFinal) return;

      if (
        stateRef.current === "LISTENING" ||
        stateRef.current === "AWAITING_CONFIRMATION"
      ) {
        if (commandTimerRef.current) window.clearTimeout(commandTimerRef.current);
        const cleaned = trimmed.replace(WAKE_WORD_RE, "").trim() || trimmed;
        if (!deduperRef.current.shouldAccept(cleaned)) {
          setLiveTranscript("");
          return;
        }
        setLiveTranscript("");
        setAssistantState("PROCESSING");
        callbacksRef.current.onCommand(cleaned);
        return;
      }

      if (
        (stateRef.current === "STANDBY" || stateRef.current === "WAKE_WORD_DETECTED") &&
        WAKE_WORD_RE.test(trimmed)
      ) {
        const remainder = trimmed.replace(WAKE_WORD_RE, "").trim();
        setLiveTranscript("");
        playActivationChime();

        if (remainder.length >= 3) {
          if (!deduperRef.current.shouldAccept(remainder)) return;
          setAssistantState("PROCESSING");
          callbacksRef.current.onCommand(remainder);
        } else {
          const response = "Yes, I'm listening. What would you like?";
          setAssistantState("WAKE_WORD_DETECTED");
          callbacksRef.current.onWakeDetected?.(response);
          void speak(response, "LISTENING", "WAKE_WORD_DETECTED");
        }
      }
    },
    [clearTimers, setAssistantState, speak, stopSpeaking]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    const nativeBridge = getNativeBridge();
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      __twiggyNativeVoice?: {
        onSpeakDone?: (data: { afterState?: AssistantState }) => void;
        onSpeechResult?: (data: { transcript?: string; isFinal?: boolean }) => void;
      };
    };

    if (nativeBridge) {
      setSupported(true);
      setIsNativeBridge(true);
      win.__twiggyNativeVoice = {
        onSpeakDone: (data) => {
          if (speakTimeoutRef.current) {
            window.clearTimeout(speakTimeoutRef.current);
            speakTimeoutRef.current = null;
          }
          const next = data?.afterState || "STANDBY";
          setAssistantState(next);
          if (next === "LISTENING") armListeningWindow();
        },
        onSpeechResult: (data) => {
          handleRecognizedText(data?.transcript || "", Boolean(data?.isFinal));
        },
      };
    } else {
      setSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
      setIsNativeBridge(false);
    }

    if ("speechSynthesis" in window) {
      const loadVoices = () => {
        voicesRef.current = window.speechSynthesis.getVoices();
      };
      loadVoices();
      window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
      return () => {
        micEnabledRef.current = false;
        clearTimers();
        recRef.current?.stop();
        window.speechSynthesis.cancel();
        window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoices);
        delete win.__twiggyNativeVoice;
        nativeBridge?.postMessage(JSON.stringify({ action: "stop" }));
      };
    }

    return () => {
      micEnabledRef.current = false;
      clearTimers();
      recRef.current?.stop();
      delete win.__twiggyNativeVoice;
      nativeBridge?.postMessage(JSON.stringify({ action: "stop" }));
    };
  }, [armListeningWindow, clearTimers, handleRecognizedText, setAssistantState]);

  const startRecognition = useCallback(() => {
    const nativeBridge = getNativeBridge();
    if (nativeBridge) {
      nativeBridge.postMessage(
        JSON.stringify({
          action: "startListening",
          hinglish: callbacksRef.current.locale !== "en-IN",
          locale: callbacksRef.current.locale,
        })
      );
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const Ctor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!Ctor) return;

    if (recRef.current) {
      try {
        recRef.current.stop();
      } catch {
        // ignore
      }
    }

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = callbacksRef.current.locale;

    rec.onresult = (ev) => {
      let interim = "";
      let finalChunk = "";
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        const res = ev.results[i];
        const text = res[0]?.transcript || "";
        if (res.isFinal) finalChunk += ` ${text}`;
        else interim += ` ${text}`;
      }
      if (finalChunk.trim()) {
        handleRecognizedText(finalChunk, true);
      } else if (interim.trim()) {
        handleRecognizedText(interim, false);
      }
    };

    rec.onerror = (ev) => {
      if (ev.error === "not-allowed" || ev.error === "service-not-allowed") {
        micEnabledRef.current = false;
        setMicEnabledState(false);
        setAssistantState("ERROR");
        callbacksRef.current.onError?.(
          "Microphone access was blocked. Allow microphone permission to talk to Twiggy Genie."
        );
      }
    };

    rec.onend = () => {
      if (micEnabledRef.current) {
        window.setTimeout(() => {
          if (micEnabledRef.current) {
            try {
              rec.start();
            } catch {
              // ignore restart race
            }
          }
        }, 250);
      }
    };

    recRef.current = rec;
    try {
      rec.start();
    } catch {
      // ignore double start
    }
  }, [handleRecognizedText, setAssistantState]);

  const setMicEnabled = useCallback(
    (enabled: boolean) => {
      micEnabledRef.current = enabled;
      setMicEnabledState(enabled);

      if (!enabled) {
        clearTimers();
        recRef.current?.stop();
        recRef.current = null;
        getNativeBridge()?.postMessage(JSON.stringify({ action: "stop" }));
        setLiveTranscript("");
        if (stateRef.current !== "SPEAKING" && stateRef.current !== "WELCOME") {
          setAssistantState("STANDBY");
        }
        return;
      }

      if (stateRef.current === "INITIALIZING" || stateRef.current === "ERROR") {
        setAssistantState("STANDBY");
      }
      startRecognition();
    },
    [clearTimers, setAssistantState, startRecognition]
  );

  const triggerManualListen = useCallback(() => {
    playActivationChime();
    if (!micEnabledRef.current) {
      setMicEnabled(true);
    }
    setLiveTranscript("");
    setAssistantState("LISTENING");
    armListeningWindow();
  }, [armListeningWindow, setAssistantState, setMicEnabled]);

  const toggleMute = useCallback(() => {
    const next = !mutedRef.current;
    mutedRef.current = next;
    setMutedState(next);
    if (next) {
      stopSpeaking(stateRef.current === "SPEAKING" ? "STANDBY" : stateRef.current);
    }
  }, [stopSpeaking]);

  const dismissToStandby = useCallback(() => {
    clearTimers();
    stopSpeaking("STANDBY");
    setLiveTranscript("");
  }, [clearTimers, stopSpeaking]);

  return {
    supported,
    isNativeBridge,
    state,
    micEnabled,
    muted,
    autoplayBlocked,
    liveTranscript,
    setAssistantState,
    setMicEnabled,
    toggleMute,
    stopSpeaking,
    triggerManualListen,
    dismissToStandby,
    clearAutoplayBlocked: () => setAutoplayBlocked(false),
    speak,
  };
}
