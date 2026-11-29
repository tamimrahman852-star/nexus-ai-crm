import type {
  Activity,
  AutomationRule,
  AutomationRun,
  Lead,
  LeadPatch,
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
}
