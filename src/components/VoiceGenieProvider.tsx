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
import { SiriOrbGraphic, type HudToolStep } from "@/components/SiriOrb";
import { useToast } from "@/components/ToastProvider";
import { useWakeWordGenie } from "@/hooks/useWakeWordGenie";
import {
  appActionSchema,
  describeAppAction,
  resolveScreenRoute,
  type AppAction,
} from "@/lib/appActions";
import {
  VOICE_STATE_LABELS,
  type AssistantState,
  type VoiceLocale,
} from "@/lib/voiceState";

function matchFastVoiceNavigation(
  raw: string
): { action: AppAction; speech: string } | null {
  const q = raw.trim().toLowerCase().replace(/[^\w\s]/g, " ").replace(/\s+/g, " ");
  // Do not hijack compound or commerce requests (add, remove, order food, cancel, update name/budget, etc.)
  if (
    /\b(add|remove|delete|clear|change|update|set|name|cost|budget|biryani|paneer|chicken|veg|jain|price|under|cancel|track|menu|spicy|confirm|yes)\b/.test(
      q
    )
  ) {
    return null;
  }

  const hasNavIntent =
    /\b(go|open|show|good|page|pages|view|my|back|kholo|dikhao|chupinchu|vellu|jau|le chalo|chalo|new|naya|fresh|start)\b/.test(
      q
    );
  if (!hasNavIntent) return null;

  if (/\b(new|naya|fresh)\s+(chat|chart|conversation)\b/.test(q)) {
    return {
      action: { type: "new_chat" },
      speech: "Starting a new chat.",
    };
  }
  if (/\b(alert|alerts|favorite|favorites|favourite|favourites|watchlist)\b/.test(q)) {
    return {
      action: { type: "navigate", screen: "favorites" },
      speech: "Opening your alerts page.",
    };
  }
  if (/\b(cart|carts|basket)\b/.test(q)) {
    if (/\b(close|hide|band)\b/.test(q)) {
      return {
        action: { type: "close_cart" },
        speech: "Closing your cart.",
      };
    }
    return {
      action: { type: "open_cart" },
      speech: "Opening your cart.",
    };
  }
  if (/\b(order|orders)\b/.test(q)) {
    return {
      action: { type: "navigate", screen: "orders" },
      speech: "Opening your orders page.",
    };
  }
  if (/\b(profile|settings|account|diet)\b/.test(q)) {
    return {
      action: { type: "navigate", screen: "profile" },
      speech: "Opening your profile page.",
    };
  }
  if (/\b(home|landing|main)\b/.test(q)) {
    return {
      action: { type: "navigate", screen: "home" },
      speech: "Opening home.",
    };
  }
  if (/\b(chat|chart|genie)\b/.test(q)) {
    return {
      action: { type: "navigate", screen: "chat" },
      speech: "Opening Twiggy Genie chat.",
    };
  }
  return null;
}

interface ChatBridgeHandlers {
  sendCommand: (text: string) => Promise<void>;
  abortCurrent: () => void;
  setCartOpen: (open: boolean) => void;
  clearChat: () => void;
}

