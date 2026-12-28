"use client";

import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { CreditCard } from "@/components/commerce/credit-card";
import { itemName, PaymentInvoice, type Payment } from "@/components/commerce/payment-invoice";
import { UsageCard } from "@/components/commerce/usage-card";
import { useCrm } from "@/components/crm/crm-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getBrowserClient } from "@/lib/supabase/client";

interface Setup { ready: boolean; live: boolean; usdToBdt: number | null }
interface Plan { key: string; name: string; monthly_usd: number | null; yearly_usd: number | null }
const RESULTS: Record<string, string> = { success: "Payment received. Thank you.", failed: "The payment did not go through.", cancelled: "The payment was cancelled.", review: "The payment is being checked." };

export default function BillingPage() {
  const { mode, workspaceId } = useCrm();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [until, setUntil] = useState<string | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  const [invoice, setInvoice] = useState<Payment | null>(null);
  const [billedTo, setBilledTo] = useState("");
  const [plans, setPlans] = useState<Plan[]>([]);
  const [planKey, setPlanKey] = useState("professional");
  const [packs, setPacks] = useState<{ credits: number; price_usd: number }[]>([]);
  const [devPlans, setDevPlans] = useState<{ key: string; name: string; monthly_usd: number; yearly_usd: number; monthly_requests: number }[]>([]);
  const [addons, setAddons] = useState<{ kind: string; price_usd: number }[]>([]);
  const [wallet, setWallet] = useState(0);
  const [cycle, setCycle] = useState<"monthly" | "yearly">("monthly");

  useEffect(() => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setResult(RESULTS[new URLSearchParams(window.location.search).get("result") ?? ""] ?? "");
    const wanted = new URLSearchParams(window.location.search).get("plan");
    if (wanted) setPlanKey(wanted);
    void db.from("billing_plans").select("key, name, monthly_usd, yearly_usd").gt("monthly_usd", 0).order("position").then(({ data }) => setPlans(data ?? []));
    void db.from("credit_packs").select("credits, price_usd").order("credits").then(({ data }) => setPacks(data ?? []));
    void db.from("developer_plans").select("key, name, monthly_usd, yearly_usd, monthly_requests").gt("monthly_usd", 0).order("position").then(({ data }) => setDevPlans(data ?? []));
    void db.from("addons").select("kind, price_usd").order("kind").then(({ data }) => setAddons(data ?? []));
    void db.from("credit_wallets").select("balance").eq("workspace_id", workspaceId).maybeSingle().then(({ data }) => setWallet(data?.balance ?? 0));
    void db.auth.getUser().then(({ data }) => setBilledTo(data.user?.email ?? ""));
    void fetch("/api/billing/start").then((r) => r.json()).then(setSetup);
    void db.from("billing_subscriptions").select("paid_until").eq("workspace_id", workspaceId).maybeSingle().then(({ data }) => setUntil(data?.paid_until ?? null));
    void db.from("billing_payments").select("tran_id, plan, plan_key, credits, addon, quantity, dev_plan, dev_cycle, amount, status, method, list_usd, price_usd, discount_code, created_at, paid_at").eq("workspace_id", workspaceId).neq("status", "pending").order("created_at", { ascending: false }).limit(20).then(({ data }) => setPayments(data ?? []));
  }, [mode, workspaceId]);

  async function pay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    const values = Object.fromEntries(new FormData(event.currentTarget));
    const response = await fetch("/api/billing/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(values) }).catch(() => null);
    const data = await response?.json().catch(() => null);
    if (response?.ok) window.location.assign(data.url);
    else {
      toast.error(data?.error ?? "The payment could not be started.");
      setBusy(false);
    }
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">Billing needs a real account.</p>;
  if (invoice) return <PaymentInvoice payment={invoice} billedTo={billedTo} onClose={() => setInvoice(null)} />;
  const chosen = plans.find((p) => p.key === planKey) ?? plans[0];
  const usd = Number(cycle === "yearly" ? chosen?.yearly_usd : chosen?.monthly_usd);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
      <CreditCard workspaceId={workspaceId} />
      <UsageCard workspaceId={workspaceId} />
      {result && <p role="status" className="rounded-md border p-3 text-sm">{result}</p>}
      <p className="text-sm">{until && new Date(until) > new Date() ? `Your subscription runs until ${new Date(until).toLocaleDateString()}.` : "No active subscription."}</p>
      {setup && (!setup.ready || !setup.usdToBdt || !plans.length) && <p className="rounded-md border p-4 text-sm text-muted-foreground">Online payment is not set up yet.</p>}
      {setup?.ready && setup.usdToBdt && chosen && (
        <Card>
          <CardHeader><CardTitle>Pay with SSLCommerz{!setup.live && " (test mode)"}</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={pay} className="space-y-2 text-sm">
              <select name="planKey" aria-label="Plan" className="block w-full rounded-md border bg-background p-2" value={chosen.key} onChange={(e) => setPlanKey(e.target.value)}>
                {plans.map((p) => <option key={p.key} value={p.key}>{p.name}</option>)}
              </select>
              <select name="plan" aria-label="Billing cycle" className="block w-full rounded-md border bg-background p-2" value={cycle} onChange={(e) => setCycle(e.target.value as "monthly" | "yearly")}>
                <option value="monthly">Monthly</option>
                <option value="yearly">Yearly</option>
              </select>
              <p className="font-medium">Before any discount: ${usd} = BDT {Math.ceil(usd * setup.usdToBdt).toLocaleString("en-US")}</p>
              <p className="text-muted-foreground">Changing plan keeps the value of your unused time as extra days on the new plan.</p>
              <Input name="code" maxLength={30} placeholder="Discount code (optional)" aria-label="Discount code" />
              <Input name="phone" required minLength={6} maxLength={20} inputMode="tel" placeholder="Phone number" />
              <Input name="address" required minLength={3} maxLength={100} placeholder="Address" />
              <Input name="city" required minLength={2} maxLength={50} placeholder="City" />
              <Button type="submit" disabled={busy}>{busy ? "Opening…" : "Pay now"}</Button>
              <p className="text-muted-foreground">Card and mobile banking details are entered on SSLCommerz, not here. It does not renew by itself.</p>
            </form>
          </CardContent>
        </Card>
      )}
      {setup?.ready && setup.usdToBdt && packs.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Extra AI credits</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={pay} className="space-y-2 text-sm">
              <p>You have {wallet.toLocaleString("en-US")} purchased credits. They are used after your plan’s allowance and do not expire.</p>
              <select name="pack" aria-label="Credit pack" className="block w-full rounded-md border bg-background p-2">
                {packs.map((p) => <option key={p.credits} value={p.credits}>{p.credits.toLocaleString("en-US")} credits: ${Number(p.price_usd)} = BDT {Math.ceil(Number(p.price_usd) * (setup.usdToBdt ?? 0)).toLocaleString("en-US")}</option>)}
              </select>
              <Input name="code" maxLength={30} placeholder="Discount code (optional)" aria-label="Discount code" />
              <Input name="phone" required minLength={6} maxLength={20} inputMode="tel" placeholder="Phone number" />
              <Input name="address" required minLength={3} maxLength={100} placeholder="Address" />
              <Input name="city" required minLength={2} maxLength={50} placeholder="City" />
              <Button type="submit" disabled={busy}>Buy credits</Button>
            </form>
          </CardContent>
        </Card>
      )}
      {setup?.ready && setup.usdToBdt && addons.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Add-ons for one month</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={pay} className="space-y-2 text-sm">
              <select name="addon" aria-label="Add-on" className="block w-full rounded-md border bg-background p-2">
                {addons.map((a) => <option key={a.kind} value={a.kind}>{a.kind === "members" ? "Extra team member" : "Extra integration"}: ${Number(a.price_usd)} each = BDT {Math.ceil(Number(a.price_usd) * (setup.usdToBdt ?? 0))}</option>)}
              </select>
              <Input name="quantity" type="number" min={1} max={100} step={1} required defaultValue={1} aria-label="Quantity" />
              <Input name="code" maxLength={30} placeholder="Discount code (optional)" aria-label="Discount code" />
              <Input name="phone" required minLength={6} maxLength={20} inputMode="tel" placeholder="Phone number" />
              <Input name="address" required minLength={3} maxLength={100} placeholder="Address" />
              <Input name="city" required minLength={2} maxLength={50} placeholder="City" />
              <p className="text-muted-foreground">It does not renew by itself.</p>
              <Button type="submit" disabled={busy}>Buy add-on</Button>
            </form>
          </CardContent>
        </Card>
      )}
      {setup?.ready && setup.usdToBdt && devPlans.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Developer API plan</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={pay} className="space-y-2 text-sm">
              <select name="devPlan" aria-label="Developer plan" className="block w-full rounded-md border bg-background p-2">
                {devPlans.map((d) => <option key={d.key} value={d.key}>{d.name}: ${Number(d.monthly_usd)}/month or ${Number(d.yearly_usd)}/year, {d.monthly_requests.toLocaleString("en-US")} requests a month</option>)}
              </select>
              <select name="plan" aria-label="Billing cycle" className="block w-full rounded-md border bg-background p-2"><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select>
              <Input name="code" maxLength={30} placeholder="Discount code (optional)" aria-label="Discount code" />
              <Input name="phone" required minLength={6} maxLength={20} inputMode="tel" placeholder="Phone number" />
              <Input name="address" required minLength={3} maxLength={100} placeholder="Address" />
              <Input name="city" required minLength={2} maxLength={50} placeholder="City" />
              <Button type="submit" disabled={busy}>Buy API plan</Button>
            </form>
          </CardContent>
        </Card>
      )}
      {payments.map((p) => (
        <div key={p.tran_id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
          <p className="min-w-0"><span className="capitalize">{itemName(p)}</span> · BDT {p.amount} · {p.status}<span className="block break-all text-muted-foreground">{new Date(p.created_at).toLocaleString()} · {p.tran_id}</span></p>
          {p.status === "paid" && <Button size="sm" variant="outline" onClick={() => setInvoice(p)}>Invoice</Button>}
        </div>
      ))}
    </div>
  );
}
