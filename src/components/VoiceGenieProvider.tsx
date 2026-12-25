"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import {
  SiriOrbGraphic,
  SiriOrbOverlay,
  type HudToolStep,
} from "@/components/SiriOrb";
import { useToast } from "@/components/ToastProvider";
import { useWakeWordGenie } from "@/hooks/useWakeWordGenie";
import {
  appActionSchema,
  describeAppAction,
  resolveScreenRoute,
  type AppAction,
} from "@/lib/appActions";
import type { AssistantState, VoiceLocale } from "@/lib/voiceState";

interface ChatBridgeHandlers {
  sendCommand: (text: string) => Promise<void>;
  setCartOpen: (open: boolean) => void;
  clearChat: () => void;
}

interface VoiceGenieContextValue {
  supported: boolean;
  state: AssistantState;
  micEnabled: boolean;
  muted: boolean;
  autoplayBlocked: boolean;
  liveTranscript: string;
  locale: VoiceLocale;
  hinglish: boolean;
  setMicEnabled: (enabled: boolean) => void;
  toggleMute: () => void;
  stopSpeaking: () => void;
  triggerManualListen: () => void;
  dismissToStandby: () => void;
  setLocale: (loc: VoiceLocale) => void;
  setHinglish: (val: boolean) => void;
  setAssistantState: (state: AssistantState) => void;
  setHudDetails: (details: {
    lastReply?: string;
    currentAction?: string | null;
    toolSteps?: HudToolStep[];
  }) => void;
  speakReply: (text: string, awaitingConfirm?: boolean) => Promise<boolean>;
  executeAppAction: (raw: AppAction) => void;
  registerChatHandlers: (handlers: ChatBridgeHandlers | null) => void;
}

const VoiceGenieContext = createContext<VoiceGenieContextValue | null>(null);

export function useVoiceGenie(): VoiceGenieContextValue {
  const ctx = useContext(VoiceGenieContext);
  if (!ctx) {
    throw new Error("useVoiceGenie must be used within VoiceGenieProvider");
  }
  return ctx;
}

