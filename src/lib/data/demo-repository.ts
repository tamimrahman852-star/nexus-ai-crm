import { DEMO_NOW, demoActivities, demoAutomationRules, demoLeads } from "@/lib/demo-data";
import type { CrmRepository } from "@/lib/data/repository";
import type { Activity, AutomationRule, Lead } from "@/types/crm";

/** In-memory repository for the guest demo. Nothing leaves the browser tab and refresh resets it. */
export function createDemoRepository(): CrmRepository {
  let leads: Lead[] = [...demoLeads];
  let activities: Activity[] = [...demoActivities];
  let rules: AutomationRule[] = [...demoAutomationRules];
  let counter = 0;

  const nextId = (prefix: string) => `${prefix}-guest-${(counter += 1)}`;

  return {
    async loadAll() {
      return { leads: [...leads], activities: [...activities], rules: [...rules] };
    },

    async createLeads(inputs) {
      const created = inputs.map<Lead>((input) => ({
        ...input,
        id: nextId("lead"),
        createdAt: input.createdAt ?? DEMO_NOW.toISOString(),
        lastActivityAt: input.lastActivityAt ?? DEMO_NOW.toISOString(),
      }));
      leads = [...created, ...leads];
      return created;
    },

    async updateLead(id, patch) {
      const current = leads.find((lead) => lead.id === id);
      if (!current) throw new Error("That lead no longer exists.");
      const updated: Lead = { ...current, ...patch };
      leads = leads.map((lead) => (lead.id === id ? updated : lead));
      return updated;
    },

    async deleteLead(id) {
      leads = leads.filter((lead) => lead.id !== id);
      activities = activities.filter((activity) => activity.leadId !== id);
    },

    async createActivities(inputs) {
      const created = inputs.map<Activity>((input) => ({
        ...input,
        id: nextId("act"),
        createdAt: input.createdAt ?? DEMO_NOW.toISOString(),
      }));
      activities = [...created, ...activities];
      return created;
    },

    async createRules(inputs) {
      const created = inputs.map<AutomationRule>((input) => ({
        ...input,
        id: nextId("rule"),
        runsCount: 0,
        lastRunAt: null,
      }));
      rules = [...created, ...rules];
      return created;
    },

    async updateRule(id, patch) {
      const current = rules.find((rule) => rule.id === id);
      if (!current) throw new Error("That rule no longer exists.");
      const updated: AutomationRule = { ...current, ...patch };
      rules = rules.map((rule) => (rule.id === id ? updated : rule));
      return updated;
    },

    async deleteRule(id) {
      rules = rules.filter((rule) => rule.id !== id);
    },
  };
}
