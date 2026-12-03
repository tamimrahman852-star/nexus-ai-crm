import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

import {
  activityToRow,
  formPatchToRow,
  formToRow,
  rowToEmail,
  rowToForm,
  leadToRow,
  rowToActivity,
  rowToAudit,
  rowToInvite,
  rowToLead,
  rowToMember,
  rowToNotification,
  rowToRule,
  rowToRun,
  rowToTask,
  rulePatchToRow,
  ruleToRow,
  taskPatchToRow,
  taskToRow,
  type ActivityRow,
  type AuditRow,
  type EmailRow,
  type FormRow,
  type InviteRow,
  type LeadRow,
  type MemberRow,
  type NotificationRow,
  type ProfileRow,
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
const MAX_AUDIT = 100;
const MAX_EMAILS = 300;

function fail(action: string, error: PostgrestError): never {
  // Row Level Security violations and missing tables are the two most common setup mistakes.
  if (error.code === "42P01" || error.message.includes("schema cache")) {
    throw new Error(`${action} failed because the database is out of date. Apply the files in supabase/migrations (see the README).`);
  }
  if (error.code === "42501") {
    throw new Error(`${action} was blocked because your role in this workspace does not allow it.`);
  }
  // Messages raised by our own database functions are written for people, so show them as they are.
  if (error.code === "P0001" || error.code === "P0002" || error.code === "22023") {
    throw new Error(error.message);
  }
  throw new Error(`${action} failed: ${error.message}`);
}

/**
 * Repository backed by Supabase PostgreSQL, scoped to one workspace.
 * Row Level Security decides what each role may read and change; the filters here only pick the workspace.
 */
export function createSupabaseRepository(supabase: SupabaseClient, workspaceId: string): CrmRepository {
  const inWorkspace = <T extends Record<string, unknown>>(row: T) => ({ ...row, workspace_id: workspaceId });

  return {
    async loadAll() {
      const scoped = (table: string) => supabase.from(table).select("*").eq("workspace_id", workspaceId);

      const [leads, activities, rules, tasks, notifications, runs, members, emails] = await Promise.all([
        scoped("leads").order("created_at", { ascending: false }).limit(MAX_LEADS),
        scoped("activities").order("created_at", { ascending: false }).limit(MAX_ACTIVITIES),
        scoped("automation_rules").order("created_at", { ascending: false }),
        scoped("tasks").order("created_at", { ascending: false }).limit(MAX_TASKS),
        scoped("notifications").order("created_at", { ascending: false }).limit(MAX_NOTIFICATIONS),
        scoped("automation_runs").order("created_at", { ascending: false }).limit(MAX_RUNS),
        supabase.from("workspace_members").select("user_id, role, created_at").eq("workspace_id", workspaceId).order("created_at"),
        scoped("emails").order("created_at", { ascending: false }).limit(MAX_EMAILS),
      ]);

      if (leads.error) fail("Loading leads", leads.error);
      if (activities.error) fail("Loading activities", activities.error);
      if (rules.error) fail("Loading automation rules", rules.error);
      if (tasks.error) fail("Loading tasks", tasks.error);
      if (notifications.error) fail("Loading notifications", notifications.error);
      if (runs.error) fail("Loading automation history", runs.error);
      if (members.error) fail("Loading team members", members.error);
      if (emails.error) fail("Loading sent email", emails.error);

      const memberRows = members.data as MemberRow[];
      const profiles = memberRows.length
        ? await supabase.from("profiles").select("user_id, full_name, email").in("user_id", memberRows.map((row) => row.user_id))
        : { data: [] as ProfileRow[], error: null };
      if (profiles.error) fail("Loading team profiles", profiles.error);
      const profileById = new Map((profiles.data as ProfileRow[]).map((profile) => [profile.user_id, profile]));

      return {
        leads: (leads.data as LeadRow[]).map(rowToLead),
        activities: (activities.data as ActivityRow[]).map(rowToActivity),
        rules: (rules.data as RuleRow[]).map(rowToRule),
        tasks: (tasks.data as TaskRow[]).map(rowToTask),
        notifications: (notifications.data as NotificationRow[]).map(rowToNotification),
        runs: (runs.data as RunRow[]).map(rowToRun),
        members: memberRows.map((row) => rowToMember(row, profileById.get(row.user_id))),
        emails: (emails.data as EmailRow[]).map(rowToEmail),
      };
    },

    async createLeads(inputs) {
      if (inputs.length === 0) return [];
      const { data, error } = await supabase.from("leads").insert(inputs.map((input) => inWorkspace(leadToRow(input)))).select();
      if (error) fail("Creating the lead", error);
      return (data as LeadRow[]).map(rowToLead);
    },

    async updateLead(id, patch) {
      const { data, error } = await supabase.from("leads").update(leadToRow(patch)).eq("id", id).eq("workspace_id", workspaceId).select().maybeSingle();
      if (error) fail("Updating the lead", error);
      if (!data) throw new Error("That lead no longer exists, or your role does not allow changing it.");
      return rowToLead(data as LeadRow);
    },

    async deleteLead(id) {
      const { data, error } = await supabase.from("leads").delete().eq("id", id).eq("workspace_id", workspaceId).select("id");
      if (error) fail("Deleting the lead", error);
      if (!data || data.length === 0) throw new Error("That lead could not be deleted. Only admins and the person who created it can delete a lead.");
    },

    async createActivities(inputs) {
      if (inputs.length === 0) return [];
      const { data, error } = await supabase.from("activities").insert(inputs.map((input) => inWorkspace(activityToRow(input)))).select();
      if (error) fail("Saving the activity", error);
      return (data as ActivityRow[]).map(rowToActivity);
    },

    async createRules(inputs) {
      if (inputs.length === 0) return [];
      const { data, error } = await supabase.from("automation_rules").insert(inputs.map((input) => inWorkspace(ruleToRow(input)))).select();
      if (error) fail("Creating the rule", error);
      return (data as RuleRow[]).map(rowToRule);
    },

    async updateRule(id, patch) {
      const { data, error } = await supabase.from("automation_rules").update(rulePatchToRow(patch)).eq("id", id).eq("workspace_id", workspaceId).select().maybeSingle();
      if (error) fail("Updating the rule", error);
      if (!data) throw new Error("That rule no longer exists, or only admins can change rules.");
      return rowToRule(data as RuleRow);
    },

    async deleteRule(id) {
      const { data, error } = await supabase.from("automation_rules").delete().eq("id", id).eq("workspace_id", workspaceId).select("id");
      if (error) fail("Deleting the rule", error);
      if (!data || data.length === 0) throw new Error("That rule could not be deleted. Only admins can delete rules.");
    },

    async createTasks(inputs) {
      if (inputs.length === 0) return [];
      const { data, error } = await supabase.from("tasks").insert(inputs.map((input) => inWorkspace(taskToRow(input)))).select();
      if (error) fail("Creating the task", error);
      return (data as TaskRow[]).map(rowToTask);
    },

    async updateTask(id, patch) {
      const { data, error } = await supabase.from("tasks").update(taskPatchToRow(patch)).eq("id", id).eq("workspace_id", workspaceId).select().maybeSingle();
      if (error) fail("Updating the task", error);
      if (!data) throw new Error("That task no longer exists, or your role does not allow changing it.");
      return rowToTask(data as TaskRow);
    },

    async deleteTask(id) {
      const { data, error } = await supabase.from("tasks").delete().eq("id", id).eq("workspace_id", workspaceId).select("id");
      if (error) fail("Deleting the task", error);
      if (!data || data.length === 0) throw new Error("That task could not be deleted.");
    },

    async markNotificationsRead(ids) {
      let query = supabase.from("notifications").update({ is_read: true }).eq("workspace_id", workspaceId);
      query = ids === "all" ? query.eq("is_read", false) : query.in("id", ids);
      const { error } = await query;
      if (error) fail("Updating notifications", error);
    },

    async runAutomations() {
      const { data, error } = await supabase.rpc("run_my_automations", { p_workspace: workspaceId });
      if (error) {
        if (error.code === "42883" || error.message.includes("schema cache")) {
          throw new Error("The automation engine is out of date. Apply the latest files in supabase/migrations.");
        }
        fail("Running automations", error);
      }
      return Number(data ?? 0);
    },

    async loadAdminData() {
      const [invites, audit, forms] = await Promise.all([
        supabase.from("workspace_invites").select("*").eq("workspace_id", workspaceId).is("accepted_at", null).order("created_at", { ascending: false }),
        supabase.from("audit_log").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(MAX_AUDIT),
        supabase.from("capture_forms").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }),
      ]);
      if (invites.error) fail("Loading invites", invites.error);
      if (audit.error) fail("Loading the audit log", audit.error);
      if (forms.error) fail("Loading lead forms", forms.error);
      return {
        invites: (invites.data as InviteRow[]).map(rowToInvite),
        audit: (audit.data as AuditRow[]).map(rowToAudit),
        forms: (forms.data as FormRow[]).map(rowToForm),
      };
    },

    async createInvite(email, role) {
      const { data, error } = await supabase
        .from("workspace_invites")
        .insert({ workspace_id: workspaceId, email: email.trim().toLowerCase(), role })
        .select()
        .single();
      if (error) {
        if (error.code === "23505") throw new Error("That email already has a pending invite. Revoke it first to send a new one.");
        fail("Creating the invite", error);
      }
      return rowToInvite(data as InviteRow);
    },

    async revokeInvite(id) {
      const { error } = await supabase.from("workspace_invites").delete().eq("id", id).eq("workspace_id", workspaceId);
      if (error) fail("Revoking the invite", error);
    },

    async setMemberRole(userId, role) {
      const { error } = await supabase.rpc("set_member_role", { p_ws: workspaceId, p_user: userId, p_role: role });
      if (error) fail("Changing the role", error);
    },

    async removeMember(userId) {
      const { error } = await supabase.rpc("remove_member", { p_ws: workspaceId, p_user: userId });
      if (error) fail("Removing the member", error);
    },

    async renameWorkspace(name) {
      const trimmed = name.trim();
      if (trimmed.length < 1 || trimmed.length > 80) throw new Error("Use a workspace name of 1 to 80 characters.");
      const { data, error } = await supabase.from("workspaces").update({ name: trimmed }).eq("id", workspaceId).select("id");
      if (error) fail("Renaming the workspace", error);
      if (!data || data.length === 0) throw new Error("Only admins can rename the workspace.");
    },

    async createForm(input) {
      const { data, error } = await supabase.from("capture_forms").insert({ workspace_id: workspaceId, ...formToRow(input) }).select().single();
      if (error) fail("Creating the form", error);
      return rowToForm(data as FormRow);
    },

    async updateForm(id, patch) {
      const { data, error } = await supabase.from("capture_forms").update(formPatchToRow(patch)).eq("id", id).eq("workspace_id", workspaceId).select().maybeSingle();
      if (error) fail("Updating the form", error);
      if (!data) throw new Error("That form no longer exists, or only admins can change forms.");
      return rowToForm(data as FormRow);
    },

    async deleteForm(id) {
      const { data, error } = await supabase.from("capture_forms").delete().eq("id", id).eq("workspace_id", workspaceId).select("id");
      if (error) fail("Deleting the form", error);
      if (!data || data.length === 0) throw new Error("That form could not be deleted. Only admins can delete forms.");
    },
  };
}
