"use client";

import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Loader2, Play, Plus, Trash2, Zap } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useCrm } from "@/components/crm/crm-provider";
import { DataGate } from "@/components/crm/data-gate";
import { daysSince, formatCurrency, timeAgo } from "@/lib/demo-data";
import { isOpenStage, type AutomationAction, type AutomationRule, type AutomationTrigger, type Lead, type NewRule } from "@/types/crm";

const BUILDER_TRIGGERS: { value: AutomationTrigger; label: string; unit: string | null; defaultValue: number }[] = [
  { value: "idle_days", label: "Lead is idle for more than…", unit: "days", defaultValue: 3 },
  { value: "deal_value_over", label: "Deal value is over…", unit: "USD", defaultValue: 10000 },
  { value: "score_over", label: "AI score is above…", unit: "points", defaultValue: 85 },
  { value: "new_lead", label: "A new lead is created", unit: null, defaultValue: 0 },
];

const ACTIONS: { value: AutomationAction; label: string }[] = [
  { value: "draft_followup", label: "Draft a follow-up email" },
  { value: "flag_high_priority", label: "Flag as High Priority" },
  { value: "notify_owner", label: "Notify the deal owner" },
  { value: "create_task", label: "Create a follow-up task" },
  { value: "assign_owner", label: "Assign to the next rep" },
];

const ACTION_LABEL: Record<AutomationAction, string> = {
  draft_followup: "Draft a follow-up email",
  flag_high_priority: "Flag as High Priority",
  notify_owner: "Notify the deal owner",
  assign_owner: "Assign to the next rep",
  move_stage: "Move to the next stage",
  create_task: "Create a follow-up task",
};

/** Actions the engine performs for real. Older rules with other actions are kept but never run. */
const RUNNABLE_ACTIONS = new Set<AutomationAction>(["draft_followup", "flag_high_priority", "notify_owner", "create_task", "assign_owner"]);

function describeTrigger(rule: Pick<AutomationRule, "triggerType" | "triggerValue">): string {
  const value = rule.triggerValue ?? 0;
  switch (rule.triggerType) {
    case "idle_days":
      return `Lead is idle for more than ${value} days`;
    case "deal_value_over":
      return `Deal value is over ${formatCurrency(value)}`;
    case "score_over":
      return `AI score is above ${value}`;
    case "new_lead":
      return "A new lead is created";
    case "stage_entered":
      return "Lead enters Proposal Sent";
  }
}

/** Which open leads currently satisfy a rule's trigger. Mirrors the engine in supabase/migrations. */
function matchLeads(rule: AutomationRule, leads: Lead[], now: Date): Lead[] {
  const value = rule.triggerValue ?? 0;
  return leads.filter((lead) => {
    if (!isOpenStage(lead.stage)) return false;
    if (rule.actionType === "assign_owner" && lead.assignedTo !== null) return false;
    switch (rule.triggerType) {
      case "idle_days":
        return daysSince(lead.lastActivityAt, now) > value;
      case "deal_value_over":
        return lead.dealValue > value;
      case "score_over":
        return lead.aiScore > value;
      case "new_lead":
        return lead.stage === "New" && new Date(lead.createdAt).getTime() >= new Date(rule.createdAt).getTime();
      case "stage_entered":
        return lead.stage === "Proposal Sent";
    }
  });
}

export default function AutomationsPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Automations</h1>
        <p className="text-sm text-muted-foreground">Rules that keep deals moving. Each rule shows which leads it would act on right now.</p>
      </div>
      <DataGate>
        <AutomationsContent />
      </DataGate>
    </div>
  );
}

