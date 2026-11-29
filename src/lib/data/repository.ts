import type {
  Activity,
  AutomationRule,
  Lead,
  LeadPatch,
  NewActivity,
  NewLead,
  NewRule,
  RulePatch,
} from "@/types/crm";

export interface CrmData {
  leads: Lead[];
  activities: Activity[];
  rules: AutomationRule[];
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
}
