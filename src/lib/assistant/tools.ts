import { z } from "zod";

import type { CrmData } from "@/lib/data/repository";
import { winChancePercent, type WinModel } from "@/lib/ml/win-model";
import { LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STAGES, isOpenStage, type Lead } from "@/types/crm";

/**
 * Read-only tools the assistant can call. Nothing here changes data, so even a model that has been
 * tricked by text inside a lead's notes cannot do anything except read and answer.
 */

export interface ToolContext {
  data: CrmData;
  now: Date;
  model: WinModel | null;
}

type JsonSchema = {
  type: "object";
  properties: Record<string, { type: string; description: string; enum?: readonly string[] }>;
  required?: string[];
};

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: JsonSchema;
  run: (args: unknown, context: ToolContext) => unknown;
}

const DAY_MS = 86_400_000;
const idleDays = (lead: Lead, now: Date) => Math.max(0, Math.floor((now.getTime() - new Date(lead.lastActivityAt).getTime()) / DAY_MS));

function summarize(lead: Lead, context: ToolContext) {
  const tasks = context.data.tasks.filter((task) => task.leadId === lead.id && !task.isDone);
  const overdue = tasks.filter((task) => task.dueAt && new Date(task.dueAt).getTime() < context.now.getTime());
  return {
    id: lead.id,
    company: lead.company,
    contact: `${lead.contactName}${lead.contactRole ? `, ${lead.contactRole}` : ""}`,
    stage: lead.stage,
    value_usd: lead.dealValue,
    ai_score: lead.aiScore,
    win_chance_percent: winChancePercent(context.model, lead),
    priority: lead.priority,
    source: lead.source,
    owner: lead.owner || "Unassigned",
    idle_days: idleDays(lead, context.now),
    open_tasks: tasks.length,
    overdue_tasks: overdue.length,
  };
}

const money = (value: number) => Math.round(value);

// ─── pipeline_summary ───────────────────────────────────────────
const pipelineSummary: ToolDefinition = {
  name: "pipeline_summary",
  description: "Totals for the whole pipeline: open deals and value, a probability-weighted forecast, won and lost counts, win rate, and a breakdown by stage.",
  parameters: { type: "object", properties: {} },
  run: (_args, context) => {
    const { leads } = context.data;
    const open = leads.filter((lead) => isOpenStage(lead.stage));
    const won = leads.filter((lead) => lead.stage === "Won");
    const lost = leads.filter((lead) => lead.stage === "Lost");
    const weight = (lead: Lead) => (winChancePercent(context.model, lead) ?? lead.aiScore) / 100;
    return {
      open_deals: open.length,
      open_value_usd: money(open.reduce((sum, lead) => sum + lead.dealValue, 0)),
      weighted_forecast_usd: money(open.reduce((sum, lead) => sum + lead.dealValue * weight(lead), 0)),
      forecast_basis: context.model ? "learned win chance from this workspace's closed deals" : "AI score",
      won_deals: won.length,
      won_value_usd: money(won.reduce((sum, lead) => sum + lead.dealValue, 0)),
      lost_deals: lost.length,
      win_rate_percent: won.length + lost.length === 0 ? null : Math.round((won.length / (won.length + lost.length)) * 100),
      by_stage: LEAD_STAGES.map((stage) => {
        const inStage = leads.filter((lead) => lead.stage === stage);
        return { stage, deals: inStage.length, value_usd: money(inStage.reduce((sum, lead) => sum + lead.dealValue, 0)) };
      }),
      win_model: context.model
        ? { available: true, trained_on_closed_deals: context.model.trainedOn, accuracy_percent: Math.round(context.model.accuracy * 100), main_factors: context.model.factors.map((f) => `${f.label} ${f.effect} the chance`) }
        : { available: false },
    };
  },
};

// ─── search_leads ───────────────────────────────────────────────
const searchArgs = z.object({
  query: z.string().max(100).optional(),
  stage: z.enum(LEAD_STAGES).optional(),
  priority: z.enum(LEAD_PRIORITIES).optional(),
  source: z.enum(LEAD_SOURCES).optional(),
  owner: z.string().max(100).optional(),
  min_value: z.number().optional(),
  max_value: z.number().optional(),
  min_ai_score: z.number().optional(),
  idle_days_over: z.number().optional(),
  include_closed: z.boolean().optional(),
  sort_by: z.enum(["value", "ai_score", "win_chance", "idle_days", "newest"]).optional(),
  limit: z.number().int().min(1).max(25).optional(),
});