interface VoiceGenieContextValue {
  supported: boolean;
  isNativeBridge: boolean;
  suspended: boolean;
  state: AssistantState;
  micEnabled: boolean;
  muted: boolean;
  autoplayBlocked: boolean;
  liveTranscript: string;
  errorMessage: string | null;
  currentAction: string | null;
  locale: VoiceLocale;
  hinglish: boolean;
  setMicEnabled: (enabled: boolean) => void;
  toggleMute: () => void;
  stopSpeaking: () => void;
  triggerManualListen: () => void;
  dismissToStandby: () => void;
  unlockAudioAndWelcome: () => void;
  retryVoice: () => void;
  setLocale: (loc: VoiceLocale) => void;
  setHinglish: (val: boolean) => void;
  setAssistantState: (state: AssistantState) => void;
  setHudDetails: (details: {
    lastReply?: string;
    currentAction?: string | null;
    toolSteps?: HudToolStep[];
    errorMessage?: string | null;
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
  const [drawerOpen, setDrawerOpen] = useState(false);

  const chatHandlersRef = useRef<ChatBridgeHandlers | null>(null);
  const commandRef = useRef<(text: string) => Promise<void>>(async () => {});
  const welcomedRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const requestIdRef = useRef(0);

  const wakeGenie = useWakeWordGenie({
    userName,
    locale,
    onWakeDetected: () => {
      setErrorMessage(null);
      setCurrentAction("Wake word detected");
      setToolSteps([]);
    },
    onBargeIn: () => {
      requestIdRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      chatHandlersRef.current?.abortCurrent();
      setCurrentAction("Interrupted by user");
    },
    onInterruptStop: () => {
      requestIdRef.current += 1;
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      chatHandlersRef.current?.abortCurrent();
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
            router.push("/chat?cart=1");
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
    const reqId = ++requestIdRef.current;
    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setErrorMessage(null);
    setCurrentAction(null);
    setToolSteps([]);

    // Instant deterministic navigation for pure screen commands ("go to order page", "open cart", etc.)
    const fastNav = matchFastVoiceNavigation(cmd);
    if (fastNav) {
      executeAppAction(fastNav.action);
      await wakeGenie.speak(fastNav.speech, "STANDBY", "SPEAKING");
      return;
    }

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
        signal: controller.signal,
        body: JSON.stringify({
          stream: false,
          hinglish,
          messages: [{ role: "user", content: cmd }],
        }),
      });
      if (reqId !== requestIdRef.current) return;

      const json = await res.json();
      if (reqId !== requestIdRef.current) return;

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
      if (reply && reqId === requestIdRef.current) {
        const nextState: AssistantState = json.preview
          ? "AWAITING_CONFIRMATION"
          : "STANDBY";
        await wakeGenie.speak(reply, nextState, "SPEAKING");
      } else if (reqId === requestIdRef.current) {
        wakeGenie.setAssistantState("STANDBY");
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError" || reqId !== requestIdRef.current) {
        return;
      }
      setErrorMessage("Network error while contacting Twiggy Genie.");
      wakeGenie.setAssistantState("ERROR");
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
        } else {
          if (
            wakeGenie.supported &&
            !wakeGenie.micEnabled &&
            (typeof window === "undefined" ||
              window.sessionStorage.getItem("tg_mic_off") !== "1")
          ) {
            wakeGenie.setMicEnabled(true);
          }
          if (wakeGenie.state === "INITIALIZING") {
            wakeGenie.setAssistantState("STANDBY");
          }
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
      errorMessage?: string | null;
    }) => {
      if (details.lastReply !== undefined) setLastReply(details.lastReply);
      if (details.currentAction !== undefined) setCurrentAction(details.currentAction);
      if (details.toolSteps !== undefined) setToolSteps(details.toolSteps);
      if (details.errorMessage !== undefined) setErrorMessage(details.errorMessage);
    },
    []
  );

