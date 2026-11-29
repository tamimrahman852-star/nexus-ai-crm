import type { Lead } from "@/types/crm";

const STAGE_BASE: Record<Lead["stage"], number> = {
  New: 30,
  Contacted: 42,
  Qualified: 60,
  "Proposal Sent": 72,
  Won: 92,
  Lost: 5,
};

/**
 * A transparent starting score for leads created in the app (0 to 100).
 * It is a heuristic, not a model: stage sets the base, then signals, deal size, priority and source adjust it.
 * The Copilot drawer can still ask the AI engine for a deeper read.
 */
export function estimateLeadScore(
  lead: Pick<Lead, "stage" | "dealValue" | "intentSignals" | "priority" | "source">,
): number {
  let score = STAGE_BASE[lead.stage];
  score += Math.min(12, lead.intentSignals.length * 4);
  score += Math.min(8, Math.floor(lead.dealValue / 15000));
  if (lead.priority === "High") score += 4;
  if (lead.priority === "Low") score -= 3;
  if (lead.source === "Referral" || lead.source === "Partner") score += 3;
  return Math.min(99, Math.max(5, Math.round(score)));
}
