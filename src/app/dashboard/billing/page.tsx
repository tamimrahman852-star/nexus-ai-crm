"use client";

import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { CreditCard } from "@/components/commerce/credit-card";
import { useCrm } from "@/components/crm/crm-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getBrowserClient } from "@/lib/supabase/client";

interface Setup { ready: boolean; live: boolean; prices: { monthly: number | null; yearly: number | null } }
interface Payment { tran_id: string; plan: string; amount: number; status: string; method: string | null; created_at: string }
const RESULTS: Record<string, string> = { success: "Payment received. Thank you.", failed: "The payment did not go through.", cancelled: "The payment was cancelled.", review: "The payment is being checked." };

export default function BillingPage() {
  const { mode, workspaceId } = useCrm();
  const [setup, setSetup] = useState<Setup | null>(null);
  const [until, setUntil] = useState<string | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setResult(RESULTS[new URLSearchParams(window.location.search).get("result") ?? ""] ?? "");
    void fetch("/api/billing/start").then((r) => r.json()).then(setSetup);
    void db.from("billing_subscriptions").select("paid_until").eq("workspace_id", workspaceId).maybeSingle().then(({ data }) => setUntil(data?.paid_until ?? null));
    void db.from("billing_payments").select("tran_id, plan, amount, status, method, created_at").eq("workspace_id", workspaceId).neq("status", "pending").order("created_at", { ascending: false }).limit(20).then(({ data }) => setPayments(data ?? []));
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
  const plans = setup ? (["monthly", "yearly"] as const).filter((p) => setup.prices[p]) : [];

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Billing</h1>
      <CreditCard workspaceId={workspaceId} />
      {result && <p role="status" className="rounded-md border p-3 text-sm">{result}</p>}
      <p className="text-sm">{until && new Date(until) > new Date() ? `Your subscription runs until ${new Date(until).toLocaleDateString()}.` : "No active subscription."}</p>
      {setup && (!setup.ready || !plans.length) && <p className="rounded-md border p-4 text-sm text-muted-foreground">Online payment is not set up yet.</p>}
      {setup?.ready && plans.length > 0 && (
        <Card>
          <CardHeader><CardTitle>Pay with SSLCommerz{!setup.live && " (test mode)"}</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={pay} className="space-y-2 text-sm">
              <select name="plan" aria-label="Plan" className="block w-full rounded-md border bg-background p-2">
                {plans.map((p) => <option key={p} value={p}>{p === "monthly" ? "Monthly" : "Yearly"}: BDT {setup.prices[p]}</option>)}
              </select>
              <Input name="phone" required minLength={6} maxLength={20} inputMode="tel" placeholder="Phone number" />
              <Input name="address" required minLength={3} maxLength={100} placeholder="Address" />
              <Input name="city" required minLength={2} maxLength={50} placeholder="City" />
              <Button type="submit" disabled={busy}>{busy ? "Opening…" : "Pay now"}</Button>
              <p className="text-muted-foreground">Card and mobile banking details are entered on SSLCommerz, not here. It does not renew by itself.</p>
            </form>
          </CardContent>
        </Card>
      )}
      {payments.map((p) => (
        <p key={p.tran_id} className="rounded-md border p-3 text-sm">BDT {p.amount} · {p.plan} · {p.status}<span className="block break-all text-muted-foreground">{new Date(p.created_at).toLocaleString()} · {p.tran_id}</span></p>
      ))}
    </div>
  );
}
