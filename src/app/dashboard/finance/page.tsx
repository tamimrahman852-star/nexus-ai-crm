"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { downloadCsv } from "@/lib/commerce/csv";
import { getBrowserClient } from "@/lib/supabase/client";

interface Total { currency: string; store_revenue: number; invoice_revenue: number; expenses: number }
interface Expense { id: string; spent_on: string; category: string; note: string; amount: number; currency: string }
const today = () => new Date().toISOString().slice(0, 10);

export default function FinancePage() {
  const { mode, workspaceId } = useCrm();
  const [from, setFrom] = useState(`${today().slice(0, 7)}-01`);
  const [to, setTo] = useState(today());
  const [totals, setTotals] = useState<Total[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);

  const load = useCallback(async () => {
    const db = getBrowserClient();
    if (mode !== "user" || !db || !from || !to) return;
    const [sum, list] = await Promise.all([
      db.rpc("profit_summary", { p_ws: workspaceId, p_from: from, p_to: to }),
      db.from("expenses").select("id, spent_on, category, note, amount, currency").eq("workspace_id", workspaceId).gte("spent_on", from).lte("spent_on", to).order("spent_on", { ascending: false }).limit(1000),
    ]);
    if (sum.error || list.error) toast.error("Finance data could not be loaded.");
    setTotals((sum.data ?? []) as Total[]);
    setExpenses(list.data ?? []);
  }, [mode, workspaceId, from, to]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = Object.fromEntries(new FormData(element)) as Record<string, string>;
    const { error } = (await getBrowserClient()?.from("expenses").insert({ workspace_id: workspaceId, spent_on: form.spent_on, category: form.category, note: form.note, amount: Number(form.amount), currency: form.currency.toUpperCase() })) ?? {};
    if (error) return void toast.error("The expense was not saved. Check the fields and your permission.");
    element.reset();
    toast.success("Expense added");
    await load();
  }

  async function remove(id: string) {
    if (!window.confirm("Delete this expense?")) return;
    const { error } = (await getBrowserClient()?.from("expenses").delete().eq("id", id)) ?? {};
    if (error) toast.error("It was not deleted.");
    await load();
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">Finance needs a real account.</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Profit and loss</h1>
      <p className="text-sm text-muted-foreground">Revenue minus the expenses you record. Product cost counts only if you add it as an expense. If a store order also has a paid invoice, it is counted twice.</p>
      <div className="flex flex-wrap gap-2">
        <Input type="date" className="w-auto" aria-label="From" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" className="w-auto" aria-label="To" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
      </div>

      {totals.length === 0 && <p className="rounded-md border p-4 text-sm text-muted-foreground">No sales or expenses in this period.</p>}
      {totals.map((t) => {
        const net = Number(t.store_revenue) + Number(t.invoice_revenue) - Number(t.expenses);
        return (
          <Card key={t.currency}>
            <CardHeader><CardTitle>{t.currency}</CardTitle></CardHeader>
            <CardContent>
              <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                {([["Store sales", t.store_revenue], ["Paid invoices", t.invoice_revenue], ["Expenses", t.expenses], [net < 0 ? "Loss" : "Profit", net]] as const).map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className={`text-lg font-semibold ${label === "Loss" ? "text-destructive" : ""}`}>{Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>
        );
      })}

      <Card>
        <CardHeader><CardTitle>Expenses</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <form onSubmit={add} className="grid gap-2 sm:grid-cols-2">
            <Input name="spent_on" type="date" required defaultValue={today()} aria-label="Date" />
            <Input name="category" required maxLength={80} placeholder="Category (ads, delivery, product cost)" />
            <Input name="amount" type="number" required min="0.01" step="0.01" placeholder="Amount" />
            <Input name="currency" required pattern="[A-Za-z]{3}" defaultValue="BDT" aria-label="Currency" />
            <Input name="note" placeholder="Note (optional)" />
            <Button type="submit">Add expense</Button>
          </form>
          <Button size="sm" variant="outline" disabled={!expenses.length} onClick={() => downloadCsv(`expenses-${from}-${to}`, ["date", "category", "note", "amount", "currency"], expenses.map((e) => [e.spent_on, e.category, e.note, Number(e.amount), e.currency]))}>Export CSV</Button>
          <ul className="divide-y">
            {expenses.map((e) => (
              <li key={e.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0">{e.category}<span className="block break-words text-muted-foreground">{e.spent_on} {e.note}</span></span>
                <span className="flex shrink-0 items-center gap-1">{e.currency} {Number(e.amount).toFixed(2)}<Button size="sm" variant="ghost" aria-label="Delete expense" onClick={() => void remove(e.id)}>×</Button></span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
