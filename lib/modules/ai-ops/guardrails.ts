import { logActivity } from "@/lib/sales-ai/activity-log";

/**
 * Hardcoded non-negotiable AI restrictions (Master Prompt Section 9).
 * AI is an assistant—it MUST NEVER execute financial approvals, irreversible financial mutations,
 * unaccepted supplier confirmations, record deletions, or production deployments.
 */
export const PROHIBITED_AI_ACTIONS = [
  "approve_supplier_cost",
  "approve_refund",
  "approve_payout",
  "change_confirmed_price",
  "confirm_supplier_without_acceptance",
  "delete_business_record",
  "deploy_production",
  "modify_production_config",
] as const;

export type ProhibitedAiAction = (typeof PROHIBITED_AI_ACTIONS)[number];

export const PERMITTED_AI_ACTIONS = [
  "draft_quotation",
  "draft_itinerary",
  "recommend_vehicle",
  "collect_supplier_offer",
  "compare_supplier_costs",
  "draft_customer_message",
  "score_lead",
  "extract_slip_ocr_advisory",
] as const;

export type PermittedAiAction = (typeof PERMITTED_AI_ACTIONS)[number];

export type AiActionCheckResult =
  | { permitted: true; action: PermittedAiAction }
  | { permitted: false; code: "AI_ACTION_PROHIBITED"; message: string };

/**
 * Runtime guardrail enforcing Master Prompt Section 9:
 * Any prohibited action attempted by AI is rejected fail-closed and logged to immutable `ai_activity_log`.
 */
export async function assertAiActionPermitted(input: {
  action: string;
  actor: string;
  channel?: string;
  bookingReference?: string | null;
  summary?: string;
}): Promise<AiActionCheckResult> {
  if ((PERMITTED_AI_ACTIONS as readonly string[]).includes(input.action)) {
    return { permitted: true, action: input.action as PermittedAiAction };
  }
  await logActivity({
    event: "security",
    status: "suppressed",
    actor: input.actor,
    channel: input.channel ?? "ai",
    summary: input.summary ?? `Blocked prohibited AI action: ${input.action}`,
    detail: { action: input.action, bookingReference: input.bookingReference ?? null, reason: "owner_approval_required" },
  }).catch(() => undefined);

  return {
    permitted: false,
    code: "AI_ACTION_PROHIBITED",
    message: `AI is prohibited from executing '${input.action}'. Explicit Owner approval is required.`,
  };
}
