import type {
  Activity,
  AssignableRole,
  AuditEntry,
  AutomationRule,
  CaptureForm,
  CaptureFormPatch,
  NewCaptureForm,
  SentEmail,
  Invite,
  Member,
  AutomationRun,
  Lead,
  LeadPatch,
  WorkspaceRole,
  NewActivity,
  NewLead,
  NewRule,
  NewTask,
  Notification,
  RulePatch,
  Task,
  TaskPatch,
} from "@/types/crm";

export interface CrmData {
  leads: Lead[];
  activities: Activity[];
  rules: AutomationRule[];
  tasks: Task[];
  notifications: Notification[];
  runs: AutomationRun[];
  members: Member[];
  emails: SentEmail[];
}

/** Everything the UI needs from storage. Implemented in memory (guest demo) and on Supabase (real accounts). */
export interface CrmRepository {
  loadAll(): Promise<CrmData>;
  createLeads(inputs: NewLead[]): Promise<Lead[]>;
  updateLead(id: string, patch: LeadPatch): Promise<Lead>;
  deleteLead(id: string): Promise<void>;
  createActivities(inputs: NewActivity[]): Promise<Activity[]>;
  createRules(inputs: NewRule[]): Promise<AutomationRule[]>;
  updateRule(id: string, patch: RulePatch): Promise<AutomationRule>;
  deleteRule(id: string): Promise<void>;
  createTasks(inputs: NewTask[]): Promise<Task[]>;
  updateTask(id: string, patch: TaskPatch): Promise<Task>;
  deleteTask(id: string): Promise<void>;
  /** Marks the given notifications as read, or every unread one when "all" is passed. */
  markNotificationsRead(ids: string[] | "all"): Promise<void>;
  /** Runs the signed-in user's active automation rules once. Returns how many actions were performed. */
  runAutomations(): Promise<number>;

  // ─── Team (the in-memory guest repository refuses these) ──────
  /** Pending invites and the audit log. Only admins can see them; everyone else gets empty lists. */
  loadAdminData(): Promise<{ invites: Invite[]; audit: AuditEntry[]; forms: CaptureForm[] }>;
  createForm(input: NewCaptureForm): Promise<CaptureForm>;
  updateForm(id: string, patch: CaptureFormPatch): Promise<CaptureForm>;
  deleteForm(id: string): Promise<void>;
  createInvite(email: string, role: AssignableRole): Promise<Invite>;
  revokeInvite(id: string): Promise<void>;
  setMemberRole(userId: string, role: WorkspaceRole): Promise<void>;
  removeMember(userId: string): Promise<void>;
  renameWorkspace(name: string): Promise<void>;
}
