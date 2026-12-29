"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getBrowserClient } from "@/lib/supabase/client";

interface Item { name: string; quantity: number; price: number }
interface Invoice { id: string; kind: string; number: string; customer_name: string; customer_email: string | null; items: Item[]; tax_rate: number; total: number; currency: string; status: string; created_at: string }
const STATUSES = ["draft", "sent", "paid", "void"];
const EMPTY: Item = { name: "", quantity: 1, price: 0 };
const fixed = (n: number) => Number(n).toFixed(2);

export default function InvoicesPage() {
  const { mode, workspaceId } = useCrm();
  const [list, setList] = useState<Invoice[]>([]);
  const [items, setItems] = useState<Item[]>([EMPTY]);
  const [open, setOpen] = useState<Invoice | null>(null);

  const load = useCallback(async () => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    const { data, error } = await db.from("invoices").select("*").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(50);
    if (error) toast.error("Invoices could not be loaded.");
    setList((data ?? []) as Invoice[]);
  }, [mode, workspaceId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const subtotal = items.reduce((sum, i) => sum + i.quantity * i.price, 0);
  const edit = (index: number, change: Partial<Item>) => setItems(items.map((item, i) => (i === index ? { ...item, ...change } : item)));

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const form = Object.fromEntries(new FormData(element)) as Record<string, string>;
    const tax = Number(form.tax_rate) || 0;
    const number = `${form.kind === "invoice" ? "INV" : "QUO"}-${new Date().toISOString().slice(0, 10).replace(/-/g, "")}-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const { error } = (await getBrowserClient()?.from("invoices").insert({ workspace_id: workspaceId, kind: form.kind, number, customer_name: form.customer_name, customer_email: form.customer_email || null, currency: form.currency.toUpperCase(), tax_rate: tax, items, total: Math.round(subtotal * (100 + tax)) / 100 })) ?? {};
    if (error) return void toast.error("It was not saved. Check the fields and your permission.");
    toast.success(`${number} created`);
    element.reset();
    setItems([EMPTY]);
    await load();
  }

  async function setStatus(id: string, status: string) {
    const { data, error } = (await getBrowserClient()?.from("invoices").update({ status }).eq("id", id).select("id")) ?? {};
    if (error || !data?.length) toast.error("The status was not saved.");
    await load();
  }

  async function email(i: Invoice) {
    if (!window.confirm(`Email ${i.number} to ${i.customer_email}?`)) return;
    const response = await fetch("/api/invoices/email", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: i.id }) }).catch(() => null);
    if (response?.ok) toast.success("Sent");
    else toast.error((await response?.json().catch(() => null))?.error ?? "The email was not sent.");
    await load();
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">Invoices need a real account.</p>;

  if (open) {
    const sub = open.items.reduce((sum, i) => sum + i.quantity * i.price, 0);
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        {/* Only the document is printed; "Save as PDF" is in the print dialog. */}
        <style>{"@media print { body * { visibility: hidden } #doc, #doc * { visibility: visible } #doc { position: absolute; inset: 0 } }"}</style>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setOpen(null)}>Back</Button>
          <Button onClick={() => window.print()}>Print or save as PDF</Button>
        </div>
        <div id="doc" className="space-y-4 rounded-md border bg-background p-6 text-sm">
          <div>
            <h1 className="text-2xl font-semibold capitalize">{open.kind}</h1>
            <p>{open.number} · {new Date(open.created_at).toLocaleDateString()}</p>
          </div>
          <p>{open.customer_name}{open.customer_email && <><br />{open.customer_email}</>}</p>
          <table className="w-full text-left">
            <thead><tr className="border-b"><th className="py-2">Item</th><th>Qty</th><th>Price</th><th className="text-right">Amount</th></tr></thead>
            <tbody>{open.items.map((i, n) => <tr key={n} className="border-b"><td className="py-2">{i.name}</td><td>{i.quantity}</td><td>{fixed(i.price)}</td><td className="text-right">{fixed(i.quantity * i.price)}</td></tr>)}</tbody>
          </table>
          <p className="text-right">Subtotal {fixed(sub)}<br />Tax ({open.tax_rate}%) {fixed(open.total - sub)}<br /><span className="text-lg font-semibold">Total {open.currency} {fixed(open.total)}</span></p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Invoices and quotations</h1>
      <Card>
        <CardContent>
          <form onSubmit={create} className="space-y-2 text-sm">
            <div className="grid gap-2 sm:grid-cols-2">
              <select name="kind" aria-label="Type" className="rounded-md border bg-background p-2"><option value="invoice">Invoice</option><option value="quotation">Quotation</option></select>
              <Input name="customer_name" required maxLength={200} placeholder="Customer name" />
              <Input name="customer_email" type="email" placeholder="Customer email (optional)" />
              <Input name="currency" required pattern="[A-Za-z]{3}" defaultValue="BDT" aria-label="Currency" />
            </div>
            {items.map((item, n) => (
              <div key={n} className="flex gap-2">
                <Input required placeholder="Item" aria-label="Item" value={item.name} onChange={(e) => edit(n, { name: e.target.value })} />
                <Input required type="number" min={1} step="any" className="w-20" aria-label="Quantity" value={item.quantity} onChange={(e) => edit(n, { quantity: Number(e.target.value) })} />
                <Input required type="number" min={0} step="0.01" className="w-28" aria-label="Price" value={item.price} onChange={(e) => edit(n, { price: Number(e.target.value) })} />
                {items.length > 1 && <Button type="button" variant="ghost" aria-label="Remove item" onClick={() => setItems(items.filter((_, i) => i !== n))}>×</Button>}
              </div>
            ))}
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setItems([...items, EMPTY])}>Add item</Button>
              <label className="flex items-center gap-2">Tax %<Input name="tax_rate" type="number" min={0} max={100} step="0.01" defaultValue={0} className="w-24" /></label>
              <span className="ml-auto">Subtotal {fixed(subtotal)}</span>
              <Button type="submit">Create</Button>
            </div>
          </form>
        </CardContent>
      </Card>
      {list.length === 0 && <p className="text-sm text-muted-foreground">None yet.</p>}
      {list.map((i) => (
        <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
          <button className="min-w-0 text-left underline-offset-4 hover:underline" onClick={() => setOpen(i)}>
            <span className="font-medium">{i.number}</span>
            <span className="block text-muted-foreground">{i.customer_name} · {i.currency} {fixed(i.total)}</span>
          </button>
          {i.customer_email && i.status !== "void" && <Button size="sm" variant="outline" onClick={() => void email(i)}>Email</Button>}
          <select aria-label="Status" className="rounded-md border bg-background px-2 py-1 capitalize" value={i.status} onChange={(e) => void setStatus(i.id, e.target.value)}>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
      ))}
    </div>
  );
}
