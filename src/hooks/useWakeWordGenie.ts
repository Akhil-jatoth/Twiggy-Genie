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
  onBargeIn?: () => void;
  onError?: (message: string) => void;
}

const WAKE_WORD_RE =
  /\b(?:hey\s+|ok\s+|hi\s+)?(?:twiggy\s+genie|tiwggy\s+genie|twiggie\s+genie|twiki\s+genie|wiki\s+genie|tweety\s+genie|swiggy\s+genie|twinkie\s+genie|twiggy\s+jeanie|twiggy\s+gini|twiggy\s+jenny|twiggy|genie)\b[,:\s]*/i;

const WAKE_ONLY_TRAILING_RE = /^open(?:\s+up)?[.!?\s]*$/i;

const STOP_COMMAND_RE =
  /^(?:stop|stop\s+speaking|go\s+to\s+sleep|sleep|be\s+quiet|cancel|shut\s+up|never\s*mind)[.!?\s]*$/i;

const JARVIS_VOICE_HINTS = [
  "ryan",
  "google uk english male",
  "george",
  "daniel",
  "arthur",
  "oliver",
  "alfie",
  "thomas",
  "guy",
  "andrew",
  "brian",
  "christopher",
  "davis",
  "david",
  "mark",
  "prabhat",
  "ravi",
  "madhur",
  "hemant",
  "male",
];

function pickJarvisVoice(
  voices: SpeechSynthesisVoice[],
  locale: VoiceLocale
): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  const normalizedLocale = locale.toLowerCase();
  const preferredLang = normalizedLocale.slice(0, 2);
  const isEnglish = preferredLang === "en";

  let best: SpeechSynthesisVoice | null = null;
  let bestScore = -Infinity;

  for (const v of voices) {
    const name = v.name.toLowerCase();
    const lang = v.lang.toLowerCase().replace("_", "-");
    let score = 0;

    if (isEnglish) {
      // JARVIS has a refined British male cadence; prefer en-GB first
      if (lang === "en-gb") score += 60;
      else if (lang === normalizedLocale) score += 45;
      else if (lang.startsWith("en-")) score += 30;
      else continue;
    } else {
      if (lang === normalizedLocale) score += 60;
      else if (lang.startsWith(preferredLang)) score += 40;
      else if (lang.startsWith("en-gb")) score += 15;
      else if (lang.startsWith("en-")) score += 10;
    }

    if (
      name.includes("online") ||
      name.includes("natural") ||
      name.includes("neural") ||
      name.includes("google")
    ) {
      score += 20;
    }

    const hintIdx = JARVIS_VOICE_HINTS.findIndex((h) => name.includes(h));
    if (hintIdx !== -1) {
      score += 80 - hintIdx * 2;
    }

    if (
      /\b(female|zira|hazel|susan|libby|sonia|maisie|aria|jenny|ava|samantha|victoria|karen|neerja|heera|swara|aditi|raveena|lekha|veena|tessa|kate|serena|fiona)\b/i.test(
        name
      ) ||
      name.includes("google uk english female") ||
      name === "google us english"
    ) {
      score -= 120;
    }

    if (score > bestScore) {
      bestScore = score;
      best = v;
    }
  }

  return best;
}

