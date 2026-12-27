import { describe, expect, it } from "vitest";
import {
  appActionSchema,
  describeAppAction,
  resolveScreenRoute,
} from "@/lib/appActions";
import {
  CommandDeduper,
  VOICE_STATE_LABELS,
  isAssistantOverlayActive,
  type AssistantState,
} from "@/lib/voiceState";

describe("Voice AI 10-State Machine & Typed App Action Registry", () => {
  it("defines all 10 required assistant states with overlay visibility rules", () => {
    const states: AssistantState[] = [
      "INITIALIZING",
      "WELCOME",
      "STANDBY",
      "WAKE_WORD_DETECTED",
      "LISTENING",
      "USER_INTERRUPTION_DETECTED",
      "STOP_SPEAKING",
      "PROCESSING",
      "EXECUTING_TOOL",
      "SPEAKING",
      "AWAITING_CONFIRMATION",
      "ERROR",
    ];

    for (const s of states) {
      expect(VOICE_STATE_LABELS[s]).toBeTruthy();
    }

    expect(isAssistantOverlayActive("INITIALIZING")).toBe(false);
    expect(isAssistantOverlayActive("WELCOME")).toBe(false);
    expect(isAssistantOverlayActive("STANDBY")).toBe(false);
    expect(isAssistantOverlayActive("WAKE_WORD_DETECTED")).toBe(true);
    expect(isAssistantOverlayActive("LISTENING")).toBe(true);
    expect(isAssistantOverlayActive("PROCESSING")).toBe(true);
    expect(isAssistantOverlayActive("EXECUTING_TOOL")).toBe(true);
    expect(isAssistantOverlayActive("SPEAKING")).toBe(true);
    expect(isAssistantOverlayActive("AWAITING_CONFIRMATION")).toBe(true);
    expect(isAssistantOverlayActive("ERROR")).toBe(true);
  });

  it("prevents duplicate speech recognition events within the cooldown window", () => {
    const deduper = new CommandDeduper(2500);
    expect(deduper.shouldAccept("Show me chicken biryani", 1000)).toBe(true);
    expect(deduper.shouldAccept("show me chicken biryani ", 2000)).toBe(false);
    expect(deduper.shouldAccept("show me chicken biryani", 4000)).toBe(true);
    expect(deduper.shouldAccept("   ", 4500)).toBe(false);
  });

  it("validates typed application actions and rejects arbitrary actions", () => {
    const nav = appActionSchema.parse({
      type: "navigate",
      screen: "tracking",
      orderId: "ord_123",
    });
    expect(nav.type).toBe("navigate");
    if (nav.type === "navigate") {
      expect(resolveScreenRoute(nav.screen, nav.orderId)).toBe("/orders/ord_123");
    }

    const cart = appActionSchema.parse({ type: "open_cart" });
    expect(describeAppAction(cart)).toBe("Opening live cart");

    const stop = appActionSchema.parse({ type: "stop_assistant" });
    expect(describeAppAction(stop)).toBe("Returning assistant to standby");

    expect(() =>
      appActionSchema.parse({ type: "eval_js", code: "alert(1)" })
    ).toThrow();
    expect(() =>
      appActionSchema.parse({ type: "navigate", screen: "admin_hack" })
    ).toThrow();
  });
});
