import type {
  Activity,
  AssignableRole,
  AuditEntry,
  CaptureForm,
  EmailStatus,
  NewCaptureForm,
  CaptureFormPatch,
  SentEmail,
  Invite,
  Member,
  WorkspaceRole,
  ActivityType,
  AutomationAction,
  AutomationRule,
  AutomationRun,
  AutomationTrigger,
  Lead,
  LeadPatch,
  LeadPriority,
  LeadSource,
  LeadStage,
  NewActivity,
  NewRule,
  NewTask,
  Notification,
  RulePatch,
  Task,
  TaskPatch,
} from "@/types/crm";

// ─── Row shapes returned by PostgREST (snake_case) ──────────────
export interface LeadRow {
  id: string;
  company: string;
  contact_name: string;
  contact_role: string | null;
  email: string | null;
  phone: string | null;
  website: string | null;
  industry: string | null;
  employees: number | null;
  deal_value: number | string;
  stage: LeadStage;
  priority: LeadPriority;
  source: LeadSource;
  ai_score: number;
  intent_signals: string[] | null;
  owner_name: string | null;
  assigned_to: string | null;
  owner_id: string | null;
  notes: string | null;
  last_activity_at: string;
  created_at: string;
}

export interface ActivityRow {
  id: string;
  lead_id: string;
  type: ActivityType;
  title: string;
  description: string | null;
  created_at: string;
}

export interface RuleRow {
  id: string;
  name: string;
  description: string | null;
  trigger_type: AutomationTrigger;
  trigger_value: number | string | null;
  action_type: AutomationAction;
  is_active: boolean;
  runs_count: number;
  last_run_at: string | null;
  created_at: string;
}

export interface TaskRow {
  id: string;
  lead_id: string | null;
  title: string;
  notes: string | null;
  due_at: string | null;
  priority: LeadPriority;
  is_done: boolean;
  done_at: string | null;
  created_by_rule: string | null;
  created_at: string;
}

export interface NotificationRow {
  id: string;
  lead_id: string | null;
  rule_id: string | null;
  title: string;
  body: string | null;
  is_read: boolean;
  created_at: string;
}

export interface RunRow {
  id: string;
  rule_id: string;
  lead_id: string;
  action_type: AutomationAction;
  created_at: string;
}

export function rowToLead(row: LeadRow): Lead {
  return {
    id: row.id,
    company: row.company,
    contactName: row.contact_name,
    contactRole: row.contact_role ?? "",
    email: row.email ?? "",
    phone: row.phone ?? "",
    website: row.website ?? "",
    industry: row.industry ?? "",
    employees: row.employees ?? 0,
    dealValue: Number(row.deal_value),
    stage: row.stage,
    priority: row.priority,
    source: row.source,
    aiScore: row.ai_score,
    intentSignals: row.intent_signals ?? [],
    owner: row.owner_name ?? "",
    assignedTo: row.assigned_to,
    createdBy: row.owner_id,
    notes: row.notes ?? "",
    lastActivityAt: row.last_activity_at,
    createdAt: row.created_at,
  };
}

const LEAD_COLUMNS: Record<keyof LeadPatch | "createdAt", string> = {
  company: "company",
  contactName: "contact_name",
  contactRole: "contact_role",
  email: "email",
  phone: "phone",
  website: "website",
  industry: "industry",
  employees: "employees",
  dealValue: "deal_value",
  stage: "stage",
  priority: "priority",
  source: "source",
  aiScore: "ai_score",
  intentSignals: "intent_signals",
  owner: "owner_name",
  assignedTo: "assigned_to",
  notes: "notes",
  lastActivityAt: "last_activity_at",
  createdAt: "created_at",
};

/** Converts camelCase fields to database columns, skipping undefined values. */
export function leadToRow(patch: LeadPatch & { createdAt?: string }): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    const column = LEAD_COLUMNS[key as keyof typeof LEAD_COLUMNS];
    if (column) row[column] = value;
  }
  return row;
}

export function rowToActivity(row: ActivityRow): Activity {
  return {
    id: row.id,
    leadId: row.lead_id,
    type: row.type,
    title: row.title,
    description: row.description ?? "",
    createdAt: row.created_at,
  };
}

export function activityToRow(input: NewActivity): Record<string, unknown> {
  const row: Record<string, unknown> = {
    lead_id: input.leadId,
    type: input.type,
    title: input.title,
    description: input.description,
  };
  if (input.createdAt) row.created_at = input.createdAt;
  return row;
}

export function rowToRule(row: RuleRow): AutomationRule {
  return {
    id: row.id,
    name: row.name,
    description: row.description ?? "",
    triggerType: row.trigger_type,
    triggerValue: row.trigger_value === null ? null : Number(row.trigger_value),
    actionType: row.action_type,
    isActive: row.is_active,
    runsCount: row.runs_count,
    lastRunAt: row.last_run_at,
    createdAt: row.created_at,
  };
}

export function ruleToRow(input: NewRule): Record<string, unknown> {
  return {
    name: input.name,
    description: input.description,
    trigger_type: input.triggerType,
    trigger_value: input.triggerValue,
    action_type: input.actionType,
    is_active: input.isActive,
  };
}