export function VoiceGenieProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { pushToast } = useToast();

  const [userName, setUserName] = useState<string | undefined>(undefined);
  const [authenticated, setAuthenticated] = useState(false);
  const [locale, setLocaleState] = useState<VoiceLocale>("en-IN");
  const [hinglish, setHinglishState] = useState(false);
  const [lastReply, setLastReply] = useState("");
  const [currentAction, setCurrentAction] = useState<string | null>(null);
  const [toolSteps, setToolSteps] = useState<HudToolStep[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [showPrivacyInfo, setShowPrivacyInfo] = useState(false);

  const chatHandlersRef = useRef<ChatBridgeHandlers | null>(null);
  const commandRef = useRef<(text: string) => Promise<void>>(async () => {});
  const welcomedRef = useRef(false);
  const busyRef = useRef(false);

  const wakeGenie = useWakeWordGenie({
    userName,
    locale,
    onWakeDetected: () => {
      setErrorMessage(null);
      setCurrentAction("Wake word detected");
      setToolSteps([]);
    },
    onInterruptStop: () => {
      setCurrentAction("Stopped and returned to standby");
    },
    onCommand: (cmd) => {
      void commandRef.current(cmd);
    },
    onError: (msg) => {
      setErrorMessage(msg);
      pushToast({ tone: "error", title: "Microphone permission", description: msg });
    },
  });

  const setLocale = useCallback((loc: VoiceLocale) => {
    setLocaleState(loc);
    setHinglishState(loc !== "en-IN");
  }, []);

  const setHinglish = useCallback((val: boolean) => {
    setHinglishState(val);
    setLocaleState(val ? "hi-IN" : "en-IN");
  }, []);

  const executeAppAction = useCallback(
    (raw: AppAction) => {
      const parsed = appActionSchema.safeParse(raw);
      if (!parsed.success) return;
      const action = parsed.data;
      setCurrentAction(describeAppAction(action));

      switch (action.type) {
        case "navigate": {
          const dest = resolveScreenRoute(action.screen, action.orderId);
          router.push(dest);
          break;
        }
        case "open_cart": {
          if (chatHandlersRef.current) {
            chatHandlersRef.current.setCartOpen(true);
          } else {
            router.push("/chat");
          }
          break;
        }
        case "close_cart": {
          chatHandlersRef.current?.setCartOpen(false);
          break;
        }
        case "set_language": {
          if (action.mode === "english") {
            setHinglish(false);
          } else if (action.mode === "telugu") {
            setLocale("te-IN");
          } else {
            setHinglish(true);
          }
          break;
        }
        case "new_chat": {
          chatHandlersRef.current?.clearChat();
          break;
        }
        case "stop_assistant": {
          wakeGenie.dismissToStandby();
          break;
        }
      }
    },
    [router, setHinglish, setLocale, wakeGenie]
  );

  // Run command through registered /chat handler or directly via /api/chat from any page
  commandRef.current = async (cmd: string) => {
    if (busyRef.current) return;
    busyRef.current = true;
    setErrorMessage(null);
    setCurrentAction(null);
    setToolSteps([]);

    try {
      if (chatHandlersRef.current) {
        await chatHandlersRef.current.sendCommand(cmd);
        return;
      }

      // User is on another page (/orders, /favorites, /profile, /): run agent directly
      wakeGenie.setAssistantState("EXECUTING_TOOL");
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          stream: false,
          hinglish,
          messages: [{ role: "user", content: cmd }],
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        const msg = json?.error?.message || "Could not process your request.";
        setErrorMessage(msg);
        wakeGenie.setAssistantState("ERROR");
        return;
      }

      const steps = Array.isArray(json.toolSteps)
        ? (json.toolSteps as HudToolStep[])
        : [];
      setToolSteps(steps);

      const actions = Array.isArray(json.uiActions)
        ? (json.uiActions as AppAction[])
        : [];
      for (const act of actions) {
        executeAppAction(act);
      }

      const reply = String(json.reply || "").trim();
      setLastReply(reply);
      if (reply) {
        const nextState: AssistantState = json.preview
          ? "AWAITING_CONFIRMATION"
          : "STANDBY";
        await wakeGenie.speak(reply, nextState, "SPEAKING");
      } else {
        wakeGenie.setAssistantState("STANDBY");
      }
    } catch {
      setErrorMessage("Network error while contacting Twiggy Genie.");
      wakeGenie.setAssistantState("ERROR");
    } finally {
      busyRef.current = false;
    }
  };

  // Load auth profile & trigger once-per-session welcome greeting
  useEffect(() => {
    if (pathname === "/login") {
      setAuthenticated(false);
      return;
    }
    let active = true;
    fetch("/api/auth/me", { credentials: "include" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active) return;
        if (!data?.user) {
          setAuthenticated(false);
          return;
        }
        setAuthenticated(true);
        const firstName =
          data?.profile?.name?.trim() ||
          data?.user?.email?.split("@")[0] ||
          undefined;
        setUserName(firstName);

        const alreadyWelcomed =
          welcomedRef.current ||
          (typeof window !== "undefined" &&
            window.sessionStorage.getItem("tg_welcomed_session") === "1");

        if (!alreadyWelcomed) {
          welcomedRef.current = true;
          if (typeof window !== "undefined") {
            window.sessionStorage.setItem("tg_welcomed_session", "1");
          }
          const greeting = firstName
            ? `Welcome back, ${firstName}! I'm Twiggy Genie. How can I help you today?`
            : "Welcome! I'm Twiggy Genie. How can I help you today?";

          if (wakeGenie.supported) {
            wakeGenie.setMicEnabled(true);
            void wakeGenie.speak(greeting, "STANDBY", "WELCOME");
          } else {
            wakeGenie.setAssistantState("STANDBY");
          }
        } else if (wakeGenie.state === "INITIALIZING") {
          wakeGenie.setAssistantState("STANDBY");
        }
      })
      .catch(() => {
        if (active) setAuthenticated(false);
      });

    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname, wakeGenie.supported]);

  const unlockAudioAndWelcome = () => {
    wakeGenie.clearAutoplayBlocked();
    const greeting = userName
      ? `Welcome back, ${userName}! I'm Twiggy Genie. How can I help you today?`
      : "Welcome! I'm Twiggy Genie. How can I help you today?";
    if (wakeGenie.supported) {
      wakeGenie.setMicEnabled(true);
      void wakeGenie.speak(greeting, "STANDBY", "WELCOME");
    }
  };

  const registerChatHandlers = useCallback((handlers: ChatBridgeHandlers | null) => {
    chatHandlersRef.current = handlers;
  }, []);

  const setHudDetails = useCallback(
    (details: {
      lastReply?: string;
      currentAction?: string | null;
      toolSteps?: HudToolStep[];
    }) => {
      if (details.lastReply !== undefined) setLastReply(details.lastReply);
      if (details.currentAction !== undefined) setCurrentAction(details.currentAction);
      if (details.toolSteps !== undefined) setToolSteps(details.toolSteps);
    },
    []
  );

  const speakReply = useCallback(
    (text: string, awaitingConfirm = false) => {
      setLastReply(text);
      return wakeGenie.speak(
        text,
        awaitingConfirm ? "AWAITING_CONFIRMATION" : "STANDBY",
        "SPEAKING"
      );
    },
    [wakeGenie]
  );

  return (
    <VoiceGenieContext.Provider
      value={{
        supported: wakeGenie.supported,
        state: wakeGenie.state,
        micEnabled: wakeGenie.micEnabled,
        muted: wakeGenie.muted,
        autoplayBlocked: wakeGenie.autoplayBlocked,
        liveTranscript: wakeGenie.liveTranscript,
        locale,
        hinglish,
        setMicEnabled: wakeGenie.setMicEnabled,
        toggleMute: wakeGenie.toggleMute,
        stopSpeaking: () => wakeGenie.stopSpeaking("STANDBY"),
        triggerManualListen: wakeGenie.triggerManualListen,
        dismissToStandby: wakeGenie.dismissToStandby,
        setLocale,
        setHinglish,
        setAssistantState: wakeGenie.setAssistantState,
        setHudDetails,
        speakReply,
        executeAppAction,
        registerChatHandlers,
      }}
    >
      {children}

      {/* Floating Standby / Privacy / Autoplay Bar across all authenticated screens */}
      {authenticated && pathname !== "/login" && (
        <div className="fixed bottom-16 right-3 z-40 flex flex-col items-end gap-2 md:bottom-4 md:right-4">
          {wakeGenie.autoplayBlocked && (
            <button
              type="button"
              onClick={unlockAudioAndWelcome}
              className="rounded-full border border-[#FF6B2C]/45 bg-[#0D0819]/95 px-3.5 py-1.5 text-xs font-semibold text-[#FF6B2C] shadow-lg backdrop-blur-xl hover:bg-[#FF6B2C]/15"
            >
              Tap to enable voice greeting
            </button>
          )}

          {showPrivacyInfo && (
            <div className="w-64 rounded-2xl border border-white/15 bg-[#0D0819]/95 p-3 text-[11px] leading-relaxed text-[#F7F3FF]/80 shadow-xl backdrop-blur-xl">
              <p className="font-semibold text-[#2EE6A6]">Microphone & Privacy</p>
              <p className="mt-1">
                Mic is used only for voice commands and “Hey Twiggy Genie” while this tab
                is active. Raw audio is never stored. Turning Mic Off stops capture
                immediately.
              </p>
            </div>
          )}

          <div className="flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0D0819]/90 p-1.5 shadow-xl backdrop-blur-2xl">
            <button
              type="button"
              onClick={wakeGenie.triggerManualListen}
              title="Talk to Twiggy Genie"
              className="flex items-center gap-2 rounded-full px-2 py-1 text-xs font-semibold text-[#F7F3FF] hover:bg-white/10"
            >
              <SiriOrbGraphic active={wakeGenie.micEnabled} size="sm" />
              <span className="hidden sm:inline">
                {wakeGenie.micEnabled ? "Hey Twiggy Genie" : "Tap to talk"}
              </span>
            </button>

            <button
              type="button"
              onClick={() => wakeGenie.setMicEnabled(!wakeGenie.micEnabled)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                wakeGenie.micEnabled
                  ? "border border-[#2EE6A6]/35 bg-[#2EE6A6]/15 text-[#2EE6A6]"
                  : "border border-white/15 bg-white/5 text-[#F7F3FF]/65"
              }`}
              title="Toggle microphone capture"
            >
              {wakeGenie.micEnabled ? "Mic On" : "Mic Off"}
            </button>

            <button
              type="button"
              onClick={wakeGenie.toggleMute}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                wakeGenie.muted
                  ? "border border-[#FF3D81]/35 bg-[#FF3D81]/15 text-[#FF3D81]"
                  : "border border-white/15 bg-white/5 text-[#F7F3FF]/75"
              }`}
              title="Mute or unmute voice output"
            >
              {wakeGenie.muted ? "Muted" : "Audio"}
            </button>

            <button
              type="button"
              onClick={() => setShowPrivacyInfo((v) => !v)}
              className="rounded-full px-2 py-1 text-[11px] text-[#F7F3FF]/55 hover:text-[#F7F3FF]"
              aria-label="Microphone privacy info"
            >
              ?
            </button>
          </div>
        </div>
      )}

      <SiriOrbOverlay
        state={wakeGenie.state}
        transcript={wakeGenie.liveTranscript}
        lastReply={lastReply}
        currentAction={currentAction}
        toolSteps={toolSteps}
        muted={wakeGenie.muted}
        micEnabled={wakeGenie.micEnabled}
        errorMessage={errorMessage}
        onToggleMute={wakeGenie.toggleMute}
        onToggleMic={() => wakeGenie.setMicEnabled(!wakeGenie.micEnabled)}
        onStopSpeaking={() => wakeGenie.stopSpeaking("STANDBY")}
        onDismiss={wakeGenie.dismissToStandby}
        onTextSubmit={(text) => {
          void commandRef.current(text);
        }}
      />
    </VoiceGenieContext.Provider>
  );
}