function AutomationsContent() {
  const { rules, leads, runs, now, canWrite, isAdmin, createRule, toggleRule, deleteRule, runAutomationsNow } = useCrm();
  const [running, setRunning] = useState(false);

  const [triggerType, setTriggerType] = useState<AutomationTrigger>("idle_days");
  const [threshold, setThreshold] = useState("3");
  const [actionType, setActionType] = useState<AutomationAction>("draft_followup");
  const [name, setName] = useState("");

  const builderTrigger = BUILDER_TRIGGERS.find((item) => item.value === triggerType) ?? BUILDER_TRIGGERS[0];

  const matches = useMemo(() => {
    const result = new Map<string, Lead[]>();
    for (const rule of rules) result.set(rule.id, matchLeads(rule, leads, now));
    return result;
  }, [rules, leads, now]);

  const activeCount = rules.filter((rule) => rule.isActive).length;
  const totalRuns = rules.reduce((sum, rule) => sum + rule.runsCount, 0);
  const leadsAffected = new Set(
    rules.filter((rule) => rule.isActive).flatMap((rule) => (matches.get(rule.id) ?? []).map((lead) => lead.id)),
  ).size;

  async function handleRunNow() {
    setRunning(true);
    try {
      const fired = await runAutomationsNow();
      toast.success(
        fired === 0
          ? "Nothing new to do. Every matching lead was already handled."
          : `Ran ${fired} ${fired === 1 ? "action" : "actions"}. Check the bell, Tasks, and each lead's timeline.`,
      );
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The rules could not be run. Try again.");
    } finally {
      setRunning(false);
    }
  }

  async function handleToggle(rule: AutomationRule, isActive: boolean) {
    try {
      await toggleRule(rule.id, isActive);
      toast.success(`${rule.name} turned ${isActive ? "on" : "off"}`);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The rule could not be updated. Try again.");
    }
  }

  async function handleDelete(rule: AutomationRule) {
    try {
      await deleteRule(rule.id);
      toast.success(`Deleted "${rule.name}"`);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The rule could not be deleted. Try again.");
    }
  }

  function handleTriggerChange(value: AutomationTrigger) {
    setTriggerType(value);
    const next = BUILDER_TRIGGERS.find((item) => item.value === value);
    if (next) setThreshold(String(next.defaultValue));
  }

  async function handleAddRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const needsValue = builderTrigger.unit !== null;
    const parsed = Number(threshold);
    if (needsValue && (!Number.isFinite(parsed) || parsed < 0)) {
      toast.error(`Enter a number of ${builderTrigger.unit} that is 0 or more.`);
      return;
    }

    const triggerValue = needsValue ? parsed : null;
    const triggerText = describeTrigger({ triggerType, triggerValue });
    const rule: NewRule = {
      name: (name.trim() || `${ACTION_LABEL[actionType]} (${triggerText.toLowerCase()})`).slice(0, 120),
      description: `${triggerText}. Action: ${ACTION_LABEL[actionType].toLowerCase()}.`,
      triggerType,
      triggerValue,
      actionType,
      isActive: true,
    };

    try {
      await createRule(rule);
      setName("");
      toast.success("Rule added and turned on");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The rule could not be saved. Try again.");
    }
  }

  return (
    <div className="space-y-6">
      <section aria-label="Automation summary" className="grid gap-4 sm:grid-cols-3">
        {[
          { label: "Active rules", value: `${activeCount} of ${rules.length}` },
          { label: "Leads matched right now", value: String(leadsAffected) },
          { label: "Total runs", value: String(totalRuns) },
        ].map((stat) => (
          <Card key={stat.label}>
            <CardContent className="p-5">
              <p className="text-sm text-muted-foreground">{stat.label}</p>
              <p className="mt-1 text-3xl font-semibold tabular-nums tracking-tight">{stat.value}</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <Card>
        <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-medium">Run rules now</p>
            <p className="text-sm text-muted-foreground">
              Rules also run on their own every 15 minutes in the database. Each rule acts once per lead and situation, so running twice never duplicates work.
            </p>
          </div>
          <Button onClick={handleRunNow} disabled={running || activeCount === 0 || !canWrite} className="shrink-0 bg-indigo-600 text-white hover:bg-indigo-500">
            {running ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Play className="size-4" aria-hidden />}
            Run all active rules
          </Button>
        </CardContent>
      </Card>

      {!isAdmin && (
        <p className="rounded-md border bg-muted/50 p-3 text-sm text-muted-foreground">Only owners and admins can create, turn on or off, and delete rules. Everyone with edit access can run them.</p>
      )}

      {isAdmin && (
      <Card>
        <CardHeader>
          <CardTitle>Build a rule</CardTitle>
          <CardDescription>Pick a trigger and an action. The rule is saved and turned on immediately.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleAddRule} className="grid gap-3 md:grid-cols-[1.4fr_8rem_1.2fr]">
            <div className="space-y-1.5">
              <label htmlFor="rule-trigger" className="text-sm font-medium">
                When
              </label>
              <Select value={triggerType} onValueChange={(value) => handleTriggerChange(value as AutomationTrigger)}>
                <SelectTrigger id="rule-trigger" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BUILDER_TRIGGERS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rule-threshold" className="text-sm font-medium">
                {builderTrigger.unit ? `Value (${builderTrigger.unit})` : "Value"}
              </label>
              <Input
                id="rule-threshold"
                type="number"
                min={0}
                inputMode="numeric"
                value={builderTrigger.unit ? threshold : ""}
                onChange={(event) => setThreshold(event.target.value)}
                disabled={!builderTrigger.unit}
                placeholder={builderTrigger.unit ? undefined : "Not needed"}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="rule-action" className="text-sm font-medium">
                Then
              </label>
              <Select value={actionType} onValueChange={(value) => setActionType(value as AutomationAction)}>
                <SelectTrigger id="rule-action" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ACTIONS.map((item) => (
                    <SelectItem key={item.value} value={item.value}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5 md:col-span-3 md:grid md:grid-cols-[1fr_auto] md:items-end md:gap-3 md:space-y-0">
              <div className="space-y-1.5">
                <label htmlFor="rule-name" className="text-sm font-medium">
                  Rule name (optional)
                </label>
                <Input id="rule-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} placeholder="Name this rule" />
              </div>
              <Button type="submit" className="mt-2 bg-indigo-600 text-white hover:bg-indigo-500 md:mt-0">
                <Plus className="size-4" aria-hidden />
                Add rule
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
      )}

      <section aria-label="Automation rules" className="space-y-3">
        {rules.length === 0 && (
          <Card>
            <CardContent className="py-10 text-center text-sm text-muted-foreground">
              No rules yet. Use the builder above to create your first automation.
            </CardContent>
          </Card>
        )}

        {rules.map((rule) => {
          const matched = matches.get(rule.id) ?? [];
          const handledLeadIds = new Set(runs.filter((run) => run.ruleId === rule.id).map((run) => run.leadId));
          const waiting = matched.filter((lead) => !handledLeadIds.has(lead.id)).length;
          const visible = matched.slice(0, 4);
          const extra = matched.length - visible.length;
          return (
            <Card key={rule.id} className={rule.isActive ? undefined : "opacity-70"}>
              <CardContent className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <div className="min-w-0 flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-semibold">{rule.name}</h2>
                    <Badge variant={rule.isActive ? "default" : "secondary"}>{rule.isActive ? "On" : "Off"}</Badge>
                  </div>
                  <p className="text-sm text-muted-foreground">{rule.description}</p>
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                    <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                      <Zap className="size-3.5" aria-hidden />
                      {describeTrigger(rule)}
                    </span>
                    <span className="text-muted-foreground">then {ACTION_LABEL[rule.actionType].toLowerCase()}</span>
                  </p>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-xs text-muted-foreground">
                      {matched.length === 0
                        ? "No leads match right now"
                        : `Matches ${matched.length} ${matched.length === 1 ? "lead" : "leads"}${rule.isActive && RUNNABLE_ACTIONS.has(rule.actionType) ? ` (${waiting} waiting to run)` : ""}:`}
                    </span>
                    {visible.map((lead) => (
                      <Badge key={lead.id} variant="outline" className="font-normal">
                        {lead.company}
                      </Badge>
                    ))}
                    {extra > 0 && <span className="text-xs text-muted-foreground">+{extra} more</span>}
                  </div>

                  {!RUNNABLE_ACTIONS.has(rule.actionType) && (
                    <p className="text-xs text-amber-600 dark:text-amber-400">This action is not supported yet, so the rule will not run. Delete it and create a new one.</p>
                  )}
                  <p className="text-xs text-muted-foreground">
                    {rule.runsCount} runs · {rule.lastRunAt ? `last ran ${timeAgo(rule.lastRunAt, now)}` : "has not run yet"}
                  </p>
                </div>

                <div className="flex items-center gap-3 sm:flex-col sm:items-end">
                  <Switch
                    checked={rule.isActive}
                    disabled={!isAdmin}
                    onCheckedChange={(checked) => void handleToggle(rule, checked)}
                    aria-label={`${rule.isActive ? "Turn off" : "Turn on"} ${rule.name}`}
                  />
                  {isAdmin && (
                    <Button variant="ghost" size="sm" onClick={() => void handleDelete(rule)} aria-label={`Delete ${rule.name}`}>
                      <Trash2 className="size-4" aria-hidden />
                      Delete
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Recent runs</CardTitle>
          <CardDescription>What the engine actually did, newest first.</CardDescription>
        </CardHeader>
        <CardContent>
          {runs.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing has run yet. Select &quot;Run all active rules&quot; to try it.</p>
          ) : (
            <ul className="divide-y">
              {runs.slice(0, 10).map((run) => {
                const rule = rules.find((item) => item.id === run.ruleId);
                const lead = leads.find((item) => item.id === run.leadId);
                return (
                  <li key={run.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                    <span className="min-w-0">
                      <span className="font-medium">{rule?.name ?? "Deleted rule"}</span>
                      <span className="text-muted-foreground">
                        {" "}
                        on {lead?.company ?? "a deleted lead"}: {ACTION_LABEL[run.actionType].toLowerCase()}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(run.createdAt, now)}</span>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
