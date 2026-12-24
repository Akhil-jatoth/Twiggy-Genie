import type { OrderStatus } from "@/lib/constants";
import type { OrderDoc } from "@/db/types";

export const ACTIVE_ORDER_FLOW: Exclude<OrderStatus, "CANCELLED">[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export interface OrderTimelineStep {
  status: Exclude<OrderStatus, "CANCELLED">;
  reached: boolean;
  estimatedAt: string;
}

export interface ComputedOrderState {
  status: OrderStatus;
  elapsedMinutes: number;
  etaMinutes: number;
  remainingMinutes: number;
  progressPct: number;
  canCancel: boolean;
  steps: OrderTimelineStep[];
}

interface StageBounds {
  placedEndMs: number;
  acceptedEndMs: number;
  preparingEndMs: number;
  deliveryEndMs: number;
}

function getStageBounds(etaMinutes: number): StageBounds {
  const safeEta = Math.max(10, etaMinutes);
  const deliveryEndMs = safeEta * 60_000;
  // Proportional, realistic milestones derived solely from placedAt + etaMinutes
  const placedEndMs = Math.min(60_000, Math.round(deliveryEndMs * 0.08));
  const acceptedEndMs = Math.min(3 * 60_000, Math.round(deliveryEndMs * 0.2));
  const preparingEndMs = Math.round(deliveryEndMs * 0.65);

  return { placedEndMs, acceptedEndMs, preparingEndMs, deliveryEndMs };
}

/**
 * Pure serverless state calculator: derives the order status strictly from
 * placedAt, etaMinutes, cancelledAt, and current time — no background jobs needed.
 */
export function calculateOrderState(
  order: Pick<OrderDoc, "placedAt" | "etaMinutes" | "cancelledAt">,
  now: Date = new Date()
): ComputedOrderState {
  const placedMs = order.placedAt.getTime();
  const bounds = getStageBounds(order.etaMinutes);
  const elapsedMs = Math.max(0, now.getTime() - placedMs);
  const elapsedMinutes = Math.round((elapsedMs / 60_000) * 10) / 10;

  let status: OrderStatus;
  if (order.cancelledAt) {
    status = "CANCELLED";
  } else if (elapsedMs < bounds.placedEndMs) {
    status = "PLACED";
  } else if (elapsedMs < bounds.acceptedEndMs) {
    status = "ACCEPTED";
  } else if (elapsedMs < bounds.preparingEndMs) {
    status = "PREPARING";
  } else if (elapsedMs < bounds.deliveryEndMs) {
    status = "OUT_FOR_DELIVERY";
  } else {
    status = "DELIVERED";
  }

  const stageTimestamps: Record<Exclude<OrderStatus, "CANCELLED">, number> = {
    PLACED: placedMs,
    ACCEPTED: placedMs + bounds.placedEndMs,
    PREPARING: placedMs + bounds.acceptedEndMs,
    OUT_FOR_DELIVERY: placedMs + bounds.preparingEndMs,
    DELIVERED: placedMs + bounds.deliveryEndMs,
  };

  const currentIdx =
    status === "CANCELLED" ? -1 : ACTIVE_ORDER_FLOW.indexOf(status);

  const steps: OrderTimelineStep[] = ACTIVE_ORDER_FLOW.map((s, idx) => ({
    status: s,
    reached: status !== "CANCELLED" && idx <= currentIdx,
    estimatedAt: new Date(stageTimestamps[s]).toISOString(),
  }));

  const remainingMinutes =
    status === "DELIVERED" || status === "CANCELLED"
      ? 0
      : Math.max(0, Math.ceil((bounds.deliveryEndMs - elapsedMs) / 60_000));

  const progressPct =
    status === "CANCELLED"
      ? 0
      : status === "DELIVERED"
        ? 100
        : Math.min(99, Math.round((elapsedMs / bounds.deliveryEndMs) * 100));

  const canCancel =
    status === "PLACED" || status === "ACCEPTED" || status === "PREPARING";

  return {
    status,
    elapsedMinutes,
    etaMinutes: order.etaMinutes,
    remainingMinutes,
    progressPct,
    canCancel,
    steps,
  };
}