  const handleSetMicEnabled = useCallback(
    (enabled: boolean) => {
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem("tg_mic_off", enabled ? "0" : "1");
      }
      wakeGenie.setMicEnabled(enabled);
    },
    [wakeGenie]
  );

  const retryVoice = useCallback(() => {
    setErrorMessage(null);
    handleSetMicEnabled(true);
    wakeGenie.setAssistantState("STANDBY");
  }, [handleSetMicEnabled, wakeGenie]);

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
        isNativeBridge: wakeGenie.isNativeBridge,
        suspended: wakeGenie.suspended,
        state: wakeGenie.state,
        micEnabled: wakeGenie.micEnabled,
        muted: wakeGenie.muted,
        autoplayBlocked: wakeGenie.autoplayBlocked,
        liveTranscript: wakeGenie.liveTranscript,
        errorMessage,
        currentAction,
        locale,
        hinglish,
        setMicEnabled: handleSetMicEnabled,
        toggleMute: wakeGenie.toggleMute,
        stopSpeaking: () => wakeGenie.stopSpeaking("STANDBY"),
        triggerManualListen: wakeGenie.triggerManualListen,
        dismissToStandby: wakeGenie.dismissToStandby,
        unlockAudioAndWelcome,
        retryVoice,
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

      {/* Persistent Bottom Siri Orb across ALL pages until user says "stop" */}
      {authenticated &&
        pathname !== "/login" &&
        (wakeGenie.conversationMode ||
          wakeGenie.state === "WELCOME" ||
          wakeGenie.state === "WAKE_WORD_DETECTED" ||
          wakeGenie.state === "LISTENING" ||
          wakeGenie.state === "USER_INTERRUPTION_DETECTED" ||
          wakeGenie.state === "STOP_SPEAKING" ||
          wakeGenie.state === "PROCESSING" ||
          wakeGenie.state === "EXECUTING_TOOL" ||
          wakeGenie.state === "SPEAKING") && (
          <div className="pointer-events-none fixed inset-x-0 bottom-20 z-40 flex flex-col items-center justify-center gap-1.5 pb-1 md:bottom-6">
            <button
              type="button"
              onClick={() =>
                wakeGenie.state === "SPEAKING"
                  ? wakeGenie.stopSpeaking("LISTENING")
                  : wakeGenie.triggerManualListen()
              }
              aria-label="Twiggy Genie voice orb"
              className="pointer-events-auto focus-ring rounded-full transition-transform active:scale-95"
            >
              <SiriOrbGraphic active size="lg" />
            </button>

            <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-white/15 bg-[#0D0819]/90 px-3 py-1 shadow-[0_0_30px_rgba(34,211,238,0.22)] backdrop-blur-2xl">
              <div className="max-w-[210px] text-left sm:max-w-[280px]">
                <p className="truncate text-[11px] font-semibold text-[#F7F3FF]">
                  {wakeGenie.liveTranscript
                    ? `“${wakeGenie.liveTranscript}”`
                    : VOICE_STATE_LABELS[wakeGenie.state]}
                </p>
                {currentAction && (
                  <p className="truncate text-[10px] text-[#2EE6A6]">
                    {currentAction}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={wakeGenie.dismissToStandby}
                className="focus-ring rounded-full border border-[#FF3D81]/45 bg-[#FF3D81]/15 px-2.5 py-0.5 text-[10px] font-bold text-[#FF3D81] hover:bg-[#FF3D81]/25"
                title="Stop voice assistant"
              >
                Stop
              </button>
            </div>
          </div>
        )}

      {/* Collapsible Standby / Privacy / Autoplay Drawer on non-chat pages (docked to right edge with arrow toggle) */}
      {authenticated && pathname !== "/login" && pathname !== "/chat" && (
        <div className="fixed bottom-16 right-0 z-40 flex flex-col items-end gap-2 md:bottom-4">
          {wakeGenie.autoplayBlocked && (
            <button
              type="button"
              onClick={unlockAudioAndWelcome}
              className="mr-3 rounded-full border border-[#FF6B2C]/45 bg-[#0D0819]/95 px-3.5 py-1.5 text-xs font-semibold text-[#FF6B2C] shadow-lg backdrop-blur-xl hover:bg-[#FF6B2C]/15"
            >
              Tap to enable voice greeting
            </button>
          )}

          {drawerOpen && showPrivacyInfo && (
            <div className="mr-3 w-64 rounded-2xl border border-white/15 bg-[#0D0819]/95 p-3 text-[11px] leading-relaxed text-[#F7F3FF]/80 shadow-xl backdrop-blur-xl">
              <p className="font-semibold text-[#2EE6A6]">Microphone & Privacy</p>
              <p className="mt-1">
                Mic is used only for voice commands and “Hey Twiggy Genie” while this tab
                is active. Raw audio is never stored. Turning Mic Off stops capture
                immediately.
              </p>
            </div>
          )}

          <div className="flex items-center">
            <button
              type="button"
              onClick={() => setDrawerOpen((v) => !v)}
              aria-label={drawerOpen ? "Close voice controls" : "Open voice controls"}
              title={drawerOpen ? "Hide voice bar" : "Show voice controls"}
              className="focus-ring flex h-10 w-7 items-center justify-center rounded-l-full border border-r-0 border-white/20 bg-[#0D0819]/92 text-sm font-bold text-[#F7F3FF] shadow-lg backdrop-blur-2xl hover:bg-white/10"
            >
              {drawerOpen ? "›" : "‹"}
            </button>

            {drawerOpen && (
              <div className="mr-2 flex items-center gap-1.5 rounded-full border border-white/15 bg-[#0D0819]/92 p-1.5 shadow-xl backdrop-blur-2xl">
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
                  onClick={() => handleSetMicEnabled(!wakeGenie.micEnabled)}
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
            )}
          </div>
        </div>
      )}
    </VoiceGenieContext.Provider>
  );
}
