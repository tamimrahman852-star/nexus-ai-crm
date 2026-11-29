import type { PostgrestError, SupabaseClient } from "@supabase/supabase-js";

import {
  activityToRow,
  leadToRow,
  rowToActivity,
  rowToLead,
  rowToRule,
  rulePatchToRow,
  ruleToRow,
  type ActivityRow,
  type LeadRow,
  type RuleRow,
} from "@/lib/data/mappers";
import type { CrmRepository } from "@/lib/data/repository";

const MAX_LEADS = 1000;
const MAX_ACTIVITIES = 1000;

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
      const [leads, activities, rules] = await Promise.all([
        supabase.from("leads").select("*").order("created_at", { ascending: false }).limit(MAX_LEADS),
        supabase.from("activities").select("*").order("created_at", { ascending: false }).limit(MAX_ACTIVITIES),
        supabase.from("automation_rules").select("*").order("created_at", { ascending: false }),
      ]);

      if (leads.error) fail("Loading leads", leads.error);
      if (activities.error) fail("Loading activities", activities.error);
      if (rules.error) fail("Loading automation rules", rules.error);

      return {
        leads: (leads.data as LeadRow[]).map(rowToLead),
        activities: (activities.data as ActivityRow[]).map(rowToActivity),
        rules: (rules.data as RuleRow[]).map(rowToRule),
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
  };
}
