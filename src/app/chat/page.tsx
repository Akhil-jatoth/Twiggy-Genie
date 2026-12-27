"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  CartPanelContent,
  MobileCartSheet,
  type CartData,
} from "@/components/CartPanel";
import { DishCard, type DishCardData } from "@/components/DishCard";
import { ChatMarkdown } from "@/components/ChatMarkdown";
import { GlassCard } from "@/components/GlassCard";
import { PriceAlertModal } from "@/components/PriceAlertModal";
import { SiriOrbGraphic } from "@/components/SiriOrb";
import { useToast } from "@/components/ToastProvider";
import { useVoiceGenie } from "@/components/VoiceGenieProvider";
import type { AppAction } from "@/lib/appActions";

interface ToolStep {
  tool: string;
  ok: boolean;
  summary: string;
  errorCode?: string;
}

interface PreviewData {
  confirmationId: string;
  restaurantName: string;
  totalAmount: number;
  etaMinutes: number;
  requiresSecondConfirm: boolean;
  secondConfirmMessage: string | null;
  status: string;
  deliveryAddress: string;
  items: Array<{
    dishId: string;
    name: string;
    quantity: number;
    lineTotal: number;
  }>;
}

interface UsualOrderData {
  orderCount: number;
  restaurantId: string;
  restaurantName: string;
  totalAmount: number;
  signatureLabel: string;
}

interface ChatItem {
  id: string;
  role: "user" | "assistant";
  content: string;
  toolSteps?: ToolStep[];
  dishCards?: DishCardData[];
  preview?: PreviewData | null;
  orderId?: string | null;
  error?: string | null;
}

const SUGGESTION_CHIPS = [
  "Order something spicy under 300 in 30 minutes",
  "Suggest a gym diet plan for my profile",
  "Get me a light jain lunch",
  "A dessert under 150",
];

const CUISINE_QUICK_PROMPTS = [
  { label: "Biryani", prompt: "Show best biryani options under ₹350" },
  { label: "South Indian", prompt: "Find top-rated South Indian dishes" },
  { label: "North Indian", prompt: "Find North Indian dinner options" },
  { label: "Chinese", prompt: "Show Chinese dishes matching my diet" },
  { label: "Healthy", prompt: "Suggest healthy high-protein options" },
  { label: "Desserts", prompt: "Show desserts under ₹200" },
];

interface ProfileSummary {
  name?: string;
  city?: string;
  address?: string;
  diet?: string;
  allergens?: string[];
  defaultBudget?: number | null;
}

interface RecentOrderSummary {
  id: string;
  restaurantName: string;
  totalAmount: number;
  status: string;
}

