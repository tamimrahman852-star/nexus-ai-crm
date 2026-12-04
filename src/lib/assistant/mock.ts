import { ASSISTANT_TOOLS, findAtRiskDeals, runTool, type ToolContext } from "@/lib/assistant/tools";
import { winChancePercent } from "@/lib/ml/win-model";
import type { Lead } from "@/types/crm";

/**
 * The built-in assistant. It understands a fixed set of common questions and answers them from the same
 * tools the AI model uses, so the feature works with no API key, in the guest demo, and offline.
 */

const usd = (value: number) => `$${Math.round(value).toLocaleString("en-US")}`;
export const leadRef = (lead: { id: string; company: string }) => `[[lead:${lead.id}|${lead.company}]]`;

interface Answer {
  text: string;
  toolsUsed: string[];
}

interface LeadDetail {
  stage: string;
  value_usd: number;
  owner: string;
  ai_score: number;
  win_chance_percent: number | null;
  idle_days: number;
  buying_signals: string[];
  open_tasks: number;
  overdue_tasks: number;
  emails: { subject: string; status: string; opens: number }[];
}

interface PipelineSummary {
  open_deals: number;
  open_value_usd: number;
  weighted_forecast_usd: number;
  forecast_basis: string;
  won_deals: number;
  lost_deals: number;
  win_rate_percent: number | null;
  by_stage: { stage: string; deals: number; value_usd: number }[];
}

type SearchResult = { total_matches: number; leads: { id: string; company: string; stage: string; value_usd: number; ai_score: number; win_chance_percent: number | null; owner: string; idle_days: number }[] };

export const SUPPORTED_QUESTIONS = [
  "How is the pipeline doing?",
  "Which deals are at risk?",
  "Who haven't we contacted in a while?",
  "What are my overdue tasks?",
  "Which deals are most likely to close?",
  "What are the biggest open deals?",
  "How is work split across the team?",
];

function describeLead(lead: SearchResult["leads"][number], extra?: string): string {
  const chance = lead.win_chance_percent !== null ? `, ${lead.win_chance_percent}% win chance` : `, AI score ${lead.ai_score}`;
  return `- ${leadRef(lead)}: ${usd(lead.value_usd)} in ${lead.stage}${chance}${extra ? `, ${extra}` : ""}`;
}