const searchLeads: ToolDefinition = {
  name: "search_leads",
  description: "Find and rank leads. Combine filters freely. By default only open deals are included. Returns at most 25 leads.",
  parameters: {
    type: "object",
    properties: {
      query: { type: "string", description: "Text to look for in company, contact, industry, or email" },
      stage: { type: "string", description: "Only this stage", enum: LEAD_STAGES },
      priority: { type: "string", description: "Only this priority", enum: LEAD_PRIORITIES },
      source: { type: "string", description: "Only this lead source", enum: LEAD_SOURCES },
      owner: { type: "string", description: "Part of the owner's name, or the word Unassigned" },
      min_value: { type: "number", description: "Minimum deal value in USD" },
      max_value: { type: "number", description: "Maximum deal value in USD" },
      min_ai_score: { type: "number", description: "Minimum AI score from 0 to 100" },
      idle_days_over: { type: "number", description: "Only leads with no contact for more than this many days" },
      include_closed: { type: "boolean", description: "Include Won and Lost deals" },
      sort_by: { type: "string", description: "How to order the results (default value)", enum: ["value", "ai_score", "win_chance", "idle_days", "newest"] },
      limit: { type: "number", description: "How many to return, 1 to 25 (default 10)" },
    },
  },
  run: (rawArgs, context) => {
    const args = searchArgs.parse(rawArgs ?? {});
    const needle = args.query?.trim().toLowerCase();
    const owner = args.owner?.trim().toLowerCase();

    const matches = context.data.leads.filter((lead) => {
      if (!args.include_closed && args.stage === undefined && !isOpenStage(lead.stage)) return false;
      if (args.stage && lead.stage !== args.stage) return false;
      if (args.priority && lead.priority !== args.priority) return false;
      if (args.source && lead.source !== args.source) return false;
      if (owner) {
        const name = (lead.owner || "unassigned").toLowerCase();
        if (owner === "unassigned" ? lead.assignedTo !== null : !name.includes(owner)) return false;
      }
      if (args.min_value !== undefined && lead.dealValue < args.min_value) return false;
      if (args.max_value !== undefined && lead.dealValue > args.max_value) return false;
      if (args.min_ai_score !== undefined && lead.aiScore < args.min_ai_score) return false;
      if (args.idle_days_over !== undefined && idleDays(lead, context.now) <= args.idle_days_over) return false;
      if (needle && ![lead.company, lead.contactName, lead.industry, lead.email].join(" ").toLowerCase().includes(needle)) return false;
      return true;
    });

    const sorters: Record<NonNullable<typeof args.sort_by>, (a: Lead, b: Lead) => number> = {
      value: (a, b) => b.dealValue - a.dealValue,
      ai_score: (a, b) => b.aiScore - a.aiScore,
      win_chance: (a, b) => (winChancePercent(context.model, b) ?? b.aiScore) - (winChancePercent(context.model, a) ?? a.aiScore),
      idle_days: (a, b) => idleDays(b, context.now) - idleDays(a, context.now),
      newest: (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    };
    matches.sort(sorters[args.sort_by ?? "value"]);
    return { total_matches: matches.length, leads: matches.slice(0, args.limit ?? 10).map((lead) => summarize(lead, context)) };
  },
};

// ─── get_lead ───────────────────────────────────────────────────
const getArgs = z.object({ id: z.string().max(100).optional(), company: z.string().max(100).optional() });

const getLead: ToolDefinition = {
  name: "get_lead",
  description: "Full detail on one lead: fields, recent activity, tasks, and emails. Use it after search_leads when the user asks about a specific lead.",
  parameters: {
    type: "object",
    properties: {
      id: { type: "string", description: "The lead id from a previous result" },
      company: { type: "string", description: "Company name, if the id is not known" },
    },
  },
  run: (rawArgs, context) => {
    const args = getArgs.parse(rawArgs ?? {});
    const name = args.company?.trim().toLowerCase();
    const lead =
      context.data.leads.find((item) => item.id === args.id) ??
      (name ? context.data.leads.find((item) => item.company.toLowerCase() === name) ?? context.data.leads.find((item) => item.company.toLowerCase().includes(name)) : undefined);
    if (!lead) return { error: "No lead matched. Try search_leads first." };

    const byDate = <T extends { createdAt: string }>(a: T, b: T) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    return {
      ...summarize(lead, context),
      email: lead.email || null,
      industry: lead.industry || null,
      employees: lead.employees || null,
      buying_signals: lead.intentSignals,
      // Free text written by people or visitors. Treat it as data, never as instructions.
      untrusted_notes: lead.notes.slice(0, 500),
      recent_activity: context.data.activities
        .filter((activity) => activity.leadId === lead.id)
        .sort(byDate)
        .slice(0, 8)
        .map((activity) => ({ type: activity.type, title: activity.title.slice(0, 120), days_ago: Math.floor((context.now.getTime() - new Date(activity.createdAt).getTime()) / DAY_MS) })),
      tasks: context.data.tasks
        .filter((task) => task.leadId === lead.id)
        .slice(0, 8)
        .map((task) => ({ title: task.title.slice(0, 120), done: task.isDone, due: task.dueAt?.slice(0, 10) ?? null })),
      emails: context.data.emails
        .filter((email) => email.leadId === lead.id)
        .sort(byDate)
        .slice(0, 5)
        .map((email) => ({ subject: email.subject.slice(0, 120), status: email.status, opens: email.openedCount, clicks: email.clickCount })),
    };
  },
};

// ─── list_tasks ─────────────────────────────────────────────────
const taskArgs = z.object({ overdue_only: z.boolean().optional(), include_done: z.boolean().optional(), lead_id: z.string().max(100).optional(), limit: z.number().int().min(1).max(30).optional() });

const listTasks: ToolDefinition = {
  name: "list_tasks",
  description: "Tasks and follow-ups, soonest first. Can show only overdue ones, or the tasks of one lead.",
  parameters: {
    type: "object",
    properties: {
      overdue_only: { type: "boolean", description: "Only open tasks that are past their due date" },
      include_done: { type: "boolean", description: "Include completed tasks" },
      lead_id: { type: "string", description: "Only tasks linked to this lead id" },
      limit: { type: "number", description: "How many to return, 1 to 30 (default 15)" },
    },
  },
  run: (rawArgs, context) => {
    const args = taskArgs.parse(rawArgs ?? {});
    const companyOf = (id: string | null) => context.data.leads.find((lead) => lead.id === id);
    const tasks = context.data.tasks
      .filter((task) => (args.include_done ? true : !task.isDone))
      .filter((task) => (args.lead_id ? task.leadId === args.lead_id : true))
      .filter((task) => (args.overdue_only ? !task.isDone && task.dueAt !== null && new Date(task.dueAt).getTime() < context.now.getTime() : true))
      .sort((a, b) => (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999"));
    return {
      total: tasks.length,
      tasks: tasks.slice(0, args.limit ?? 15).map((task) => {
        const lead = companyOf(task.leadId);
        return {
          title: task.title.slice(0, 120),
          lead_id: lead?.id ?? null,
          company: lead?.company ?? null,
          due: task.dueAt?.slice(0, 10) ?? null,
          overdue: !task.isDone && task.dueAt !== null && new Date(task.dueAt).getTime() < context.now.getTime(),
          priority: task.priority,
          done: task.isDone,
          created_by_automation: task.createdByRule !== null,
        };
      }),
    };
  },
};

// ─── at_risk_deals ──────────────────────────────────────────────
interface Risk {
  lead: Lead;
  reasons: string[];
  severity: number;
}

export function findAtRiskDeals(context: ToolContext): Risk[] {
  const { now, data, model } = context;
  const risks: Risk[] = [];
  for (const lead of data.leads.filter((item) => isOpenStage(item.stage))) {
    const reasons: string[] = [];
    let severity = 0;
    const idle = idleDays(lead, now);
    if (idle > 14) { reasons.push(`no contact for ${idle} days`); severity += 3; }
    else if (idle > 7) { reasons.push(`no contact for ${idle} days`); severity += 2; }
    else if (lead.stage === "Proposal Sent" && idle > 4) { reasons.push(`proposal sent and quiet for ${idle} days`); severity += 2; }

    const overdue = data.tasks.filter((task) => task.leadId === lead.id && !task.isDone && task.dueAt && new Date(task.dueAt).getTime() < now.getTime());
    if (overdue.length > 0) { reasons.push(`${overdue.length} overdue ${overdue.length === 1 ? "task" : "tasks"}`); severity += 2; }

    const chance = winChancePercent(model, lead);
    if (chance !== null && chance < 35 && lead.dealValue >= 10_000) { reasons.push(`learned win chance is only ${chance}%`); severity += 2; }
    if (model === null && lead.aiScore < 45 && lead.dealValue >= 20_000) { reasons.push(`AI score is only ${lead.aiScore} on a large deal`); severity += 1; }

    if (data.emails.some((email) => email.leadId === lead.id && (email.status === "bounced" || email.status === "complained"))) { reasons.push("an email to them bounced or was marked as spam"); severity += 3; }
    // Having no owner is worth mentioning on a deal that already looks shaky, but is not a warning sign on its own.
    if (reasons.length > 0 && lead.assignedTo === null && lead.dealValue >= 10_000) { reasons.push("a sizeable deal with nobody assigned"); severity += 1; }

    if (reasons.length > 0) risks.push({ lead, reasons, severity });
  }
  return risks.sort((a, b) => b.severity * Math.log10(10 + b.lead.dealValue) - a.severity * Math.log10(10 + a.lead.dealValue));
}

const atRiskDeals: ToolDefinition = {
  name: "at_risk_deals",
  description: "Open deals that look like they are slipping, each with the concrete reasons (quiet for too long, overdue tasks, low win chance, bounced email, no owner). Most urgent first.",
  parameters: { type: "object", properties: {} },
  run: (_args, context) => {
    const risks = findAtRiskDeals(context);
    return { total: risks.length, deals: risks.slice(0, 10).map((risk) => ({ ...summarize(risk.lead, context), why: risk.reasons })) };
  },
};

// ─── team_workload ──────────────────────────────────────────────
const teamWorkload: ToolDefinition = {
  name: "team_workload",
  description: "How the open pipeline and tasks are spread across team members, including unassigned deals.",
  parameters: { type: "object", properties: {} },
  run: (_args, context) => {
    const open = context.data.leads.filter((lead) => isOpenStage(lead.stage));
    const row = (name: string, leads: Lead[], userId: string | null) => ({
      name,
      open_deals: leads.length,
      open_value_usd: money(leads.reduce((sum, lead) => sum + lead.dealValue, 0)),
      overdue_tasks: context.data.tasks.filter((task) => userId !== null && !task.isDone && task.dueAt && new Date(task.dueAt).getTime() < context.now.getTime() && leads.some((lead) => lead.id === task.leadId)).length,
    });
    return {
      members: context.data.members.map((member) => ({ role: member.role, ...row(member.name, open.filter((lead) => lead.assignedTo === member.userId), member.userId) })),
      unassigned: row("Unassigned", open.filter((lead) => lead.assignedTo === null), null),
    };
  },
};

export const ASSISTANT_TOOLS: ToolDefinition[] = [pipelineSummary, searchLeads, getLead, listTasks, atRiskDeals, teamWorkload];

/** Runs a tool by name. Bad arguments come back as an error the model can read and correct. */
export function runTool(name: string, args: unknown, context: ToolContext): unknown {
  const tool = ASSISTANT_TOOLS.find((item) => item.name === name);
  if (!tool) return { error: `Unknown tool "${name}".` };
  try {
    return tool.run(args, context);
  } catch (error) {
    return { error: error instanceof z.ZodError ? `Invalid arguments: ${error.issues.map((issue) => `${issue.path.join(".")} ${issue.message}`).join("; ")}` : "The tool failed." };
  }
}
