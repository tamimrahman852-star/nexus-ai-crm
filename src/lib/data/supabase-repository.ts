import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

import {
  activityToRow,
  leadToRow,
  rowToActivity,
  rowToLead,
  rowToNotification,
  rowToRule,
  rowToRun,
  rowToTask,
  rulePatchToRow,
  ruleToRow,
  taskPatchToRow,
  taskToRow,
  type ActivityRow,
  type LeadRow,
  type NotificationRow,
  type RuleRow,
  type RunRow,
  type TaskRow,
} from "@/lib/data/mappers";
import type { CrmRepository } from "@/lib/data/repository";

const MAX_LEADS = 1000;
const MAX_ACTIVITIES = 1000;
const MAX_TASKS = 500;
const MAX_NOTIFICATIONS = 50;
const MAX_RUNS = 100;

function fail(action: string, error: PostgrestError): never {
  // Row Level Security violations and missing tables are the two most common setup mistakes.
  if (error.code === "42P01" || error.message.includes("schema cache")) {
    throw new Error(`${action} failed because the database tables are missing. Apply the files in supabase/migrations (see the README).`);
  }
  if (error.code === "42501") {
    throw new Error(`${action} was blocked by database security. Sign in again and try once more.`);
  }
  throw new Error(`${action} failed: ${error.message}`);
}

/** Repository backed by Supabase PostgreSQL. Row Level Security limits every query to the signed-in user's rows. */
export function createSupabaseRepository(supabase: SupabaseClient): CrmRepository {
  return {
    async loadAll() {
      const [leads, activities, rules, tasks, notifications, runs] = await Promise.all([
        supabase.from("leads").select("*").order("created_at", { ascending: false }).limit(MAX_LEADS),
        supabase.from("activities").select("*").order("created_at", { ascending: false }).limit(MAX_ACTIVITIES),
        supabase.from("automation_rules").select("*").order("created_at", { ascending: false }),
        supabase.from("tasks").select("*").order("created_at", { ascending: false }).limit(MAX_TASKS),
        supabase.from("notifications").select("*").order("created_at", { ascending: false }).limit(MAX_NOTIFICATIONS),
        supabase.from("automation_runs").select("*").order("created_at", { ascending: false }).limit(MAX_RUNS),
      ]);

      if (leads.error) fail("Loading leads", leads.error);
      if (activities.error) fail("Loading activities", activities.error);
      if (rules.error) fail("Loading automation rules", rules.error);
      if (tasks.error) fail("Loading tasks", tasks.error);
      if (notifications.error) fail("Loading notifications", notifications.error);
      if (runs.error) fail("Loading automation history", runs.error);

      return {
        leads: (leads.data as LeadRow[]).map(rowToLead),
        activities: (activities.data as ActivityRow[]).map(rowToActivity),
        rules: (rules.data as RuleRow[]).map(rowToRule),
        tasks: (tasks.data as TaskRow[]).map(rowToTask),
        notifications: (notifications.data as NotificationRow[]).map(rowToNotification),
        runs: (runs.data as RunRow[]).map(rowToRun),
      };
    },

    async createLeads(inputs) {
      if (inputs.length === 0) return [];
      const { data, error } = await supabase.from("leads").insert(inputs.map((input) => leadToRow(input))).select();
      if (error) fail("Creating the lead", error);
      return (data as LeadRow[]).map(rowToLead);
    },

    async updateLead(id, patch) {
      const { data, error } = await supabase.from("leads").update(leadToRow(patch)).eq("id", id).select().maybeSingle();
      if (error) fail("Updating the lead", error);
      if (!data) throw new Error("That lead no longer exists or you do not have access to it.");
      return rowToLead(data as LeadRow);
    },

    async deleteLead(id) {
      const { error } = await supabase.from("leads").delete().eq("id", id);
      if (error) fail("Deleting the lead", error);
    },

    async createActivities(inputs) {
      if (inputs.length === 0) return [];
      const { data, error } = await supabase.from("activities").insert(inputs.map(activityToRow)).select();
      if (error) fail("Saving the activity", error);
      return (data as ActivityRow[]).map(rowToActivity);
    },

    async createRules(inputs) {
      if (inputs.length === 0) return [];
      const { data, error } = await supabase.from("automation_rules").insert(inputs.map(ruleToRow)).select();
      if (error) fail("Creating the rule", error);
      return (data as RuleRow[]).map(rowToRule);
    },

    async updateRule(id, patch) {
      const { data, error } = await supabase.from("automation_rules").update(rulePatchToRow(patch)).eq("id", id).select().maybeSingle();
      if (error) fail("Updating the rule", error);
      if (!data) throw new Error("That rule no longer exists or you do not have access to it.");
      return rowToRule(data as RuleRow);
    },

    async deleteRule(id) {
      const { error } = await supabase.from("automation_rules").delete().eq("id", id);
      if (error) fail("Deleting the rule", error);
    },

    async createTasks(inputs) {
      if (inputs.length === 0) return [];
      const { data, error } = await supabase.from("tasks").insert(inputs.map(taskToRow)).select();
      if (error) fail("Creating the task", error);
      return (data as TaskRow[]).map(rowToTask);
    },

    async updateTask(id, patch) {
      const { data, error } = await supabase.from("tasks").update(taskPatchToRow(patch)).eq("id", id).select().maybeSingle();
      if (error) fail("Updating the task", error);
      if (!data) throw new Error("That task no longer exists or you do not have access to it.");
      return rowToTask(data as TaskRow);
    },

    async deleteTask(id) {
      const { error } = await supabase.from("tasks").delete().eq("id", id);
      if (error) fail("Deleting the task", error);
    },

    async markNotificationsRead(ids) {
      let query = supabase.from("notifications").update({ is_read: true });
      query = ids === "all" ? query.eq("is_read", false) : query.in("id", ids);
      const { error } = await query;
      if (error) fail("Updating notifications", error);
    },

    async runAutomations() {
      const { data, error } = await supabase.rpc("run_my_automations");
      if (error) {
        if (error.code === "42883" || error.message.includes("schema cache")) {
          throw new Error("The automation engine is not installed yet. Apply the latest files in supabase/migrations.");
        }
        fail("Running automations", error);
      }
      return Number(data ?? 0);
    },
  };
}
