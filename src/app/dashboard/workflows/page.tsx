"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { getBrowserClient } from "@/lib/supabase/client";

const TRIGGERS = {
  order_created: { label: "A new order arrives", number: "Total is at least", text: "" },
  review_created: { label: "A new review arrives", number: "Stars are at most", text: "Contains word (optional)" },
  stock_low: { label: "Stock drops", number: "To this level or below", text: "" },
  message_received: { label: "A message or comment arrives", number: "", text: "Contains word (optional)" },
};
type Trigger = keyof typeof TRIGGERS;
interface Step { action: keyof typeof ACTIONS; delay_hours: number }
const ACTIONS = { notify: "Notify owners and admins", ticket: "Open a support ticket", urgent_ticket: "Open an urgent ticket", webhook: "Call my webhooks" };
interface Rule { id: string; name: string; trigger: Trigger; number_value: number | null; text_value: string; action: keyof typeof ACTIONS; active: boolean; runs: number; steps: Step[] }

export default function WorkflowsPage() {
  const { mode, workspaceId, isAdmin } = useCrm();
  const [rules, setRules] = useState<Rule[] | null>(null);
  const [trigger, setTrigger] = useState<Trigger>("order_created");
  const [steps, setSteps] = useState<Step[]>([]);

  const load = useCallback(async () => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    const { data, error } = await db.from("commerce_rules").select("*").eq("workspace_id", workspaceId).order("created_at");
    if (error) toast.error("Workflows could not be loaded.");
    setRules((data ?? []) as Rule[]);
  }, [mode, workspaceId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = Object.fromEntries(new FormData(element)) as Record<string, string>;
    const { error } = (await getBrowserClient()?.from("commerce_rules").insert({ workspace_id: workspaceId, name: form.name, trigger, action: form.action, number_value: form.number ? Number(form.number) : null, text_value: form.text?.trim() ?? "", steps })) ?? {};
    if (error) return void toast.error("The workflow was not saved.");
    element.reset();
    setSteps([]);
    await load();
  }

  async function change(id: string, active: boolean | null) {
    const table = getBrowserClient()?.from("commerce_rules");
    if (!table || (active === null && !window.confirm("Delete this workflow?"))) return;
    const { error } = await (active === null ? table.delete().eq("id", id) : table.update({ active }).eq("id", id));
    if (error) toast.error("Not saved.");
    await load();
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">Workflows need a real account.</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Store workflows</h1>
      {isAdmin && (
        <Card>
          <CardContent>
            <form onSubmit={create} className="space-y-2 text-sm">
              <Input name="name" required maxLength={100} placeholder="Workflow name" />
              <label className="block">When
                <select className="mt-1 block w-full rounded-md border bg-background p-2" value={trigger} onChange={(e) => setTrigger(e.target.value as Trigger)}>
                  {Object.entries(TRIGGERS).map(([key, t]) => <option key={key} value={key}>{t.label}</option>)}
                </select>
              </label>
              {TRIGGERS[trigger].number && <Input key={`n-${trigger}`} name="number" type="number" min={0} step="any" required placeholder={TRIGGERS[trigger].number} aria-label={TRIGGERS[trigger].number} />}
              {TRIGGERS[trigger].text && <Input key={`t-${trigger}`} name="text" maxLength={100} placeholder={TRIGGERS[trigger].text} aria-label={TRIGGERS[trigger].text} />}
              <label className="block">Then
                <select name="action" className="mt-1 block w-full rounded-md border bg-background p-2">
                  {Object.entries(ACTIONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              {steps.map((step, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2 rounded-md border p-2">
                  Wait
                  <Input type="number" min={0} max={720} step={1} className="w-20" aria-label="Hours to wait" value={step.delay_hours} onChange={(e) => setSteps(steps.map((s, n) => (n === i ? { ...s, delay_hours: Math.min(Math.max(Math.trunc(Number(e.target.value)), 0), 720) } : s)))} />
                  hours, then
                  <select aria-label="Next action" className="rounded-md border bg-background p-2" value={step.action} onChange={(e) => setSteps(steps.map((s, n) => (n === i ? { ...s, action: e.target.value as Step["action"] } : s)))}>
                    {Object.entries(ACTIONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                  </select>
                  <Button type="button" size="sm" variant="ghost" aria-label="Remove step" onClick={() => setSteps(steps.filter((_, n) => n !== i))}>×</Button>
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                {steps.length < 5 && <Button type="button" variant="outline" onClick={() => setSteps([...steps, { action: "notify", delay_hours: 24 }])}>Add step</Button>}
                <Button type="submit">Create workflow</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
      {rules?.length === 0 && <p className="rounded-md border p-4 text-sm text-muted-foreground">No workflows yet.</p>}
      {rules?.map((r) => (
        <div key={r.id} className="space-y-1 rounded-md border p-3 text-sm">
          <p className="font-medium">{r.name}</p>
          {/* The flow from top to bottom. */}
          <ol className="space-y-1">
            {[
              `When: ${TRIGGERS[r.trigger].label}${r.number_value != null ? ` (${TRIGGERS[r.trigger].number.toLowerCase()} ${r.number_value})` : ""}${r.text_value ? ` with “${r.text_value}”` : ""}`,
              ACTIONS[r.action],
              ...(r.steps ?? []).map((s) => `${s.delay_hours ? `After ${s.delay_hours} hours: ` : ""}${ACTIONS[s.action]}`),
            ].map((label, i) => (
              <li key={i}>
                {i > 0 && <span aria-hidden className="block pl-4 text-muted-foreground">↓</span>}
                <span className="block rounded-md border bg-muted px-3 py-2">{label}</span>
              </li>
            ))}
          </ol>
          <p className="text-muted-foreground">Ran {r.runs} times</p>
          {isAdmin && (
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2"><Switch checked={r.active} onCheckedChange={(v) => void change(r.id, v)} />Active</label>
              <Button size="sm" variant="ghost" onClick={() => void change(r.id, null)}>Delete</Button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
