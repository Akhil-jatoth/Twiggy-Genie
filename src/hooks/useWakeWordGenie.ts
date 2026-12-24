"use client";

import { useCallback, useEffect, useRef, useState } from "react";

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

export type VoiceGenieState =
  | "off"
  | "waiting_wake"
  | "listening_command"
  | "speaking";

interface UseWakeWordGenieOptions {
  userName?: string;
  hinglish: boolean;
  onCommand: (commandText: string) => void;
  onWakeGreeting: (greetingText: string) => void;
  onError?: (message: string) => void;
}

const WAKE_WORD_RE = /\b(?:hey\s+)?(?:twiggy\s+genie|tiwggy\s+genie|twiggy|genie)\b[,:\s]*/i;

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
  hinglish: boolean
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const preferredLang = hinglish ? "hi" : "en-in";

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -1;

  for (const v of voices) {
    const name = v.name.toLowerCase();
    const lang = v.lang.toLowerCase();
    let score = 0;

    if (lang.startsWith(preferredLang)) score += 30;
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

function stripMarkdownForSpeech(text: string): string {
  return text
    .replace(/<\/?untrusted_[a-z_]+>/gi, "")
    .replace(/\|[^\n]+\|/g, " ")
    .replace(/[*_`#>~]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 280);
}

function getNativeBridge(): NativeVoiceBridge | null {
  if (typeof window === "undefined") return null;
  const bridge = (window as unknown as { TwiggyVoiceBridge?: NativeVoiceBridge })
    .TwiggyVoiceBridge;
  return bridge && typeof bridge.postMessage === "function" ? bridge : null;
}

export function useWakeWordGenie({
  userName,
  hinglish,
  onCommand,
  onWakeGreeting,
  onError,
}: UseWakeWordGenieOptions) {
  const [supported, setSupported] = useState(false);
  const [state, setState] = useState<VoiceGenieState>("off");
  const [liveTranscript, setLiveTranscript] = useState("");

  const enabledRef = useRef(false);
  const stateRef = useRef<VoiceGenieState>("off");
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const commandTimerRef = useRef<number | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);

  const callbacksRef = useRef({ onCommand, onWakeGreeting, onError, userName, hinglish });
  callbacksRef.current = { onCommand, onWakeGreeting, onError, userName, hinglish };

  const setVoiceState = useCallback((next: VoiceGenieState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const speak = useCallback(
    (rawText: string, afterSpeakState: VoiceGenieState = "waiting_wake") => {
      const clean = stripMarkdownForSpeech(rawText);
      const nativeBridge = getNativeBridge();

      if (nativeBridge) {
        if (!clean) {
          if (enabledRef.current) setVoiceState(afterSpeakState);
          return;
        }
        setVoiceState("speaking");
        nativeBridge.postMessage(
          JSON.stringify({
            action: "speak",
            text: clean,
            afterState: afterSpeakState,
            hinglish: callbacksRef.current.hinglish,
          })
        );
        return;
      }

      if (!clean || typeof window === "undefined" || !("speechSynthesis" in window)) {
        if (enabledRef.current) setVoiceState(afterSpeakState);
        return;
      }

      window.speechSynthesis.cancel();
      setVoiceState("speaking");

      const utter = new SpeechSynthesisUtterance(clean);
      const voices =
        voicesRef.current.length > 0
          ? voicesRef.current
          : window.speechSynthesis.getVoices();
      const femaleVoice = pickPoliteFemaleVoice(voices, callbacksRef.current.hinglish);
      if (femaleVoice) {
        utter.voice = femaleVoice;
        utter.lang = femaleVoice.lang;
      } else {
        utter.lang = callbacksRef.current.hinglish ? "hi-IN" : "en-IN";
      }
      utter.pitch = 1.08;
      utter.rate = 0.96;
      utter.onend = () => {
        if (!enabledRef.current) {
          setVoiceState("off");
          return;
        }
        setVoiceState(afterSpeakState);
        if (afterSpeakState === "listening_command") {
          if (commandTimerRef.current) window.clearTimeout(commandTimerRef.current);
          commandTimerRef.current = window.setTimeout(() => {
            if (enabledRef.current && stateRef.current === "listening_command") {
              setVoiceState("waiting_wake");
            }
          }, 12000);
        }
      };
      utter.onerror = () => {
        if (enabledRef.current) setVoiceState(afterSpeakState);
      };
      window.speechSynthesis.speak(utter);
    },
    [setVoiceState]
  );

  const handleRecognizedText = useCallback(
    (rawText: string, isFinal: boolean) => {
      if (stateRef.current === "speaking") return;
      const trimmed = rawText.trim();
      if (trimmed) setLiveTranscript(trimmed);
      if (!isFinal || !trimmed) return;

      if (stateRef.current === "listening_command") {
        if (commandTimerRef.current) window.clearTimeout(commandTimerRef.current);
        setLiveTranscript("");
        const cleaned = trimmed.replace(WAKE_WORD_RE, "").trim() || trimmed;
        setVoiceState("waiting_wake");
        callbacksRef.current.onCommand(cleaned);
        return;
      }

      if (stateRef.current === "waiting_wake" && WAKE_WORD_RE.test(trimmed)) {
        const remainder = trimmed.replace(WAKE_WORD_RE, "").trim();
        setLiveTranscript("");

        if (remainder.length >= 3) {
          callbacksRef.current.onCommand(remainder);
        } else {
          const name = callbacksRef.current.userName?.trim();
          const greeting = name
            ? `Hi ${name}! How can I help you with your food order today?`
            : "Hi! How can I help you with your food order today?";
          callbacksRef.current.onWakeGreeting(greeting);
          speak(greeting, "listening_command");
        }
      }
    },
    [setVoiceState, speak]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;

    const nativeBridge = getNativeBridge();
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      __twiggyNativeVoice?: {
        onSpeakDone?: (data: { afterState?: VoiceGenieState }) => void;
        onSpeechResult?: (data: { transcript?: string; isFinal?: boolean }) => void;
      };
    };

    if (nativeBridge) {
      setSupported(true);
      win.__twiggyNativeVoice = {
        onSpeakDone: (data) => {
          if (!enabledRef.current) {
            setVoiceState("off");
            return;
          }
          const next = data?.afterState || "waiting_wake";
          setVoiceState(next);
          if (next === "listening_command") {
            if (commandTimerRef.current) window.clearTimeout(commandTimerRef.current);
            commandTimerRef.current = window.setTimeout(() => {
              if (enabledRef.current && stateRef.current === "listening_command") {
                setVoiceState("waiting_wake");
              }
            }, 12000);
          }
        },
        onSpeechResult: (data) => {
          handleRecognizedText(data?.transcript || "", Boolean(data?.isFinal));
        },
      };
    } else {
      setSupported(Boolean(win.SpeechRecognition || win.webkitSpeechRecognition));
    }

    if ("speechSynthesis" in window) {
      const loadVoices = () => {
        voicesRef.current = window.speechSynthesis.getVoices();
      };
      loadVoices();
      window.speechSynthesis.addEventListener?.("voiceschanged", loadVoices);
      return () => {
        enabledRef.current = false;
        if (commandTimerRef.current) window.clearTimeout(commandTimerRef.current);
        recRef.current?.stop();
        window.speechSynthesis.cancel();
        window.speechSynthesis.removeEventListener?.("voiceschanged", loadVoices);
        delete win.__twiggyNativeVoice;
        nativeBridge?.postMessage(JSON.stringify({ action: "stop" }));
      };
    }

    return () => {
      enabledRef.current = false;
      if (commandTimerRef.current) window.clearTimeout(commandTimerRef.current);
      recRef.current?.stop();
      delete win.__twiggyNativeVoice;
      nativeBridge?.postMessage(JSON.stringify({ action: "stop" }));
    };
  }, [handleRecognizedText, setVoiceState]);

  const startRecognition = useCallback(() => {
    const nativeBridge = getNativeBridge();
    if (nativeBridge) {
      nativeBridge.postMessage(
        JSON.stringify({
          action: "startListening",
          hinglish: callbacksRef.current.hinglish,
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

    const rec = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = callbacksRef.current.hinglish ? "hi-IN" : "en-IN";

    rec.onresult = (ev) => {
      if (stateRef.current === "speaking") return;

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
        enabledRef.current = false;
        setVoiceState("off");
        callbacksRef.current.onError?.(
          "Microphone access was blocked. Allow microphone permission to use Hey Twiggy Genie."
        );
      }
    };

    rec.onend = () => {
      if (enabledRef.current) {
        window.setTimeout(() => {
          if (enabledRef.current) {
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
  }, [handleRecognizedText, setVoiceState]);

  const enableWakeWord = useCallback(() => {
    if (enabledRef.current) return;
    enabledRef.current = true;
    setVoiceState("waiting_wake");
    startRecognition();
  }, [setVoiceState, startRecognition]);

  const toggleWakeWord = useCallback(() => {
    if (enabledRef.current) {
      enabledRef.current = false;
      if (commandTimerRef.current) window.clearTimeout(commandTimerRef.current);
      recRef.current?.stop();
      recRef.current = null;
      getNativeBridge()?.postMessage(JSON.stringify({ action: "stop" }));
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        window.speechSynthesis.cancel();
      }
      setLiveTranscript("");
      setVoiceState("off");
      return;
    }

    enableWakeWord();
  }, [enableWakeWord, setVoiceState]);

  return {
    supported,
    state,
    liveTranscript,
    enableWakeWord,
    toggleWakeWord,
    speakText: (text: string, afterState: VoiceGenieState = "waiting_wake") => {
      speak(text, afterState);
    },
    speakReply: (reply: string) => {
      if (enabledRef.current) {
        speak(reply, "waiting_wake");
      }
    },
  };
}
