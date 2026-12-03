// ═══════════════════════════════════════════════════════════════
// NexusAI CRM — shared domain types
// ═══════════════════════════════════════════════════════════════

export const LEAD_STAGES = ["New", "Contacted", "Qualified", "Proposal Sent", "Won", "Lost"] as const;
export type LeadStage = (typeof LEAD_STAGES)[number];

/** A deal is "open" until it is won or lost. Automations and forecasts only act on open deals. */
export function isOpenStage(stage: LeadStage): boolean {
  return stage !== "Won" && stage !== "Lost";
}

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
  /** Display name of the person responsible for the lead. */
  owner: string;
  /** User id of the assigned team member, or null when unassigned. */
  assignedTo: string | null;
  /** User id of whoever created the lead, or null if that person has since left. */
  createdBy: string | null;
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
  | "move_stage"
  | "create_task";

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
  /** ISO 8601. "New lead" rules only apply to leads created after the rule. */
  createdAt: string;
}

export interface Task {
  id: string;
  leadId: string | null;
  title: string;
  notes: string;
  /** ISO 8601 or null when there is no due date */
  dueAt: string | null;
  priority: LeadPriority;
  isDone: boolean;
  doneAt: string | null;
  createdAt: string;
  /** Set when an automation rule created the task */
  createdByRule: string | null;
}

export interface Notification {
  id: string;
  leadId: string | null;
  ruleId: string | null;
  title: string;
  body: string;
  isRead: boolean;
  createdAt: string;
}

export interface AutomationRun {
  id: string;
  ruleId: string;
  leadId: string;
  actionType: AutomationAction;
  createdAt: string;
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
  /** Won / (Won + Lost), as a whole percent. 0 when nothing has closed yet. */
  winRate: number;
  wonCount: number;
  lostCount: number;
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

// ─── Write models (what the forms and repositories accept) ──────
/** Editable lead fields. The AI score, id and timestamps are managed by the app. */
export interface LeadInput {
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
  intentSignals: string[];
  owner: string;
  assignedTo: string | null;
  notes: string;
}

/** A lead ready to insert. Timestamps are optional so sample data can carry its own history. */
export interface NewLead extends LeadInput {
  aiScore: number;
  createdAt?: string;
  lastActivityAt?: string;
}

export type LeadPatch = Partial<LeadInput> & { aiScore?: number; lastActivityAt?: string };

export interface NewActivity {
  leadId: string;
  type: ActivityType;
  title: string;
  description: string;
  createdAt?: string;
}

export interface NewRule {
  name: string;
  description: string;
  triggerType: AutomationTrigger;
  triggerValue: number | null;
  actionType: AutomationAction;
  isActive: boolean;
}

export type RulePatch = Partial<Pick<AutomationRule, "isActive" | "name" | "description" | "runsCount" | "lastRunAt">>;

export interface NewTask {
  leadId: string | null;
  title: string;
  notes?: string;
  dueAt: string | null;
  priority: LeadPriority;
}

export type TaskPatch = Partial<Pick<Task, "title" | "notes" | "dueAt" | "priority" | "isDone">>;

// ─── Teams ──────────────────────────────────────────────────────
export const WORKSPACE_ROLES = ["owner", "admin", "sales", "viewer"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];
/** Roles that can be handed out through an invite or a role change. */
export type AssignableRole = Exclude<WorkspaceRole, "owner">;

export interface Member {
  userId: string;
  name: string;
  email: string;
  role: WorkspaceRole;
  joinedAt: string;
}

export interface Invite {
  id: string;
  email: string;
  role: AssignableRole;
  token: string;
  createdAt: string;
  expiresAt: string;
}

export interface AuditEntry {
  id: string;
  actorName: string;
  action: string;
  summary: string;
  createdAt: string;
}

export interface WorkspaceSummary {
  id: string;
  name: string;
  role: WorkspaceRole;
}

/** What a role may do. The database enforces the same rules; this only decides what the UI shows. */
export function permissionsFor(role: WorkspaceRole) {
  return {
    canWrite: role !== "viewer",
    isAdmin: role === "owner" || role === "admin",
    isOwner: role === "owner",
  };
}

// ─── Email and lead capture ─────────────────────────────────────
export type EmailStatus = "queued" | "sent" | "delivered" | "bounced" | "complained" | "failed";

export interface SentEmail {
  id: string;
  leadId: string | null;
  toEmail: string;
  subject: string;
  body: string;
  status: EmailStatus;
  error: string | null;
  tracking: boolean;
  openedCount: number;
  clickCount: number;
  firstOpenedAt: string | null;
  sentAt: string | null;
  createdAt: string;
}

/** A public form (or inbound webhook) that creates leads in a workspace. */
export interface CaptureForm {
  id: string;
  name: string;
  /** The secret that identifies the form in its public address. Treat it like a password. */
  publicKey: string;
  isActive: boolean;
  successMessage: string;
  source: LeadSource;
  defaultPriority: LeadPriority;
  assignTo: string | null;
  submissions: number;
  createdAt: string;
}

export interface NewCaptureForm {
  name: string;
  successMessage: string;
  source: LeadSource;
  defaultPriority: LeadPriority;
  assignTo: string | null;
}

export type CaptureFormPatch = Partial<NewCaptureForm & { isActive: boolean }>;