export default function ChatPage() {
  const router = useRouter();
  const { pushToast } = useToast();
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [cart, setCart] = useState<CartData | null>(null);
  const [cartLoading, setCartLoading] = useState(true);
  const [cartBusy, setCartBusy] = useState(false);
  const [addingDishId, setAddingDishId] = useState<string | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "error" | "ok";
    text: string;
    switchAction?: { dish: DishCardData; quantity: number };
  } | null>(null);
  const [activePreview, setActivePreview] = useState<PreviewData | null>(null);
  const [usual, setUsual] = useState<UsualOrderData | null>(null);
  const [profile, setProfile] = useState<ProfileSummary | null>(null);
  const [recentOrders, setRecentOrders] = useState<RecentOrderSummary[]>([]);
  const [alertDish, setAlertDish] = useState<DishCardData | null>(null);
  const sendMessageRef = useRef<(text: string) => Promise<void>>(async () => {});
  const chatAbortRef = useRef<AbortController | null>(null);
  const chatRequestIdRef = useRef(0);
  const endRef = useRef<HTMLDivElement>(null);

  const {
    supported: wakeSupported,
    state: voiceState,
    micEnabled,
    hinglish,
    setHinglish,
    setMicEnabled,
    triggerManualListen,
    dismissToStandby,
    setAssistantState,
    setHudDetails,
    speakReply,
    executeAppAction,
    registerChatHandlers,
  } = useVoiceGenie();

  const loadUsual = useCallback(async () => {
    try {
      const res = await fetch("/api/orders/usual", { credentials: "include" });
      if (res.ok) {
        const json = await res.json();
        setUsual(json.usual ?? null);
      }
    } catch {
      // optional bonus feature
    }
  }, []);

  const loadCart = useCallback(async () => {
    try {
      const res = await fetch("/api/cart", { credentials: "include" });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (res.ok) {
        const json = await res.json();
        setCart(json.cart);
      }
    } finally {
      setCartLoading(false);
    }
  }, [router]);

  const loadSidebarData = useCallback(async () => {
    try {
      const [profRes, ordRes] = await Promise.all([
        fetch("/api/profile", { credentials: "include" }),
        fetch("/api/orders", { credentials: "include" }),
      ]);
      if (profRes.ok) {
        setProfile((await profRes.json()).profile ?? null);
      }
      if (ordRes.ok) {
        const list = ((await ordRes.json()).orders || []) as RecentOrderSummary[];
        setRecentOrders(list.slice(0, 3));
      }
    } catch {
      // ignore non-critical sidebar metadata
    }
  }, []);

  useEffect(() => {
    void loadCart();
    void loadUsual();
    void loadSidebarData();
  }, [loadCart, loadUsual, loadSidebarData]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (cart) {
      window.dispatchEvent(
        new CustomEvent("tg-cart-updated", {
          detail: { itemCount: cart.itemCount, subtotal: cart.subtotal },
        })
      );
    }
  }, [cart]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("cart") === "1") {
      setSheetOpen(true);
      window.history.replaceState(null, "", "/chat");
    }
    const onOpenCart = () => setSheetOpen(true);
    window.addEventListener("tg-open-cart", onOpenCart);
    const w = window as unknown as { __twiggyHandleBack?: () => boolean };
    w.__twiggyHandleBack = () => {
      if (sheetOpen) {
        setSheetOpen(false);
        return true;
      }
      if (activePreview) {
        setActivePreview(null);
        return true;
      }
      return false;
    };
    return () => {
      window.removeEventListener("tg-open-cart", onOpenCart);
      delete w.__twiggyHandleBack;
    };
  }, [sheetOpen, activePreview]);

  useEffect(() => {
    registerChatHandlers({
      sendCommand: async (text) => {
        await sendMessageRef.current(text);
      },
      abortCurrent: () => {
        chatRequestIdRef.current += 1;
        chatAbortRef.current?.abort();
        chatAbortRef.current = null;
        setSending(false);
      },
      setCartOpen: setSheetOpen,
      clearChat: () => {
        chatRequestIdRef.current += 1;
        chatAbortRef.current?.abort();
        chatAbortRef.current = null;
        setSending(false);
        setMessages([]);
        setActivePreview(null);
      },
    });
    return () => registerChatHandlers(null);
  }, [registerChatHandlers]);

  const toggleVoice = () => {
    if (voiceState === "LISTENING" || voiceState === "WAKE_WORD_DETECTED") {
      dismissToStandby();
      return;
    }
    triggerManualListen();
  };

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending]);

  const sendMessage = async (
    text: string,
    opts?: { explicitAction?: "confirm_order" | "confirm_high_value"; confirmationId?: string }
  ) => {
    const clean = text.trim();
    if (!clean) return;

    // Abort any obsolete in-flight AI generation before starting the new turn
    const reqId = ++chatRequestIdRef.current;
    chatAbortRef.current?.abort();
    const controller = new AbortController();
    chatAbortRef.current = controller;

    setNotice(null);
    setInput("");
    setSending(true);
    setHudDetails({ errorMessage: null });
    setAssistantState("PROCESSING");

    const userMsg: ChatItem = {
      id: `u_${Date.now()}`,
      role: "user",
      content: clean,
    };
    const assistantId = `a_${Date.now() + 1}`;
    const placeholder: ChatItem = {
      id: assistantId,
      role: "assistant",
      content: "",
      toolSteps: [],
      dishCards: [],
      preview: null,
      orderId: null,
    };

    const historyForApi = [...messages, userMsg].map((m) => ({
      role: m.role,
      content: m.content,
      previewConfirmationId: m.preview?.confirmationId ?? null,
      requiresSecondConfirm: m.preview?.requiresSecondConfirm ?? false,
    }));

    setMessages((prev) => [...prev, userMsg, placeholder]);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        signal: controller.signal,
        body: JSON.stringify({
          messages: historyForApi,
          stream: true,
          hinglish,
          explicitAction: opts?.explicitAction ?? null,
          confirmationId: opts?.confirmationId,
        }),
      });
      if (reqId !== chatRequestIdRef.current) return;

      if (res.status === 401) {
        router.push("/login");
        return;
      }

      if (!res.ok || !res.body) {
        const errJson = await res.json().catch(() => null);
        const msg = errJson?.error?.message || "Failed to contact Genie.";
        setAssistantState("ERROR");
        setHudDetails({ errorMessage: msg });
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, error: msg } : m))
        );
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done || reqId !== chatRequestIdRef.current) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (reqId !== chatRequestIdRef.current) break;
          if (!line.trim()) continue;
          let event: { type: string; data: Record<string, unknown> };
          try {
            event = JSON.parse(line);
          } catch {
            continue;
          }

          if (event.type === "text_delta") {
            const delta = String(event.data.delta || "");
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId ? { ...m, content: m.content + delta } : m
              )
            );
          } else if (event.type === "ui_action") {
            executeAppAction(event.data as unknown as AppAction);
          } else if (event.type === "tool_start") {
            setAssistantState("EXECUTING_TOOL");
          } else if (event.type === "tool_end") {
            const step: ToolStep = {
              tool: String(event.data.tool || "tool"),
              ok: Boolean(event.data.ok),
              summary: String(event.data.summary || ""),
              ...(event.data.errorCode
                ? { errorCode: String(event.data.errorCode) }
                : {}),
            };
            if (event.data.cart) {
              setCart(event.data.cart as CartData);
            }
            if ((step.tool === "add_to_cart" || step.tool === "remove_from_cart") && step.ok) {
              setActivePreview(null);
              setMessages((prev) =>
                prev.map((m) => (m.preview ? { ...m, preview: null } : m))
              );
            }
            if (step.tool === "update_profile" && step.ok) {
              void loadSidebarData();
              if (typeof window !== "undefined") {
                window.dispatchEvent(new Event("tg-profile-updated"));
              }
            }
            if (event.data.preview) {
              const p = event.data.preview as PreviewData;
              setActivePreview(p);
              setMessages((prev) =>
                prev.map((m) =>
                  m.id !== assistantId && m.preview ? { ...m, preview: null } : m
                )
              );
            }
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id !== assistantId) return m;
                const nextSteps = [...(m.toolSteps || []), step];
                setHudDetails({ toolSteps: nextSteps });
                return { ...m, toolSteps: nextSteps };
              })
            );
          } else if (event.type === "done") {
            const d = event.data;
            const preview = (d.preview as PreviewData | null) ?? null;
            const order = (d.order as { id?: string } | null) ?? null;
            if (d.cart) setCart(d.cart as CartData);
            if (preview) setActivePreview(preview);
            if (order?.id) {
              setActivePreview(null);
              void loadCart();
            }
            const replyText = String(d.reply || "");
            if (replyText) {
              void speakReply(replyText, Boolean(preview));
            } else {
              setAssistantState("STANDBY");
            }
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? {
                      ...m,
                      content: replyText || m.content,
                      dishCards: (d.dishCards as DishCardData[]) || [],
                      preview,
                      orderId: order?.id ?? null,
                    }
                  : m
              )
            );
          } else if (event.type === "error") {
            const msg = String(event.data.message || "Error");
            setAssistantState("ERROR");
            setHudDetails({ errorMessage: msg });
            setMessages((prev) =>
              prev.map((m) =>
                m.id === assistantId
                  ? { ...m, error: msg }
                  : m
              )
            );
          }
        }
      }
    } catch (err) {
      if ((err as { name?: string })?.name === "AbortError" || reqId !== chatRequestIdRef.current) {
        return;
      }
      const msg = "Connection lost. Please try again.";
      setAssistantState("ERROR");
      setHudDetails({ errorMessage: msg });
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, error: msg }
            : m
        )
      );
    } finally {
      if (reqId === chatRequestIdRef.current) {
        setSending(false);
      }
    }
  };

  sendMessageRef.current = sendMessage;

  const handleAddDish = async (
    dish: DishCardData,
    quantity = 1,
    replaceCart = false
  ) => {
    setNotice(null);
    setAddingDishId(dish.id);
    try {
      const res = await fetch("/api/cart/items", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ dishId: dish.id, quantity, replaceCart }),
      });
      const json = await res.json();
      if (!res.ok) {
        if (json?.error?.code === "DIFFERENT_RESTAURANT") {
          setNotice({
            tone: "error",
            text: `Your cart has items from another restaurant. Switch to ${dish.restaurantName} and add ${quantity}× ${dish.name}?`,
            switchAction: { dish, quantity },
          });
          return;
        }
        setNotice({
          tone: "error",
          text: json?.error?.message || "Could not add dish.",
        });
        pushToast({
          tone: "error",
          title: "Could not add dish",
          description: json?.error?.message || "Blocked by safety guardrails.",
        });
        return;
      }
      setCart(json.cart);
      setActivePreview(null);
      setMessages((prev) => prev.map((m) => (m.preview ? { ...m, preview: null } : m)));
      const okMsg = `Added ${quantity}× ${dish.name} to cart.`;
      setNotice({ tone: "ok", text: okMsg });
      pushToast({
        tone: "ok",
        title: "Added to Cart",
        description: `${quantity}× ${dish.name} · ₹${dish.price * quantity}`,
      });
    } finally {
      setAddingDishId(null);
    }
  };

  const handleSaveAlert = async (dish: DishCardData, targetPrice: number) => {
    setNotice(null);
    const res = await fetch("/api/favorites", {
      method: "POST",
      headers: { "content-type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ dishId: dish.id, targetPrice }),
    });
    const json = await res.json();
    if (!res.ok) {
      const errMsg = json?.error?.message || "Could not save price alert.";
      setNotice({ tone: "error", text: errMsg });
      pushToast({ tone: "error", title: "Alert failed", description: errMsg });
      return;
    }
    const okMsg = json.emailSent
      ? `Saved ${dish.name} — price (₹${dish.price}) is already ≤ ₹${targetPrice}, alert email sent!`
      : `Saved ${dish.name} to Alerts! We'll email you if it drops to ₹${targetPrice}.`;
    setNotice({ tone: "ok", text: okMsg });
    pushToast({
      tone: "ok",
      title: json.emailSent ? "Price Alert Email Sent!" : "Price Alert Saved",
      description: okMsg,
      href: "/favorites",
      hrefLabel: "Manage Alerts →",
    });
  };

  const handleUpdateQty = async (dishId: string, quantity: number) => {
    setNotice(null);
    setCartBusy(true);
    try {
      const res = await fetch(`/api/cart/items/${encodeURIComponent(dishId)}`, {
        method: quantity <= 0 ? "DELETE" : "PATCH",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: quantity <= 0 ? undefined : JSON.stringify({ quantity }),
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({
          tone: "error",
          text: json?.error?.message || "Could not update cart.",
        });
        return;
      }
      setCart(json.cart);
      setActivePreview(null);
      setMessages((prev) => prev.map((m) => (m.preview ? { ...m, preview: null } : m)));
    } finally {
      setCartBusy(false);
    }
  };


  const handleClearCart = async () => {
    setCartBusy(true);
    try {
      const res = await fetch("/api/cart", {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        setCart((await res.json()).cart);
        setActivePreview(null);
        setMessages((prev) => prev.map((m) => (m.preview ? { ...m, preview: null } : m)));
      }
    } finally {
      setCartBusy(false);
    }
  };


  const handlePreviewCart = async () => {
    setNotice(null);
    setCartBusy(true);
    try {
      const res = await fetch("/api/orders/preview", {
        method: "POST",
        credentials: "include",
      });
      const json = await res.json();
      if (!res.ok) {
        setNotice({
          tone: "error",
          text: json?.error?.message || "Could not preview order.",
        });
        return;
      }
      const p = json.preview as PreviewData;
      setActivePreview(p);
      setSheetOpen(false);
      setMessages((prev) => [
        ...prev.map((m) => (m.preview ? { ...m, preview: null } : m)),
        {
          id: `prev_${Date.now()}`,
          role: "assistant",
          content: p.requiresSecondConfirm
            ? `Your cart preview is ready for ₹${p.totalAmount}. Because this is above ₹2,000, a second separate confirmation is required before placing.`
            : `Your cart preview is ready for ₹${p.totalAmount} (ETA ${p.etaMinutes} min). Review below and click Confirm order when ready.`,
          preview: p,
        },
      ]);
    } finally {
      setCartBusy(false);
    }
  };


  const handleDirectConfirm = async (preview: PreviewData) => {
    setNotice(null);
    setCartBusy(true);
    try {
      if (preview.requiresSecondConfirm && preview.status === "AWAITING_SECOND_CONFIRM") {
        const res = await fetch("/api/orders/confirm-high-value", {
          method: "POST",
          headers: { "content-type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ confirmationId: preview.confirmationId }),
        });
        const json = await res.json();
        if (!res.ok) {
          setNotice({
            tone: "error",
            text: json?.error?.message || "Could not approve high-value order.",
          });
          return;
        }
        const updated: PreviewData = { ...preview, status: "CONFIRMED" };
        setActivePreview(updated);
        setMessages((prev) =>
          prev.map((m) =>
            m.preview?.confirmationId === preview.confirmationId
              ? { ...m, preview: updated }
              : m
          )
        );
        setNotice({
          tone: "ok",
          text: "High-value order approved! Click Confirm order to place it.",
        });
        return;
      }

      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ confirmationId: preview.confirmationId }),
      });
      const json = await res.json();
      if (!res.ok) {
        const code = json?.error?.code;
        if (code === "CONFIRMATION_CANCELLED" || code === "CONFIRMATION_EXPIRED" || code === "CART_CHANGED") {
          setActivePreview(null);
          setMessages((prev) =>
            prev.map((m) =>
              m.preview?.confirmationId === preview.confirmationId
                ? { ...m, preview: null }
                : m
            )
          );
          setNotice({
            tone: "error",
            text: "Your cart changed after that preview. Click 'Preview & checkout' in your Live Cart to confirm the updated order.",
          });
          return;
        }
        setNotice({
          tone: "error",
          text: json?.error?.message || "Order placement failed.",
        });
        return;
      }
      const orderId = json.order.id as string;
      setActivePreview(null);
      await loadCart();
      router.push(`/orders/${orderId}`);
    } finally {
      setCartBusy(false);
    }
  };


  return (
    <main className="mx-auto max-w-7xl px-4 pb-24 pt-6 sm:px-6 lg:pb-8">
      <div className="grid gap-5 lg:grid-cols-[1fr_330px] xl:grid-cols-[270px_1fr_330px]">
        {/* Left Sidebar (Desktop XL): Guardrails, Cuisines & Recent Orders */}
        <aside className="hidden space-y-4 xl:block">
          <GlassCard className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#2EE6A6]">
                Active Guardrails
              </p>
              <Link
                href="/profile"
                className="focus-ring rounded text-xs font-semibold text-[#FF6B2C] hover:underline"
              >
                Edit
              </Link>
            </div>
            {profile ? (
              <div className="mt-3 space-y-2 text-xs">
                <div className="flex justify-between text-[#F7F3FF]/80">
                  <span className="text-[#F7F3FF]/55">City</span>
                  <span className="font-semibold text-[#F7F3FF]">{profile.city}</span>
                </div>
                <div className="flex justify-between text-[#F7F3FF]/80">
                  <span className="text-[#F7F3FF]/55">Diet</span>
                  <span className="rounded-full bg-[#2EE6A6]/15 px-2 py-0.5 text-[11px] font-bold uppercase text-[#2EE6A6]">
                    {profile.diet}
                  </span>
                </div>
                <div className="flex justify-between text-[#F7F3FF]/80">
                  <span className="text-[#F7F3FF]/55">Budget</span>
                  <span className="font-semibold text-[#FF6B2C]">
                    {profile.defaultBudget ? `₹${profile.defaultBudget}` : "No limit"}
                  </span>
                </div>
                <div className="pt-1">
                  <span className="block text-[#F7F3FF]/55">Blocked allergens</span>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {profile.allergens && profile.allergens.length > 0 ? (
                      profile.allergens.map((a) => (
                        <span
                          key={a}
                          className="rounded-full bg-[#FF3D81]/18 px-2 py-0.5 text-[10px] font-semibold capitalize text-[#FF3D81]"
                        >
                          ✕ {a.replace("_", " ")}
                        </span>
                      ))
                    ) : (
                      <span className="text-[11px] text-[#F7F3FF]/45">None set</span>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-xs text-[#F7F3FF]/55">Loading profile…</p>
            )}
          </GlassCard>

          <GlassCard className="p-4">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#FF6B2C]">
              Quick Cuisines
            </p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {CUISINE_QUICK_PROMPTS.map((c) => (
                <button
                  key={c.label}
                  type="button"
                  disabled={sending}
                  onClick={() => void sendMessage(c.prompt)}
                  className="focus-ring rounded-full border border-white/12 bg-white/5 px-3 py-1 text-xs font-medium text-[#F7F3FF]/85 transition hover:border-[#FF6B2C]/60 hover:bg-[#FF6B2C]/15 disabled:opacity-50"
                >
                  {c.label}
                </button>
              ))}
            </div>
          </GlassCard>

          <GlassCard className="p-4">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#F7F3FF]/70">
                Recent Orders
              </p>
              <Link
                href="/orders"
                className="focus-ring rounded text-xs text-[#F7F3FF]/60 hover:text-white"
              >
                View all →
              </Link>
            </div>
            {recentOrders.length === 0 ? (
              <p className="mt-2.5 text-xs text-[#F7F3FF]/45">
                No past orders yet.
              </p>
            ) : (
              <ul className="mt-2.5 space-y-2">
                {recentOrders.map((ord) => (
                  <li key={ord.id}>
                    <Link
                      href={`/orders/${ord.id}`}
                      className="focus-ring block rounded-xl border border-white/10 bg-white/4 p-2.5 transition hover:border-[#2EE6A6]/40"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate font-semibold text-[#F7F3FF]">
                          {ord.restaurantName}
                        </span>
                        <span className="font-bold text-[#2EE6A6]">
                          ₹{ord.totalAmount}
                        </span>
                      </div>
                      <span className="mt-0.5 block text-[10px] uppercase tracking-wider text-[#F7F3FF]/50">
                        {ord.status.replace(/_/g, " ")}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </GlassCard>
        </aside>

        {/* Chat Column */}
        <section className="glass-panel flex h-[calc(100vh-7.5rem)] min-w-0 flex-col rounded-3xl p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-3">
            <div>
              <h1 className="font-display text-xl font-bold text-[#F7F3FF]">
                Twiggy Genie
              </h1>
              <p className="text-xs text-[#F7F3FF]/60">
                {profile?.city
                  ? `${profile.city} · ${profile.diet?.toUpperCase()} guardrails active`
                  : "Powered by Groq + MCP · Every order verified in server code"}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMessages([]);
                    setActivePreview(null);
                    setNotice(null);
                  }}
                  className="focus-ring rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-medium text-[#F7F3FF]/75 hover:bg-white/10 hover:text-white"
                >
                  New chat
                </button>
              )}
              {wakeSupported && (
                <button
                  type="button"
                  onClick={() =>
                    micEnabled ? triggerManualListen() : setMicEnabled(true)
                  }
                  aria-pressed={micEnabled}
                  title="Hands-free voice mode: say 'Hey Twiggy Genie'"
                  className={`focus-ring inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    voiceState === "LISTENING"
                      ? "animate-pulse border-[#2EE6A6] bg-[#2EE6A6]/20 text-[#2EE6A6]"
                      : micEnabled
                        ? "border-[#FF6B2C]/60 bg-[#FF6B2C]/20 text-[#FF6B2C]"
                        : "border-white/15 bg-white/5 text-[#F7F3FF]/75 hover:text-white"
                  }`}
                >
                  <SiriOrbGraphic active={micEnabled} size="sm" />
                  <span>
                    {!micEnabled
                      ? "AI Voice Off"
                      : voiceState === "LISTENING"
                        ? "Listening…"
                        : voiceState === "SPEAKING"
                          ? "Speaking…"
                          : 'Say "Hey Twiggy Genie"'}
                  </span>
                </button>
              )}
              {wakeSupported && (
                <button
                  type="button"
                  onClick={() => {
                    if (micEnabled) {
                      dismissToStandby();
                      setMicEnabled(false);
                    } else {
                      setMicEnabled(true);
                    }
                  }}
                  aria-pressed={micEnabled}
                  title={micEnabled ? "Turn off voice AI" : "Turn on voice AI"}
                  className={`focus-ring inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition ${
                    micEnabled
                      ? "border-[#2EE6A6]/45 bg-[#2EE6A6]/15 text-[#2EE6A6] hover:bg-[#FF3D81]/15 hover:border-[#FF3D81]/45 hover:text-[#FF3D81]"
                      : "border-[#FF3D81]/45 bg-[#FF3D81]/15 text-[#FF3D81] hover:border-[#2EE6A6]/45 hover:bg-[#2EE6A6]/15 hover:text-[#2EE6A6]"
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      micEnabled ? "bg-[#2EE6A6]" : "bg-[#FF3D81]"
                    }`}
                  />
                  <span>{micEnabled ? "AI On" : "AI Off"}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setHinglish(!hinglish)}
                aria-pressed={hinglish}
                className={`focus-ring rounded-full border px-3 py-1 text-xs font-semibold transition ${
                  hinglish
                    ? "border-[#FF3D81]/60 bg-[#FF3D81]/20 text-[#FF3D81]"
                    : "border-white/15 bg-white/5 text-[#F7F3FF]/70 hover:text-white"
                }`}
              >
                {hinglish ? "Hinglish ON" : "Hinglish"}
              </button>
              {activePreview && (
                <span className="rounded-full border border-[#FF6B2C]/40 bg-[#FF6B2C]/15 px-3 py-1 text-xs font-semibold text-[#FF6B2C]">
                  Preview active · ₹{activePreview.totalAmount}
                </span>
              )}
            </div>
          </div>

          {notice && (
            <div
              role="status"
              className={`mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3.5 py-2 text-xs ${
                notice.tone === "error"
                  ? "border-[#FF3D81]/40 bg-[#FF3D81]/12 text-[#FF3D81]"
                  : "border-[#2EE6A6]/35 bg-[#2EE6A6]/10 text-[#2EE6A6]"
              }`}
            >
              <span>{notice.text}</span>
              {notice.switchAction && (
                <button
                  type="button"
                  onClick={() =>
                    void handleAddDish(
                      notice.switchAction!.dish,
                      notice.switchAction!.quantity,
                      true
                    )
                  }
                  className="btn-primary focus-ring shrink-0 rounded-lg px-3 py-1 text-[11px]"
                >
                  Switch &amp; Add
                </button>
              )}
            </div>
          )}

          {/* Messages */}
          <div className="no-scrollbar flex-1 space-y-4 overflow-y-auto pr-1">
            {messages.length === 0 && (
              <div className="py-10 text-center">
                <p className="font-display text-xl font-bold text-[#F7F3FF]">
                  What are you craving today?
                </p>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-[#F7F3FF]/60">
                  Tell me your mood, spice level, budget, or time limit. I&apos;ll automatically respect your diet and allergens.
                </p>
                {usual && (
                  <button
                    type="button"
                    onClick={() =>
                      void sendMessage(
                        hinglish
                          ? `Mera usual order kar do: ${usual.signatureLabel} from ${usual.restaurantName}`
                          : `Order my usual: ${usual.signatureLabel} from ${usual.restaurantName}`
                      )
                    }
                    className="focus-ring mx-auto mt-5 flex max-w-md items-center justify-between gap-4 rounded-2xl border border-[#2EE6A6]/35 bg-[#2EE6A6]/10 px-4 py-3 text-left transition hover:bg-[#2EE6A6]/16"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#2EE6A6]">
                        Your usual · ordered {usual.orderCount}×
                      </p>
                      <p className="truncate text-sm font-semibold text-[#F7F3FF]">
                        {usual.signatureLabel}
                      </p>
                      <p className="truncate text-xs text-[#F7F3FF]/60">
                        {usual.restaurantName}
                      </p>
                    </div>
                    <span className="shrink-0 font-display text-sm font-bold text-[#2EE6A6]">
                      ₹{usual.totalAmount}
                    </span>
                  </button>
                )}
                <div className="mt-6 flex flex-wrap justify-center gap-2">
                  {SUGGESTION_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => void sendMessage(chip)}
                      className="focus-ring rounded-full border border-white/15 bg-white/6 px-4 py-2 text-xs font-medium text-[#F7F3FF]/85 transition hover:border-[#FF6B2C]/60 hover:bg-[#FF6B2C]/15"
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`min-w-0 max-w-full rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === "user"
                      ? "max-w-[85%] bg-gradient-to-br from-[#FF6B2C]/90 to-[#FF3D81]/85 font-medium text-[#0B0714]"
                      : "w-full border border-white/12 bg-white/6 text-[#F7F3FF]"
                  }`}
                >
                  {m.error ? (
                    <p className="text-[#FF3D81]">{m.error}</p>
                  ) : m.content ? (
                    m.role === "assistant" ? (
                      <ChatMarkdown content={m.content} />
                    ) : (
                      <p className="whitespace-pre-wrap">{m.content}</p>
                    )
                  ) : (
                    sending && (
                      <span className="inline-flex items-center gap-2 text-xs text-[#F7F3FF]/60">
                        <span className="h-2 w-2 animate-pulse rounded-full bg-[#FF6B2C]" />
                        Thinking…
                      </span>
                    )
                  )}
                </div>

                {m.dishCards && m.dishCards.length > 0 && (
                  <div className="mt-3 grid w-full gap-2.5 sm:grid-cols-2">
                    {m.dishCards.slice(0, 6).map((dish) => (
                      <DishCard
                        key={dish.id}
                        dish={dish}
                        onAdd={(d, qty) => void handleAddDish(d, qty)}
                        onOpenAlert={(d) => setAlertDish(d)}
                        adding={addingDishId === dish.id}
                      />
                    ))}
                  </div>
                )}

                {m.preview && (
                  <GlassCard className="mt-3 w-full max-w-md border-[#FF6B2C]/35 p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-sm font-bold text-[#F7F3FF]">
                        Order Preview · {m.preview.restaurantName}
                      </h3>
                      <span className="font-display text-base font-bold text-[#2EE6A6]">
                        ₹{m.preview.totalAmount}
                      </span>
                    </div>
                    <ul className="mt-2 space-y-1 text-xs text-[#F7F3FF]/80">
                      {m.preview.items.map((it) => (
                        <li key={it.dishId} className="flex justify-between">
                          <span>
                            {it.quantity}× {it.name}
                          </span>
                          <span>₹{it.lineTotal}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 text-[11px] text-[#F7F3FF]/55">
                      ETA {m.preview.etaMinutes} min · {m.preview.deliveryAddress}
                    </p>
                    {m.preview.requiresSecondConfirm &&
                      m.preview.status === "AWAITING_SECOND_CONFIRM" && (
                        <p className="mt-2 rounded-lg bg-[#FF6B2C]/15 px-2.5 py-1.5 text-xs text-[#FF6B2C]">
                          Above ₹2,000: approve this high-value total first, then click Confirm order.
                        </p>
                      )}
                    <button
                      type="button"
                      disabled={cartBusy}
                      onClick={() => void handleDirectConfirm(m.preview!)}
                      className={`focus-ring mt-3 w-full rounded-xl py-2.5 text-xs font-bold ${
                        m.preview.requiresSecondConfirm &&
                        m.preview.status === "AWAITING_SECOND_CONFIRM"
                          ? "btn-primary"
                          : "btn-mint"
                      }`}
                    >
                      {cartBusy
                        ? "Processing…"
                        : m.preview.requiresSecondConfirm &&
                            m.preview.status === "AWAITING_SECOND_CONFIRM"
                          ? `Approve ₹${m.preview.totalAmount} (Step 1 of 2)`
                          : `Confirm order · ₹${m.preview.totalAmount}`}
                    </button>
                  </GlassCard>
                )}

                {m.orderId && (
                  <Link
                    href={`/orders/${m.orderId}`}
                    className="btn-mint focus-ring mt-3 inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs"
                  >
                    Track live order →
                  </Link>
                )}
              </div>
            ))}
            <div ref={endRef} />
          </div>

          {/* Composer */}
          <div className="mt-4 border-t border-white/10 pt-3">
            {messages.length > 0 && (
              <div className="no-scrollbar mb-2.5 flex gap-2 overflow-x-auto pb-1">
                {SUGGESTION_CHIPS.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void sendMessage(chip)}
                    className="focus-ring shrink-0 rounded-full border border-white/12 bg-white/5 px-3 py-1 text-[11px] text-[#F7F3FF]/75 hover:border-[#FF6B2C]/50 hover:text-white"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void sendMessage(input);
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={input}
                disabled={sending}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  hinglish
                    ? "Bolo… e.g. 'kuch spicy veg under 300 dikhao'"
                    : "Ask Genie… e.g. 'make it two' or 'swap for less spicy'"
                }
                aria-label="Message Twiggy Genie"
                className="focus-ring flex-1 rounded-2xl border border-white/15 bg-black/30 px-4 py-3 text-sm text-[#F7F3FF] placeholder:text-[#F7F3FF]/35 disabled:opacity-60"
              />
              {wakeSupported && (
                <button
                  type="button"
                  onClick={toggleVoice}
                  aria-label={
                    voiceState === "LISTENING"
                      ? "Stop listening"
                      : "Start voice command"
                  }
                  title={
                    voiceState === "LISTENING"
                      ? "Listening… tap to return to standby"
                      : "Tap to speak a command"
                  }
                  className={`focus-ring rounded-2xl border px-3.5 py-3 text-sm font-semibold transition ${
                    voiceState === "LISTENING" || voiceState === "WAKE_WORD_DETECTED"
                      ? "animate-pulse border-[#2EE6A6] bg-[#2EE6A6]/20 text-[#2EE6A6]"
                      : "border-white/15 bg-white/6 text-[#F7F3FF]/80 hover:border-[#FF6B2C]/60 hover:text-white"
                  }`}
                >
                  {voiceState === "LISTENING" ? "Stop" : "Mic"}
                </button>
              )}
              <button
                type="submit"
                disabled={sending || !input.trim()}
                className="btn-primary focus-ring rounded-2xl px-5 py-3 text-sm"
              >
                {sending ? "…" : "Send"}
              </button>
            </form>
          </div>
        </section>

        {/* Desktop Cart Sidebar */}
        <aside className="hidden lg:block">
          <div className="sticky top-24 space-y-4">
            <div className="glass-panel rounded-3xl p-5">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-[#F7F3FF]">
                  Live Cart
                </h2>
                {cart?.restaurant && (
                  <span className="rounded-full bg-white/8 px-2.5 py-0.5 text-[11px] text-[#F7F3FF]/75">
                    {cart.restaurant.distanceKm} km · ★ {cart.restaurant.rating.toFixed(1)}
                  </span>
                )}
              </div>
              <CartPanelContent
                cart={cart}
                loading={cartLoading}
                busy={cartBusy}
                onUpdateQty={(id, qty) => void handleUpdateQty(id, qty)}
                onClear={() => void handleClearCart()}
                onPreview={() => void handlePreviewCart()}
              />
            </div>

            <div className="glass-card rounded-2xl p-4 text-xs text-[#F7F3FF]/70">
              <p className="font-display text-xs font-bold text-[#2EE6A6]">
                Protected Checkout
              </p>
              <p className="mt-1 leading-relaxed">
                Every item is verified against your diet, allergens, and budget before preview and again before placing. Orders above ₹2,000 require two confirmations.
              </p>
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile Floating Cart Bar (sits cleanly above mobile bottom nav) */}
      <div className="fixed inset-x-0 bottom-14 z-30 border-t border-white/12 bg-[#0B0714]/92 px-4 py-2.5 backdrop-blur-xl md:bottom-0 lg:hidden">
        <button
          type="button"
          onClick={() => setSheetOpen(true)}
          className="btn-primary focus-ring flex w-full items-center justify-between rounded-2xl px-4 py-3 text-sm"
        >
          <span>
            View cart ({cart?.itemCount ?? 0} item
            {(cart?.itemCount ?? 0) === 1 ? "" : "s"})
          </span>
          <span>₹{cart?.subtotal ?? 0}</span>
        </button>
      </div>

      {/* Mobile Bottom Sheet Cart */}
      <MobileCartSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        cart={cart}
        loading={cartLoading}
        busy={cartBusy}
        onUpdateQty={(id, qty) => void handleUpdateQty(id, qty)}
        onClear={() => void handleClearCart()}
        onPreview={() => void handlePreviewCart()}
      />

      <PriceAlertModal
        dish={alertDish}
        onClose={() => setAlertDish(null)}
        onSave={handleSaveAlert}
      />

    </main>
  );
}
