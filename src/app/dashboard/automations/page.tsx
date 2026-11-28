"use client";

import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Plus, Trash2, Zap } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { daysSince, demoAutomationRules, demoLeads, formatCurrency, timeAgo } from "@/lib/demo-data";
import type { AutomationAction, AutomationRule, AutomationTrigger, Lead } from "@/types/crm";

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
  { value: "assign_owner", label: "Assign to the next rep" },
];

const ACTION_LABEL: Record<AutomationAction, string> = {
  draft_followup: "Draft a follow-up email",
  flag_high_priority: "Flag as High Priority",
  notify_owner: "Notify the deal owner",
  assign_owner: "Assign to the next rep",
  move_stage: "Move to the next stage",
};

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

/** Which leads a rule would act on right now. */
function matchLeads(rule: AutomationRule, leads: Lead[]): Lead[] {
  const value = rule.triggerValue ?? 0;
  switch (rule.triggerType) {
    case "idle_days":
      return leads.filter((lead) => lead.stage !== "Won" && daysSince(lead.lastActivityAt) > value);
    case "deal_value_over":
      return leads.filter((lead) => lead.stage !== "Won" && lead.dealValue > value);
    case "score_over":
      return leads.filter((lead) => lead.stage !== "Won" && lead.aiScore > value);
    case "new_lead":
      return leads.filter((lead) => lead.stage === "New");
    case "stage_entered":
      return leads.filter((lead) => lead.stage === "Proposal Sent");
  }
}

export default function AutomationsPage() {
  const [rules, setRules] = useState<AutomationRule[]>(demoAutomationRules);

  const [triggerType, setTriggerType] = useState<AutomationTrigger>("idle_days");
  const [threshold, setThreshold] = useState("3");
  const [actionType, setActionType] = useState<AutomationAction>("draft_followup");
  const [name, setName] = useState("");

  const builderTrigger = BUILDER_TRIGGERS.find((item) => item.value === triggerType) ?? BUILDER_TRIGGERS[0];

  const matches = useMemo(() => {
    const result = new Map<string, Lead[]>();
    for (const rule of rules) result.set(rule.id, matchLeads(rule, demoLeads));
    return result;
  }, [rules]);

  const activeCount = rules.filter((rule) => rule.isActive).length;
  const totalRuns = rules.reduce((sum, rule) => sum + rule.runsCount, 0);
  const leadsAffected = new Set(
    rules.filter((rule) => rule.isActive).flatMap((rule) => (matches.get(rule.id) ?? []).map((lead) => lead.id)),
  ).size;

  function toggleRule(id: string, isActive: boolean) {
    setRules((current) => current.map((rule) => (rule.id === id ? { ...rule, isActive } : rule)));
    const rule = rules.find((item) => item.id === id);
    if (rule) toast.success(`${rule.name} turned ${isActive ? "on" : "off"}`);
  }

  function deleteRule(id: string) {
    const rule = rules.find((item) => item.id === id);
    setRules((current) => current.filter((item) => item.id !== id));
    if (rule) toast.success(`Deleted "${rule.name}"`);
  }

  function handleTriggerChange(value: AutomationTrigger) {
    setTriggerType(value);
    const next = BUILDER_TRIGGERS.find((item) => item.value === value);
    if (next) setThreshold(String(next.defaultValue));
  }

  function handleAddRule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const needsValue = builderTrigger.unit !== null;
    const parsed = Number(threshold);
    if (needsValue && (!Number.isFinite(parsed) || parsed < 0)) {
      toast.error(`Enter a number of ${builderTrigger.unit} that is 0 or more.`);
      return;
    }

    const triggerValue = needsValue ? parsed : null;
    const description = `${describeTrigger({ triggerType, triggerValue })}. Action: ${ACTION_LABEL[actionType].toLowerCase()}.`;
    const trimmedName = name.trim() || `${ACTION_LABEL[actionType]} (${describeTrigger({ triggerType, triggerValue }).toLowerCase()})`;

    const rule: AutomationRule = {
      id: `rule-custom-${rules.length + 1}-${Date.now()}`,
      name: trimmedName.slice(0, 120),
      description,
      triggerType,
      triggerValue,
      actionType,
      isActive: true,
      runsCount: 0,
      lastRunAt: null,
    };

    setRules((current) => [rule, ...current]);
    setName("");
    toast.success("Rule added and turned on");
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Automations</h1>
        <p className="text-sm text-muted-foreground">Rules that keep deals moving. Each rule shows which leads it would act on right now.</p>
      </div>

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
        <CardHeader>
          <CardTitle>Build a rule</CardTitle>
          <CardDescription>Pick a trigger and an action. The rule is saved for this session and turned on immediately.</CardDescription>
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
                      {matched.length === 0 ? "No leads match right now" : `Matches ${matched.length} ${matched.length === 1 ? "lead" : "leads"}:`}
                    </span>
                    {visible.map((lead) => (
                      <Badge key={lead.id} variant="outline" className="font-normal">
                        {lead.company}
                      </Badge>
                    ))}
                    {extra > 0 && <span className="text-xs text-muted-foreground">+{extra} more</span>}
                  </div>

                  <p className="text-xs text-muted-foreground">
                    {rule.runsCount} runs · {rule.lastRunAt ? `last ran ${timeAgo(rule.lastRunAt)}` : "has not run yet"}
                  </p>
                </div>

                <div className="flex items-center gap-3 sm:flex-col sm:items-end">
                  <Switch
                    checked={rule.isActive}
                    onCheckedChange={(checked) => toggleRule(rule.id, checked)}
                    aria-label={`${rule.isActive ? "Turn off" : "Turn on"} ${rule.name}`}
                  />
                  <Button variant="ghost" size="sm" onClick={() => deleteRule(rule.id)} aria-label={`Delete ${rule.name}`}>
                    <Trash2 className="size-4" aria-hidden />
                    Delete
                  </Button>
                </div>
              </CardContent>
            </Card>
          );
        })}
      </section>
    </div>
  );
}