export function rulePatchToRow(patch: RulePatch): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (patch.isActive !== undefined) row.is_active = patch.isActive;
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.description !== undefined) row.description = patch.description;
  if (patch.runsCount !== undefined) row.runs_count = patch.runsCount;
  if (patch.lastRunAt !== undefined) row.last_run_at = patch.lastRunAt;
  return row;
}

export function rowToTask(row: TaskRow): Task {
  return {
    id: row.id,
    leadId: row.lead_id,
    title: row.title,
    notes: row.notes ?? "",
    dueAt: row.due_at,
    priority: row.priority,
    isDone: row.is_done,
    doneAt: row.done_at,
    createdAt: row.created_at,
    createdByRule: row.created_by_rule,
  };
}

export function taskToRow(input: NewTask): Record<string, unknown> {
  return {
    lead_id: input.leadId,
    title: input.title,
    notes: input.notes ?? "",
    due_at: input.dueAt,
    priority: input.priority,
  };
}

export function taskPatchToRow(patch: TaskPatch): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title;
  if (patch.notes !== undefined) row.notes = patch.notes;
  if (patch.dueAt !== undefined) row.due_at = patch.dueAt;
  if (patch.priority !== undefined) row.priority = patch.priority;
  if (patch.isDone !== undefined) {
    row.is_done = patch.isDone;
    row.done_at = patch.isDone ? new Date().toISOString() : null;
  }
  return row;
}

export function rowToNotification(row: NotificationRow): Notification {
  return {
    id: row.id,
    leadId: row.lead_id,
    ruleId: row.rule_id,
    title: row.title,
    body: row.body ?? "",
    isRead: row.is_read,
    createdAt: row.created_at,
  };
}

export function rowToRun(row: RunRow): AutomationRun {
  return {
    id: row.id,
    ruleId: row.rule_id,
    leadId: row.lead_id,
    actionType: row.action_type,
    createdAt: row.created_at,
  };
}

// ─── Teams ──────────────────────────────────────────────────────
export interface MemberRow {
  user_id: string;
  role: WorkspaceRole;
  created_at: string;
}

export interface ProfileRow {
  user_id: string;
  full_name: string;
  email: string;
}

export interface InviteRow {
  id: string;
  email: string;
  role: AssignableRole;
  token: string;
  created_at: string;
  expires_at: string;
}

export interface AuditRow {
  id: string;
  actor_name: string;
  action: string;
  summary: string;
  created_at: string;
}

export function rowToMember(row: MemberRow, profile: ProfileRow | undefined): Member {
  return {
    userId: row.user_id,
    name: profile?.full_name || profile?.email || "Unknown member",
    email: profile?.email ?? "",
    role: row.role,
    joinedAt: row.created_at,
  };
}

export function rowToInvite(row: InviteRow): Invite {
  return { id: row.id, email: row.email, role: row.role, token: row.token, createdAt: row.created_at, expiresAt: row.expires_at };
}

export function rowToAudit(row: AuditRow): AuditEntry {
  return { id: row.id, actorName: row.actor_name, action: row.action, summary: row.summary, createdAt: row.created_at };
}

// ─── Email and lead capture ─────────────────────────────────────
export interface EmailRow {
  id: string;
  lead_id: string | null;
  to_email: string;
  subject: string;
  body: string;
  status: EmailStatus;
  error: string | null;
  track_token: string;
  provider_id?: string | null;
  tracking: boolean;
  opened_count: number;
  click_count: number;
  first_opened_at: string | null;
  sent_at: string | null;
  created_at: string;
}

export function rowToEmail(row: EmailRow): SentEmail {
  return {
    id: row.id,
    leadId: row.lead_id,
    toEmail: row.to_email,
    subject: row.subject,
    body: row.body,
    status: row.status,
    error: row.error,
    tracking: row.tracking,
    openedCount: row.opened_count,
    clickCount: row.click_count,
    firstOpenedAt: row.first_opened_at,
    sentAt: row.sent_at,
    createdAt: row.created_at,
  };
}

export interface FormRow {
  id: string;
  name: string;
  public_key: string;
  is_active: boolean;
  success_message: string;
  source: LeadSource;
  default_priority: LeadPriority;
  assign_to: string | null;
  submissions: number;
  created_at: string;
}

export function rowToForm(row: FormRow): CaptureForm {
  return {
    id: row.id,
    name: row.name,
    publicKey: row.public_key,
    isActive: row.is_active,
    successMessage: row.success_message,
    source: row.source,
    defaultPriority: row.default_priority,
    assignTo: row.assign_to,
    submissions: row.submissions,
    createdAt: row.created_at,
  };
}

export function formToRow(input: NewCaptureForm): Record<string, unknown> {
  return {
    name: input.name,
    success_message: input.successMessage,
    source: input.source,
    default_priority: input.defaultPriority,
    assign_to: input.assignTo,
  };
}

export function formPatchToRow(patch: CaptureFormPatch): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.successMessage !== undefined) row.success_message = patch.successMessage;
  if (patch.source !== undefined) row.source = patch.source;
  if (patch.defaultPriority !== undefined) row.default_priority = patch.defaultPriority;
  if (patch.assignTo !== undefined) row.assign_to = patch.assignTo;
  if (patch.isActive !== undefined) row.is_active = patch.isActive;
  return row;
}
