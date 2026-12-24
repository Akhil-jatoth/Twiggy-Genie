export interface ChatMessageLike {
  role: "user" | "assistant" | "system";
  content: string;
  previewConfirmationId?: string | null;
  requiresSecondConfirm?: boolean;
}

export type ExplicitUiAction = "confirm_order" | "confirm_high_value" | null;

const NEGATION_RE = /\b(no|nope|don'?t|do not|not yet|wait|stop|cancel|never|instead|change|swap|hold on|nahi|nah|mat|ruko|badlo)\b/i;

const AFFIRMATIVE_RE =
  /^\s*(yes|yep|yeah|yup|ok|okay|sure|confirm|confirmed|go ahead|proceed|place(\s+the)?\s+order|order\s+it|book\s+it|looks\s+good|do\s+it|haan|ha|theek\s+hai|pakka|chalega|kar\s+do|order\s+kar\s+do)\b/i;

const AFFIRMATIVE_PHRASE_RE =
  /\b(yes[,\s]+(please|confirm|place|go ahead|proceed|order)|confirm(\s+the)?\s+order|place(\s+the)?\s+order|go\s+ahead(\s+and)?\s+(order|place)|proceed(\s+to|\s+with)?\s+(order|checkout|placing)|order\s+kar\s+do|confirm\s+kar\s+do)\b/i;

const HIGH_VALUE_APPROVAL_RE =
  /\b(yes|confirm|approve|proceed|go ahead|place(\s+the)?\s+order|i\s+approve|still\s+order|okay|ok)\b/i;

/**
 * Checks whether the latest user message is an unambiguous approval to place
 * the order (rejecting negations, questions, and ambiguous messages).
 */
export function isExplicitOrderConfirmation(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (trimmed.endsWith("?")) return false;
  if (NEGATION_RE.test(trimmed)) return false;
  return AFFIRMATIVE_RE.test(trimmed) || AFFIRMATIVE_PHRASE_RE.test(trimmed);
}

/**
 * Checks whether the latest user message approves a high-value (> ₹2,000) order
 * after the warning was shown in a previous turn.
 */
export function isExplicitHighValueApproval(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.endsWith("?")) return false;
  if (NEGATION_RE.test(trimmed)) return false;
  return HIGH_VALUE_APPROVAL_RE.test(trimmed);
}

/**
 * Extracts an explicit rupee budget stated in the user message, e.g.
 * "under 300", "under ₹350", "below 150", "budget 500".
 */
export function extractExplicitBudget(text: string): number | null {
  const match = text.match(
    /\b(?:under|below|within|max|budget(?:\s+of)?|less\s+than|upto|up\s+to)\s*₹?\s*(\d{2,5})\b/i
  );
  if (!match) return null;
  const num = Number(match[1]);
  return Number.isFinite(num) && num > 0 ? num : null;
}

export interface PlaceOrderGateInput {
  confirmationId: string;
  confirmationCreatedAt: Date | null;
  turnStartedAt: Date;
  latestUserMessage: string;
  priorMessages: ChatMessageLike[];
  explicitAction?: ExplicitUiAction;
  requiresSecondConfirm?: boolean;
}

export interface PlaceOrderGateDecision {
  allowed: boolean;
  code?: "PREVIEW_NOT_SHOWN_IN_PRIOR_TURN" | "USER_CONFIRMATION_REQUIRED";
  reason?: string;
}

/**
 * Server-side enforcement of the rule:
 * "Show a cart preview and place the order only after the user says yes in a later message."
 */
export function evaluatePlaceOrderGate(
  input: PlaceOrderGateInput
): PlaceOrderGateDecision {
  const explicitApproved =
    input.explicitAction === "confirm_order" ||
    input.explicitAction === "confirm_high_value" ||
    isExplicitOrderConfirmation(input.latestUserMessage) ||
    (input.requiresSecondConfirm &&
      isExplicitHighValueApproval(input.latestUserMessage));

  if (!explicitApproved) {
    return {
      allowed: false,
      code: "USER_CONFIRMATION_REQUIRED",
      reason:
        "You cannot place the order yet. Show the cart preview first and wait for the user to explicitly say yes / confirm in a later message.",
    };
  }

  const createdBeforeThisTurn =
    input.confirmationCreatedAt !== null &&
    input.confirmationCreatedAt.getTime() < input.turnStartedAt.getTime();

  const referencedInPriorTurn = input.priorMessages.some(
    (m) =>
      m.role === "assistant" &&
      (m.previewConfirmationId === input.confirmationId ||
        m.content.includes(input.confirmationId))
  );

  if (!createdBeforeThisTurn && !referencedInPriorTurn) {
    return {
      allowed: false,
      code: "PREVIEW_NOT_SHOWN_IN_PRIOR_TURN",
      reason:
        "Cannot call preview_order and place_order in the same turn. Present the cart preview to the user and wait for them to say yes in a later message.",
    };
  }

  return { allowed: true };
}