export function answerOffline(question: string, context: ToolContext): Answer {
  const q = question.toLowerCase();
  const used = new Set<string>();
  const call = <T,>(name: string, args: unknown = {}): T => {
    used.add(name);
    return runTool(name, args, context) as T;
  };
  const done = (text: string): Answer => ({ text, toolsUsed: [...used] });

  if (context.data.leads.length === 0) {
    return done("There are no leads in this workspace yet, so there is nothing to analyze. Add a lead or load the sample data from the Pipeline page, then ask again.");
  }

  // A named company wins over every other intent.
  const named = context.data.leads.find((lead) => lead.company.length > 2 && q.includes(lead.company.toLowerCase()));
  if (named) {
    const lead = call<LeadDetail>("get_lead", { id: named.id });
    const lines = [
      `${leadRef(named)} is in ${lead.stage} for ${usd(lead.value_usd)}, owned by ${lead.owner}.`,
      `- AI score ${lead.ai_score}${lead.win_chance_percent !== null ? `, learned win chance ${lead.win_chance_percent}%` : ""}; last contact ${lead.idle_days} ${lead.idle_days === 1 ? "day" : "days"} ago.`,
    ];
    if (lead.buying_signals.length) lines.push(`- Buying signals: ${lead.buying_signals.slice(0, 3).join("; ")}.`);
    if (lead.open_tasks) lines.push(`- ${lead.open_tasks} open ${lead.open_tasks === 1 ? "task" : "tasks"}${lead.overdue_tasks ? `, ${lead.overdue_tasks} overdue` : ""}.`);
    if (lead.emails.length) lines.push(`- Last email: "${lead.emails[0].subject}" (${lead.emails[0].status}, ${lead.emails[0].opens} opens).`);
    const risk = findAtRiskDeals(context).find((item) => item.lead.id === named.id);
    if (risk) lines.push(`- Watch out: ${risk.reasons.join("; ")}.`);
    return done(lines.join("\n"));
  }

  if (/(risk|slipping|stuck|in danger|trouble|worr)/.test(q)) {
    const result = call<{ total: number; deals: { id: string; company: string; stage: string; value_usd: number; ai_score: number; win_chance_percent: number | null; owner: string; idle_days: number; why: string[] }[] }>("at_risk_deals");
    if (result.total === 0) return done("No open deal looks at risk right now. Everything has recent contact and no overdue tasks.");
    return done([`${result.total} open ${result.total === 1 ? "deal looks" : "deals look"} at risk. The most urgent:`, ...result.deals.slice(0, 5).map((deal) => `${describeLead(deal)} (${deal.why.join("; ")})`)].join("\n"));
  }

  if (/(task|to.?do|follow.?ups?)/.test(q) && /(overdue|late|behind|due|my|open|what)/.test(q)) {
    const overdueOnly = /(overdue|late|behind)/.test(q);
    const result = call<{ total: number; tasks: { title: string; lead_id: string | null; company: string | null; due: string | null; overdue: boolean }[] }>("list_tasks", { overdue_only: overdueOnly, limit: 8 });
    if (result.total === 0) return done(overdueOnly ? "No tasks are overdue." : "There are no open tasks.");
    return done([`${result.total} ${overdueOnly ? "overdue" : "open"} ${result.total === 1 ? "task" : "tasks"}:`, ...result.tasks.map((task) => `- ${task.title}${task.company && task.lead_id ? ` (${leadRef({ id: task.lead_id, company: task.company })})` : ""}${task.due ? `, due ${task.due}` : ""}${task.overdue ? " (overdue)" : ""}`)].join("\n"));
  }

  if (/(idle|quiet|haven.?t|have not|not contacted|gone cold|\bcold\b|no (contact|reply|response)|ignored|neglect)/.test(q)) {
    const result = call<SearchResult>("search_leads", { idle_days_over: 7, sort_by: "idle_days", limit: 8 });
    if (result.total_matches === 0) return done("Every open lead has been contacted in the last week.");
    return done([`${result.total_matches} open ${result.total_matches === 1 ? "lead has" : "leads have"} had no contact for over a week. Longest quiet first:`, ...result.leads.slice(0, 6).map((lead) => describeLead(lead, `quiet for ${lead.idle_days} days`))].join("\n"));
  }

  if (/(biggest|largest|highest.value|most valuable|top deals?)/.test(q)) {
    const result = call<SearchResult>("search_leads", { sort_by: "value", limit: 5 });
    return done(["The largest open deals:", ...result.leads.map((lead) => describeLead(lead))].join("\n"));
  }

  if (/(likely|best|hot|hottest|top|promising|close soon|most winnable)/.test(q)) {
    const result = call<SearchResult>("search_leads", { sort_by: "win_chance", limit: 5 });
    const basis = context.model ? "learned win chance" : "AI score";
    return done([`The open deals most likely to close, by ${basis}:`, ...result.leads.map((lead) => describeLead(lead))].join("\n"));
  }

  if (/(team|workload|work split|capacity|who is|who has|reps?\b|assigned|balanced)/.test(q)) {
    const result = call<{ members: { name: string; role: string; open_deals: number; open_value_usd: number; overdue_tasks: number }[]; unassigned: { open_deals: number; open_value_usd: number } }>("team_workload");
    const lines = result.members.filter((member) => member.role !== "viewer").map((member) => `- ${member.name}: ${member.open_deals} open ${member.open_deals === 1 ? "deal" : "deals"} worth ${usd(member.open_value_usd)}`);
    lines.push(`- Unassigned: ${result.unassigned.open_deals} ${result.unassigned.open_deals === 1 ? "deal" : "deals"} worth ${usd(result.unassigned.open_value_usd)}`);
    return done(["How the open pipeline is spread across the team:", ...lines].join("\n"));
  }

  if (/(pipeline|summary|overview|forecast|revenue|win rate|status|how (are|is) (we|it|things)|doing)/.test(q)) {
    const s = call<PipelineSummary>("pipeline_summary");
    const stages = s.by_stage.filter((stage) => stage.deals > 0).map((stage) => `- ${stage.stage}: ${stage.deals} ${stage.deals === 1 ? "deal" : "deals"}, ${usd(stage.value_usd)}`);
    return done([
      `${s.open_deals} open deals worth ${usd(s.open_value_usd)}; the probability-weighted forecast is ${usd(s.weighted_forecast_usd)} (based on ${s.forecast_basis}).`,
      s.win_rate_percent === null ? "No deals have closed yet, so there is no win rate." : `Win rate: ${s.win_rate_percent}% (${s.won_deals} won, ${s.lost_deals} lost).`,
      "By stage:",
      ...stages,
    ].join("\n"));
  }

  return done(["I can answer these without an AI key:", ...SUPPORTED_QUESTIONS.map((item) => `- ${item}`), "", "Or ask about a company by name. Connect an AI provider (Gemini or OpenAI) to ask anything in your own words."].join("\n"));
}

// Used by the UI to explain what the tools can do.
export const TOOL_NAMES = ASSISTANT_TOOLS.map((tool) => tool.name);
export { winChancePercent };
export type { Lead };
