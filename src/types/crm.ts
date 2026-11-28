// ═══════════════════════════════════════════════════════════════
// NexusAI CRM — shared domain types
// ═══════════════════════════════════════════════════════════════

export const LEAD_STAGES = ["New", "Contacted", "Qualified", "Proposal Sent", "Won"] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

export const LEAD_PRIORITIES = ["Low", "Medium", "High"] as const;
export type LeadPriority = (typeof LEAD_PRIORITIES)[number];

export const LEAD_SOURCES = [
  "Website",
  "Referral",
  "LinkedIn",
  "Cold Outreach",
  "Webinar",
  "Partner",
] as const;
export type LeadSource = (typeof LEAD_SOURCES)[number];

export const EMAIL_TONES = ["Professional", "Concise", "Consultative"] as const;
export type EmailTone = (typeof EMAIL_TONES)[number];

export type ActivityType =
  | "email"
  | "call"
  | "meeting"
  | "note"
  | "stage_change"
  | "ai_insight"
  | "automation";

export interface Lead {
  id: string;
  company: string;
  contactName: string;
  contactRole: string;
  email: string;
  phone: string;
  website: string;
  industry: string;
  employees: number;
  dealValue: number;
  stage: LeadStage;
  priority: LeadPriority;
  source: LeadSource;
  /** 0–100 AI lead score */
  aiScore: number;
  intentSignals: string[];
  owner: string;
  notes: string;
  /** ISO 8601 */
  lastActivityAt: string;
  /** ISO 8601 */
  createdAt: string;
}

export interface Activity {
  id: string;
  leadId: string;
  type: ActivityType;
  title: string;
  description: string;
  /** ISO 8601 */
  createdAt: string;
}

export type AutomationTrigger =
  | "idle_days"
  | "deal_value_over"
  | "stage_entered"
  | "score_over"
  | "new_lead";

export type AutomationAction =
  | "draft_followup"
  | "flag_high_priority"
  | "notify_owner"
  | "assign_owner"
  | "move_stage";

export interface AutomationRule {
  id: string;
  name: string;
  description: string;
  triggerType: AutomationTrigger;
  /** Threshold for the trigger (days, dollars, score…) when applicable */
  triggerValue: number | null;
  actionType: AutomationAction;
  isActive: boolean;
  runsCount: number;
  /** ISO 8601 or null if never run */
  lastRunAt: string | null;
}

// ─── Analytics ──────────────────────────────────────────────────
export interface RevenuePoint {
  month: string;
  actual: number | null;
  forecast: number;
}

export interface LeadSourceStat {
  source: LeadSource;
  leads: number;
  won: number;
}

export interface DashboardKpis {
  totalPipelineValue: number;
  winRate: number;
  activeLeads: number;
  highIntentLeads: number;
}

export interface AiActivityItem {
  id: string;
  leadId: string;
  company: string;
  title: string;
  description: string;
  createdAt: string;
  type: ActivityType;
}

// ─── AI endpoint contract (/api/ai/analyze) ─────────────────────
export type AiAnalyzeMode = "score" | "email";

export interface AiAnalyzeRequest {
  mode: AiAnalyzeMode;
  lead: Lead;
  activities: Activity[];
  tone?: EmailTone;
}

export interface AiScoreResult {
  score: number;
  label: "Cold" | "Warm" | "Hot";
  insights: [string, string, string];
  recommendedNextStep: string;
}

export interface AiEmailResult {
  subject: string;
  body: string;
  tone: EmailTone;
}

export interface AiAnalyzeResponse {
  provider: "gemini" | "openai" | "mock";
  score?: AiScoreResult;
  email?: AiEmailResult;
}

export type ViewMode = "kanban" | "table";
