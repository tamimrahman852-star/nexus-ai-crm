"use client";

import { Button } from "@/components/ui/button";

export interface Payment {
  tran_id: string; plan: string; plan_key: string | null; credits: number | null; addon: string | null; quantity: number | null; dev_plan: string | null; dev_cycle: string | null; amount: number; status: string; method: string | null;
  list_usd: number | null; price_usd: number | null; discount_code: string | null; created_at: string; paid_at: string | null;
}

export const itemName = (p: Payment) =>
  p.plan === "developer" ? `${(p.dev_plan ?? "").replace("dev_", "developer ")} API plan, ${p.dev_cycle}` : p.plan === "addon" ? `${p.quantity} extra ${p.addon === "members" ? "team member" : "integration"} for one month` : p.plan === "credits" ? `${Number(p.credits).toLocaleString("en-US")} AI credits` : `${(p.plan_key ?? "subscription").replace(/_/g, " ")} plan, ${p.plan}`;

/** A printable receipt for one paid payment. "Save as PDF" is in the print dialog. */
export function PaymentInvoice({ payment: p, billedTo, onClose }: { payment: Payment; billedTo: string; onClose: () => void }) {
  const discounted = p.discount_code && p.list_usd != null && p.price_usd != null;
  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <style>{"@media print { body * { visibility: hidden } #receipt, #receipt * { visibility: visible } #receipt { position: absolute; inset: 0 } }"}</style>
      <div className="flex gap-2">
        <Button variant="outline" onClick={onClose}>Back</Button>
        <Button onClick={() => window.print()}>Print or save as PDF</Button>
      </div>
      <div id="receipt" className="space-y-4 rounded-md border bg-background p-6 text-sm">
        <div>
          <h1 className="text-2xl font-semibold">Invoice</h1>
          <p className="break-all">NexusAI CRM · {p.tran_id}</p>
          <p>Paid on {new Date(p.paid_at ?? p.created_at).toLocaleDateString()}</p>
        </div>
        <p className="break-words">Billed to: {billedTo}</p>
        <div className="flex justify-between gap-3 border-y py-3">
          <span className="capitalize">{itemName(p)}</span>
          <span className="shrink-0">${Number(p.list_usd ?? p.price_usd ?? 0)}</span>
        </div>
        {discounted && <p className="text-right">Discount {p.discount_code}: -${(Number(p.list_usd) - Number(p.price_usd)).toFixed(2)}</p>}
        <p className="text-right text-lg font-semibold">Total paid: BDT {Number(p.amount).toLocaleString("en-US")}</p>
        {p.method && <p>Paid by {p.method} through SSLCommerz.</p>}
      </div>
    </div>
  );
}
