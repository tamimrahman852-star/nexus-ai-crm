"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { InquiriesCard, type Inquiry } from "@/components/commerce/inquiries-card";
import { PlatformCharts, type Daily } from "@/components/commerce/platform-charts";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

interface Plan { key: string; name: string; monthly_usd: number | null; yearly_usd: number | null; daily_credits: number | null; monthly_credits: number | null; enabled: boolean }
interface Data { summary: Record<string, number>; plans: Plan[]; daily: Daily; limits: boolean; keys: { gemini: boolean; openai: boolean }; setup: { name: string; missing: string[] }[]; live: boolean; enforceCredits: boolean; payments: { tran_id: string; plan: string; plan_key: string | null; amount: number; status: string; created_at: string }[]; codes: { code: string; percent: number; max_uses: number | null; expires_on: string | null; active: boolean }[]; inquiries: Inquiry[]; ai: Record<string, number | null> & { ai_disabled: boolean; ai_provider: string; ai_model: string; ai_small_model: string }; ai_usd: number | null; fee_usd: number; fee_percent: number }
const today = () => new Date().toISOString().slice(0, 10);
const usd = (n: number) => `$${Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
const BUDGETS = [["daily_usd", "Daily budget $"], ["monthly_usd", "Monthly budget $"], ["free_monthly_usd", "Free users a month $"], ["daily_requests", "Requests a day"]] as const;
const FIELDS = [["monthly_usd", "Month $"], ["yearly_usd", "Year $"], ["daily_credits", "Credits/day"], ["monthly_credits", "Credits/month"]] as const;

export default function AdminPage() {
  const [from, setFrom] = useState(`${today().slice(0, 7)}-01`);
  const [to, setTo] = useState(today());
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const response = await fetch(`/api/admin?from=${from}&to=${to}`).catch(() => null);
    const body = await response?.json().catch(() => null);
    if (response?.ok) setData(body);
    setError(response?.ok ? "" : (body?.error ?? "Could not be loaded."));
  }, [from, to]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function send(body: object) {
    const response = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    if (response?.ok) toast.success("Saved");
    else toast.error((await response?.json().catch(() => null))?.error ?? "Not saved.");
    await load();
  }

  function submit(event: FormEvent<HTMLFormElement>, build: (form: Record<string, string>) => object) {
    event.preventDefault();
    void send(build(Object.fromEntries(new FormData(event.currentTarget)) as Record<string, string>));
  }

  if (error) return <p className="text-sm text-muted-foreground">{error}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  const s = data.summary;
  const profit = s.revenue_usd - data.fee_usd - (data.ai_usd ?? 0) - s.expenses_usd;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Platform revenue and profit</h1>
      <div className="flex flex-wrap gap-2">
        <Input type="date" className="w-auto" aria-label="From" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} />
        <Input type="date" className="w-auto" aria-label="To" value={to} min={from} onChange={(e) => e.target.value && setTo(e.target.value)} />
      </div>
      <dl className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
        {([["Money received", usd(s.revenue_usd)], [`Payment fee (est. ${data.fee_percent}%)`, usd(data.fee_usd)], ["AI cost (est.)", data.ai_usd == null ? "Set AI prices" : usd(data.ai_usd)], ["Recorded expenses", usd(s.expenses_usd)], [data.ai_usd == null ? "Profit before AI cost" : "Estimated profit", usd(profit)], ["Monthly recurring", usd(s.mrr_usd)], ["Paid workspaces", `${s.paid_workspaces} of ${s.workspaces}`], ["Payments", s.payments]] as const).map(([label, value]) => (
          <div key={label} className="rounded-md border p-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="text-lg font-semibold break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-muted-foreground">Yearly payments count in full on the day received; monthly recurring spreads them. Taxes and refunds are not included unless you record them as expenses.</p>

      <PlatformCharts daily={data.daily} from={from} to={to} />

      <Card>
        <CardHeader><CardTitle>Setup check</CardTitle></CardHeader>
        <CardContent className="space-y-1 text-sm">
          {data.setup.map((c) => (
            <p key={c.name} className="break-words">{c.missing.length ? "❌" : "✅"} {c.name}{c.missing.length > 0 && <span className="text-muted-foreground"> · add {c.missing.join(", ")}</span>}</p>
          ))}
          <p className="pt-2 text-muted-foreground">Payments are in {data.live ? "LIVE" : "test"} mode. AI credit limits are {data.enforceCredits ? "on" : "off"}. A tick means the setting exists, not that the key was tried.</p>
        </CardContent>
      </Card>

      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={data.limits} onChange={(e) => void send({ action: "limits", on: e.target.checked })} />Enforce plan limits on store connections and team members</label>

      <Card>
        <CardHeader><CardTitle>AI safety</CardTitle></CardHeader>
        <CardContent>
          <form key={JSON.stringify(data.ai)} className="space-y-2 text-sm" onSubmit={(e) => submit(e, (f) => ({ action: "ai", ai_disabled: f.ai_disabled === "on", ...Object.fromEntries(BUDGETS.map(([name]) => [name, f[name] === "" ? null : Number(f[name])])) }))}>
            <label className="flex items-center gap-2 font-medium"><input type="checkbox" name="ai_disabled" defaultChecked={data.ai.ai_disabled} />Stop all AI requests</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {BUDGETS.map(([name, label]) => <label key={name} className="block">{label}<Input name={name} type="number" min={0} step={name === "daily_requests" ? "1" : "0.01"} defaultValue={data.ai[name] ?? ""} /></label>)}
            </div>
            <p className="text-muted-foreground">Empty means no limit. Dollar budgets need the AI price variables; the request limit works without them. Requests already in progress can pass a limit slightly.</p>
            <Button type="submit">Save</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Discount codes</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <form className="grid gap-2 sm:grid-cols-5" onSubmit={(e) => submit(e, (f) => ({ action: "code", code: f.code, percent: Number(f.percent), max_uses: f.max_uses ? Number(f.max_uses) : null, expires_on: f.expires_on || null, active: true }))}>
            <Input name="code" required minLength={3} maxLength={30} placeholder="CODE" aria-label="Code" />
            <Input name="percent" type="number" required min={1} max={90} placeholder="% off" aria-label="Percent off" />
            <Input name="max_uses" type="number" min={1} placeholder="Max uses" aria-label="Maximum uses" />
            <Input name="expires_on" type="date" aria-label="Last valid day" />
            <Button type="submit">Save</Button>
          </form>
          {data.codes.map((c) => (
            <div key={c.code} className="flex items-center justify-between gap-2 rounded-md border p-2">
              <span className="min-w-0 break-all">{c.code} · {c.percent}% · {c.max_uses ? `${c.max_uses} uses max` : "unlimited uses"}{c.expires_on && ` · until ${c.expires_on}`}</span>
              <Button size="sm" variant="ghost" onClick={() => void send({ action: "code", ...c, active: !c.active })}>{c.active ? "Turn off" : "Turn on"}</Button>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Payments and refunds</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p className="text-muted-foreground">Send the money back in the SSLCommerz merchant panel first, then record it here. Recording removes the plan time, credits or add-on.</p>
          {data.payments.length === 0 && <p>No payments yet.</p>}
          {data.payments.map((p) => (
            <div key={p.tran_id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-2">
              <span className="min-w-0 break-all">BDT {p.amount} · {p.plan_key ?? p.plan} · {p.status}<span className="block text-muted-foreground">{new Date(p.created_at).toLocaleDateString()} · {p.tran_id}</span></span>
              {(p.status === "paid" || p.status === "review") && <Button size="sm" variant="ghost" onClick={() => { if (window.confirm("Record this as refunded? It cannot be undone.")) void send({ action: "refund", tran: p.tran_id }); }}>Refunded</Button>}
            </div>
          ))}
        </CardContent>
      </Card>

      <InquiriesCard inquiries={data.inquiries} save={send} />

      <Card>
        <CardHeader><CardTitle>AI provider and models</CardTitle></CardHeader>
        <CardContent>
          <form key={`${data.ai.ai_provider}|${data.ai.ai_model}|${data.ai.ai_small_model}`} className="space-y-2 text-sm" onSubmit={(e) => submit(e, (f) => ({ action: "models", ai_provider: f.ai_provider, ai_model: f.ai_model, ai_small_model: f.ai_small_model }))}>
            <label className="block">Provider
              <select name="ai_provider" defaultValue={data.ai.ai_provider} className="mt-1 block w-full rounded-md border bg-background p-2">
                <option value="">From environment variables</option>
                <option value="gemini">Gemini{!data.keys.gemini && " (no API key set)"}</option>
                <option value="openai">OpenAI{!data.keys.openai && " (no API key set)"}</option>
              </select>
            </label>
            <label className="block">Main model<Input name="ai_model" maxLength={80} defaultValue={data.ai.ai_model} placeholder="Empty: environment or default" /></label>
            <label className="block">Cheaper model for routine tasks<Input name="ai_small_model" maxLength={80} defaultValue={data.ai.ai_small_model} placeholder="Optional" /></label>
            <p className="text-muted-foreground">API keys stay in environment variables. Changes reach every server within a minute. Clear the model names when you change provider.</p>
            <Button type="submit">Save</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Add an expense (hosting, database, email)</CardTitle></CardHeader>
        <CardContent>
          <form className="grid gap-2 sm:grid-cols-4" onSubmit={(e) => submit(e, (f) => ({ action: "expense", spent_on: f.spent_on, category: f.category, amount_usd: Number(f.amount) }))}>
            <Input name="spent_on" type="date" required defaultValue={today()} aria-label="Date" />
            <Input name="category" required maxLength={60} placeholder="Category" />
            <Input name="amount" type="number" required min="0.01" step="0.01" placeholder="USD" />
            <Button type="submit">Add</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Give a plan to a user</CardTitle></CardHeader>
        <CardContent>
          <form className="grid gap-2 sm:grid-cols-4" onSubmit={(e) => submit(e, (f) => ({ action: "grant", email: f.email, plan: f.plan, days: Number(f.days) }))}>
            <Input name="email" type="email" required placeholder="User email" />
            <select name="plan" aria-label="Plan" className="rounded-md border bg-background p-2 text-sm">{data.plans.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}</select>
            <Input name="days" type="number" required min={1} max={3650} defaultValue={30} aria-label="Days" />
            <Button type="submit">Give</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Plans</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p className="text-muted-foreground">Empty means custom. Price changes apply to new payments.</p>
          {data.plans.map((p) => (
            <form key={p.key + JSON.stringify(p)} className="space-y-2 rounded-md border p-3" onSubmit={(e) => submit(e, (f) => ({ action: "plan", key: p.key, enabled: f.enabled === "on", ...Object.fromEntries(FIELDS.map(([name]) => [name, f[name] === "" ? null : Number(f[name])])) }))}>
              <p className="font-medium">{p.name}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {FIELDS.map(([name, label]) => <label key={name} className="block">{label}<Input name={name} type="number" min={0} step={name.endsWith("usd") ? "0.01" : "1"} defaultValue={p[name] ?? ""} /></label>)}
              </div>
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2"><input type="checkbox" name="enabled" defaultChecked={p.enabled} />Available</label>
                <Button size="sm" type="submit">Save</Button>
              </div>
            </form>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
