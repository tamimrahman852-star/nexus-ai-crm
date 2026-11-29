import { DEMO_NOW, demoActivities, demoAutomationRules, demoLeads, demoTasks } from "@/lib/demo-data";
import type { CrmRepository } from "@/lib/data/repository";
import {
  isOpenStage,
  type Activity,
  type AutomationRule,
  type AutomationRun,
  type Lead,
  type Notification,
  type Task,
} from "@/types/crm";

const DAY_MS = 24 * 60 * 60 * 1000;
const ACTIONS_THE_ENGINE_CAN_RUN = new Set(["draft_followup", "flag_high_priority", "notify_owner", "create_task"]);

function triggerReason(rule: AutomationRule): string {
  const value = rule.triggerValue ?? 0;
  switch (rule.triggerType) {
    case "idle_days":
      return `no contact for more than ${value || 3} days`;
    case "deal_value_over":
      return `deal value is over $${Math.trunc(value)}`;
    case "score_over":
      return `AI score is above ${Math.trunc(value)}`;
    case "new_lead":
      return "a new lead was created";
    case "stage_entered":
      return "the lead entered Proposal Sent";
  }
}

/** Does this open lead satisfy the rule's trigger? Mirrors the SQL engine in supabase/migrations. */
function leadMatches(rule: AutomationRule, lead: Lead): boolean {
  if (!isOpenStage(lead.stage)) return false;
  const value = rule.triggerValue ?? 0;
  switch (rule.triggerType) {
    case "idle_days":
      return new Date(lead.lastActivityAt).getTime() < DEMO_NOW.getTime() - (value || 3) * DAY_MS;
    case "deal_value_over":
      return lead.dealValue > value;
    case "score_over":
      return lead.aiScore > value;
    case "new_lead":
      return lead.stage === "New" && new Date(lead.createdAt).getTime() >= new Date(rule.createdAt).getTime();
    case "stage_entered":
      return lead.stage === "Proposal Sent";
  }
}

/** In-memory repository for the guest demo. Nothing leaves the browser tab and refresh resets it. */
export function createDemoRepository(): CrmRepository {
  let leads: Lead[] = [...demoLeads];
  let activities: Activity[] = [...demoActivities];
  let rules: AutomationRule[] = [...demoAutomationRules];
  let tasks: Task[] = [...demoTasks];
  let notifications: Notification[] = [];
  let runs: AutomationRun[] = [];
  const handled = new Set<string>();
  let counter = 0;

  const nextId = (prefix: string) => `${prefix}-guest-${(counter += 1)}`;
  const nowIso = () => DEMO_NOW.toISOString();

  return {
    async loadAll() {
      return {
        leads: [...leads],
        activities: [...activities],
        rules: [...rules],
        tasks: [...tasks],
        notifications: [...notifications],
        runs: [...runs],
      };
    },

    async createLeads(inputs) {
      const created = inputs.map<Lead>((input) => ({
        ...input,
        id: nextId("lead"),
        createdAt: input.createdAt ?? nowIso(),
        lastActivityAt: input.lastActivityAt ?? nowIso(),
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
      tasks = tasks.filter((task) => task.leadId !== id);
      notifications = notifications.filter((item) => item.leadId !== id);
      runs = runs.filter((run) => run.leadId !== id);
    },

    async createActivities(inputs) {
      const created = inputs.map<Activity>((input) => ({
        ...input,
        id: nextId("act"),
        createdAt: input.createdAt ?? nowIso(),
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
        createdAt: nowIso(),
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

    async createTasks(inputs) {
      const created = inputs.map<Task>((input) => ({
        id: nextId("task"),
        leadId: input.leadId,
        title: input.title,
        notes: input.notes ?? "",
        dueAt: input.dueAt,
        priority: input.priority,
        isDone: false,
        doneAt: null,
        createdAt: nowIso(),
        createdByRule: null,
      }));
      tasks = [...created, ...tasks];
      return created;
    },

    async updateTask(id, patch) {
      const current = tasks.find((task) => task.id === id);
      if (!current) throw new Error("That task no longer exists.");
      const updated: Task = {
        ...current,
        ...patch,
        doneAt: patch.isDone === undefined ? current.doneAt : patch.isDone ? nowIso() : null,
      };
      tasks = tasks.map((task) => (task.id === id ? updated : task));
      return updated;
    },

    async deleteTask(id) {
      tasks = tasks.filter((task) => task.id !== id);
    },

    async markNotificationsRead(ids) {
      notifications = notifications.map((item) => (ids === "all" || ids.includes(item.id) ? { ...item, isRead: true } : item));
    },

    /** The same rules as the SQL engine, run against the in-memory data. */
    async runAutomations() {
      let total = 0;

      for (const rule of rules.filter((item) => item.isActive)) {
        if (!ACTIONS_THE_ENGINE_CAN_RUN.has(rule.actionType)) continue;
        let firedForRule = 0;
        const reason = triggerReason(rule);

        for (const lead of leads.filter((item) => leadMatches(rule, item))) {
          const key = rule.triggerType === "idle_days" ? lead.lastActivityAt : "once";
          const handledKey = `${rule.id}|${lead.id}|${key}`;
          if (handled.has(handledKey)) continue;
          handled.add(handledKey);

          const first = lead.contactName.replace(/^Dr\.\s*/, "").split(" ")[0];
          let description: string;

          if (rule.actionType === "draft_followup") {
            description = `Hi ${first},\n\nI wanted to follow up on ${lead.company}. Do you have 15 minutes this week to talk through next steps?\n\nBest regards,\n${lead.owner || "The team"}`;
          } else if (rule.actionType === "flag_high_priority") {
            leads = leads.map((item) => (item.id === lead.id ? { ...item, priority: "High" } : item));
            description = `Priority set to High because ${reason}.`;
          } else if (rule.actionType === "notify_owner") {
            notifications = [
              { id: nextId("note"), leadId: lead.id, ruleId: rule.id, title: rule.name, body: `${lead.company}: ${reason}.`, isRead: false, createdAt: nowIso() },
              ...notifications,
            ];
            description = `Owner notified because ${reason}.`;
          } else {
            const title = `Follow up with ${lead.contactName} at ${lead.company}`;
            tasks = [
              {
                id: nextId("task"),
                leadId: lead.id,
                title,
                notes: `Created by rule "${rule.name}" because ${reason}.`,
                dueAt: new Date(DEMO_NOW.getTime() + DAY_MS).toISOString(),
                priority: lead.priority,
                isDone: false,
                doneAt: null,
                createdAt: nowIso(),
                createdByRule: rule.id,
              },
              ...tasks,
            ];
            description = `Task created: ${title}`;
          }

          activities = [
            { id: nextId("act"), leadId: lead.id, type: "automation", title: `Automation: ${rule.name}`, description, createdAt: nowIso() },
            ...activities,
          ];
          runs = [{ id: nextId("run"), ruleId: rule.id, leadId: lead.id, actionType: rule.actionType, createdAt: nowIso() }, ...runs];
          firedForRule += 1;
        }

        if (firedForRule > 0) {
          rules = rules.map((item) =>
            item.id === rule.id ? { ...item, runsCount: item.runsCount + firedForRule, lastRunAt: nowIso() } : item,
          );
          total += firedForRule;
        }
      }
      return total;
    },
  };
}