export function stripMarkdownForSpeech(text: string): string {
  // Keep only the conversational intro/answer (stop before markdown tables or bullet/numbered dish lists)
  const beforeListOrTable = text.split(/\n\s*(?:\||[-*•]\s+|\d+\.\s+)/)[0] || text;

  const cleaned = beforeListOrTable
    .replace(/<\/?untrusted_[a-z_]+>/gi, "")
    .replace(/\((?:R|D)\d{2,5}\)/gi, "")
    .replace(/₹\s*(\d+(?:,\d+)*(?:\.\d+)?)/g, "$1 rupees")
    .replace(/(\d+)\s*min\b/gi, "$1 minutes")
    .replace(/\bETA\b/g, "estimated delivery time")
    .replace(/&/g, " and ")
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}★☆•]/gu, " ")
    .replace(/[*_`#>~]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return "";

  // Speak at most 2 short sentences (~180 chars) so voice stays crisp and never reads the whole screen
  const sentences = cleaned.match(/[^.!?]+[.!?]+/g);
  if (sentences && sentences.length > 0) {
    let spoken = sentences[0].trim();
    if (sentences.length > 1 && spoken.length + sentences[1].length + 1 <= 180) {
      spoken = `${spoken} ${sentences[1].trim()}`;
    }
    return spoken.slice(0, 190).trim();
  }

  if (cleaned.length <= 180) return cleaned;
  const cut = cleaned.slice(0, 180);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > 100 ? cut.slice(0, lastSpace) : cut).trim();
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
  onBargeIn,
  onError,
}: UseWakeWordGenieOptions) {
  const [supported, setSupported] = useState(false);
  const [isNativeBridge, setIsNativeBridge] = useState(false);
  const [state, setState] = useState<AssistantState>("INITIALIZING");
  const [micEnabled, setMicEnabledState] = useState(false);
  const [muted, setMutedState] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [suspended, setSuspended] = useState(false);
  const [conversationMode, setConversationModeState] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState("");

  const micEnabledRef = useRef(false);
  const mutedRef = useRef(false);
  const stateRef = useRef<AssistantState>("INITIALIZING");
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const commandTimerRef = useRef<number | null>(null);
  const speakTimeoutRef = useRef<number | null>(null);
  const lastSpokenRef = useRef("");
  const speakStartedAtRef = useRef(0);
  const speakTurnIdRef = useRef(0);
  const lastBargeInAtRef = useRef(0);
  const wakeTriggeredAtRef = useRef(0);
  const conversationModeRef = useRef(false);
  const vadStreamRef = useRef<MediaStream | null>(null);
  const vadCtxRef = useRef<AudioContext | null>(null);
  const vadTimerRef = useRef<number | null>(null);
  const voicesRef = useRef<SpeechSynthesisVoice[]>([]);
  const deduperRef = useRef(new CommandDeduper(2500));

  const callbacksRef = useRef({
    onCommand,
    onWakeDetected,
    onInterruptStop,
    onBargeIn,
    onError,
    userName,
    locale,
  });
  callbacksRef.current = {
    onCommand,
    onWakeDetected,
    onInterruptStop,
    onBargeIn,
    onError,
    userName,
    locale,
  };

  const setConversationMode = useCallback((val: boolean) => {
    conversationModeRef.current = val;
    setConversationModeState(val);
  }, []);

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
    // In continuous conversation mode, stay listening until the user says "stop" or clicks Stop
    if (conversationModeRef.current) return;
    commandTimerRef.current = window.setTimeout(() => {
      if (stateRef.current === "LISTENING" || stateRef.current === "WAKE_WORD_DETECTED") {
        setLiveTranscript("");
        setAssistantState("STANDBY");
      }
    }, 20000);
  }, [setAssistantState]);

  const stopSpeaking = useCallback(
    (nextState: AssistantState = "STANDBY") => {
      speakTurnIdRef.current += 1;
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

  const triggerBargeIn = useCallback(
    (nextState: AssistantState = "LISTENING") => {
      const now = Date.now();
      if (now - lastBargeInAtRef.current < 450) return;
      if (stateRef.current !== "SPEAKING" && stateRef.current !== "WELCOME") return;
      lastBargeInAtRef.current = now;

      setAssistantState("USER_INTERRUPTION_DETECTED");
      callbacksRef.current.onBargeIn?.();
      setAssistantState("STOP_SPEAKING");
      stopSpeaking(nextState);
      if (nextState === "LISTENING") {
        armListeningWindow();
      }
    },
    [armListeningWindow, setAssistantState, stopSpeaking]
  );

  const speak = useCallback(
    (
      rawText: string,
      afterSpeakState: AssistantState = "STANDBY",
      speakingState: AssistantState = "SPEAKING"
    ): Promise<boolean> => {
      return new Promise((resolve) => {
        const myTurn = ++speakTurnIdRef.current;
        if (speakTimeoutRef.current) {
          window.clearTimeout(speakTimeoutRef.current);
          speakTimeoutRef.current = null;
        }

        const resolvedAfterState: AssistantState =
          afterSpeakState === "STANDBY" &&
          conversationModeRef.current &&
          speakingState !== "WELCOME"
            ? "LISTENING"
            : afterSpeakState;

        const clean = stripMarkdownForSpeech(rawText);
        lastSpokenRef.current = clean.toLowerCase();
        speakStartedAtRef.current = Date.now();
        if (!clean || mutedRef.current) {
          setAssistantState(resolvedAfterState);
          if (resolvedAfterState === "LISTENING") armListeningWindow();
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
          // Ignore stale completion if this TTS turn was cancelled by barge-in or a newer speak()
          if (myTurn !== speakTurnIdRef.current) {
            resolve(false);
            return;
          }
          setAssistantState(resolvedAfterState);
          if (resolvedAfterState === "LISTENING") armListeningWindow();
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
              afterState: resolvedAfterState,
              hinglish: callbacksRef.current.locale !== "en-IN",
              locale: callbacksRef.current.locale,
            })
          );
          return;
        }

        if (typeof window === "undefined" || !("speechSynthesis" in window)) {
          setAssistantState(resolvedAfterState);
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
        const jarvisVoice = pickJarvisVoice(voices, callbacksRef.current.locale);
        if (jarvisVoice) {
          utter.voice = jarvisVoice;
          utter.lang = jarvisVoice.lang;
        } else {
          utter.lang = callbacksRef.current.locale.startsWith("en")
            ? "en-GB"
            : callbacksRef.current.locale;
        }
        utter.pitch = 0.88;
        utter.rate = 0.98;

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

      // Real-time barge-in while AI is speaking (with echo guard against AI's own TTS)
      if (stateRef.current === "SPEAKING" || stateRef.current === "WELCOME") {
        const lower = trimmed.toLowerCase();
        const isEcho =
          lastSpokenRef.current.length > 0 &&
          (lastSpokenRef.current.includes(lower) ||
            (lower.length > 12 && lower.includes(lastSpokenRef.current.slice(0, 12))));
        if (isEcho) return;

        // Immediate stop on "stop" / "cancel" / "go to sleep"
        if (STOP_COMMAND_RE.test(trimmed)) {
          setConversationMode(false);
          clearTimers();
          setLiveTranscript("");
          triggerBargeIn("STANDBY");
          if (isFinal) callbacksRef.current.onInterruptStop?.();
          return;
        }

        if (WAKE_WORD_RE.test(trimmed)) {
          const rawRemainder = trimmed.replace(WAKE_WORD_RE, "").trim();
          const remainder = WAKE_ONLY_TRAILING_RE.test(rawRemainder) ? "" : rawRemainder;
          if (remainder.length >= 3 && isFinal) {
            triggerBargeIn("PROCESSING");
            if (!deduperRef.current.shouldAccept(remainder)) return;
            setLiveTranscript("");
            callbacksRef.current.onCommand(remainder);
          } else {
            triggerBargeIn("LISTENING");
            setLiveTranscript(remainder || "Listening…");
          }
          return;
        }

        // Immediate speech-start barge-in on interim OR final non-echo speech
        if (trimmed.length >= 2) {
          if (isFinal) {
            triggerBargeIn("PROCESSING");
            if (!deduperRef.current.shouldAccept(trimmed)) return;
            setLiveTranscript("");
            callbacksRef.current.onCommand(trimmed);
          } else {
            triggerBargeIn("LISTENING");
            setLiveTranscript(trimmed);
          }
        }
        return;
      }

      setLiveTranscript(trimmed);

      if (
        (stateRef.current === "STANDBY" || stateRef.current === "WAKE_WORD_DETECTED") &&
        WAKE_WORD_RE.test(trimmed)
      ) {
        const rawRemainder = trimmed.replace(WAKE_WORD_RE, "").trim();
        const remainder = WAKE_ONLY_TRAILING_RE.test(rawRemainder) ? "" : rawRemainder;

        if (remainder.length >= 3) {
          if (!isFinal) {
            setLiveTranscript(remainder);
            return;
          }
          if (!deduperRef.current.shouldAccept(remainder)) {
            setLiveTranscript("");
            return;
          }
          wakeTriggeredAtRef.current = Date.now();
          setConversationMode(true);
          setLiveTranscript("");
          playActivationChime();
          setAssistantState("PROCESSING");
          callbacksRef.current.onCommand(remainder);
          return;
        }

        // Bare wake word ("Twiggy Genie" / "Hey Twiggy Genie"): activate immediately even on interim!
        const now = Date.now();
        if (now - wakeTriggeredAtRef.current < 2500) {
          setLiveTranscript("");
          return;
        }
        wakeTriggeredAtRef.current = now;
        setConversationMode(true);
        setLiveTranscript("");
        playActivationChime();
        const response = "Yes, I'm listening. What would you like?";
        setAssistantState("WAKE_WORD_DETECTED");
        callbacksRef.current.onWakeDetected?.(response);
        void speak(response, "LISTENING", "WAKE_WORD_DETECTED");
        return;
      }

      // Allow user to say "stop" / "go to sleep" / "cancel" at any time while listening
      if (
        (stateRef.current === "LISTENING" ||
          stateRef.current === "AWAITING_CONFIRMATION") &&
        STOP_COMMAND_RE.test(trimmed)
      ) {
        setConversationMode(false);
        clearTimers();
        setLiveTranscript("");
        stopSpeaking("STANDBY");
        if (isFinal) callbacksRef.current.onInterruptStop?.();
        return;
      }

      if (!isFinal) return;

      if (
        stateRef.current === "LISTENING" ||
        stateRef.current === "AWAITING_CONFIRMATION"
      ) {
        if (commandTimerRef.current) window.clearTimeout(commandTimerRef.current);
        const cleaned = trimmed.replace(WAKE_WORD_RE, "").trim() || trimmed;
        // Ignore trailing finalization of the wake word itself right after activation
        if (
          Date.now() - wakeTriggeredAtRef.current < 2000 &&
          WAKE_WORD_RE.test(trimmed) &&
          cleaned === trimmed
        ) {
          setLiveTranscript("");
          return;
        }
        if (!deduperRef.current.shouldAccept(cleaned)) {
          setLiveTranscript("");
          return;
        }
        setLiveTranscript("");
        setAssistantState("PROCESSING");
        callbacksRef.current.onCommand(cleaned);
        return;
      }
    },
    [clearTimers, setAssistantState, speak, triggerBargeIn]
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
          // Only apply afterState if we are still in a speaking state (not interrupted by barge-in)
          if (stateRef.current !== "SPEAKING" && stateRef.current !== "WELCOME") {
            return;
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
      if (micEnabledRef.current && !document.hidden) {
        window.setTimeout(() => {
          if (micEnabledRef.current && !document.hidden) {
            try {
              rec.start();
            } catch {
              // If reusing the same instance fails, spin up a fresh recognition instance
              try {
                const fresh = new Ctor();
                fresh.continuous = true;
                fresh.interimResults = true;
                fresh.lang = callbacksRef.current.locale;
                fresh.onresult = rec.onresult;
                fresh.onerror = rec.onerror;
                fresh.onend = rec.onend;
                recRef.current = fresh;
                fresh.start();
              } catch {
                // ignore restart race
              }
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

  const stopVad = useCallback(() => {
    if (vadTimerRef.current) {
      window.clearInterval(vadTimerRef.current);
      vadTimerRef.current = null;
    }
    if (vadStreamRef.current) {
      for (const track of vadStreamRef.current.getTracks()) {
        track.stop();
      }
      vadStreamRef.current = null;
    }
    if (vadCtxRef.current) {
      void vadCtxRef.current.close().catch(() => {});
      vadCtxRef.current = null;
    }
  }, []);

  const startVad = useCallback(async () => {
    if (
      typeof window === "undefined" ||
      getNativeBridge() ||
      vadStreamRef.current ||
      !navigator.mediaDevices?.getUserMedia
    ) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      if (!micEnabledRef.current) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      vadStreamRef.current = stream;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      vadCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      src.connect(analyser);

      const data = new Uint8Array(analyser.fftSize);
      let consecutiveSpeechFrames = 0;

      vadTimerRef.current = window.setInterval(() => {
        if (!micEnabledRef.current || document.hidden) {
          consecutiveSpeechFrames = 0;
          return;
        }
        if (stateRef.current !== "SPEAKING" && stateRef.current !== "WELCOME") {
          consecutiveSpeechFrames = 0;
          return;
        }
        // Ignore the first 450ms of TTS start to avoid initial speaker pop
        if (Date.now() - speakStartedAtRef.current < 450) {
          consecutiveSpeechFrames = 0;
          return;
        }

        analyser.getByteTimeDomainData(data);
        let sumSq = 0;
        for (let i = 0; i < data.length; i++) {
          const norm = (data[i] - 128) / 128;
          sumSq += norm * norm;
        }
        const rms = Math.sqrt(sumSq / data.length);
        if (rms > 0.065) {
          consecutiveSpeechFrames += 1;
          if (consecutiveSpeechFrames >= 2) {
            consecutiveSpeechFrames = 0;
            triggerBargeIn("LISTENING");
          }
        } else {
          consecutiveSpeechFrames = 0;
        }
      }, 65);
    } catch {
      // Fallback gracefully to SpeechRecognition-only barge-in if getUserMedia is unavailable
    }
  }, [triggerBargeIn]);

  const setMicEnabled = useCallback(
    (enabled: boolean) => {
      micEnabledRef.current = enabled;
      setMicEnabledState(enabled);

      if (!enabled) {
        setConversationMode(false);
        clearTimers();
        stopVad();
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
      void startVad();
    },
    [clearTimers, setAssistantState, startRecognition, startVad, stopVad]
  );

  const triggerManualListen = useCallback(() => {
    setConversationMode(true);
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
    setConversationMode(false);
    clearTimers();
    stopSpeaking("STANDBY");
    setLiveTranscript("");
  }, [clearTimers, stopSpeaking]);

  // Pause Web Speech recognition & VAD honestly when browser tab is backgrounded/suspended
  useEffect(() => {
    if (typeof document === "undefined" || isNativeBridge) return;
    const handleVisibility = () => {
      if (document.hidden) {
        setSuspended(true);
        stopVad();
        try {
          recRef.current?.stop();
        } catch {
          // ignore
        }
      } else {
        setSuspended(false);
        if (micEnabledRef.current) {
          startRecognition();
          void startVad();
        }
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibility);
      stopVad();
    };
  }, [isNativeBridge, startRecognition, startVad, stopVad]);

  return {
    supported,
    isNativeBridge,
    state,
    micEnabled,
    muted,
    autoplayBlocked,
    suspended,
    conversationMode,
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
