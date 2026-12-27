"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { margin, QUOTE_FIELDS, QUOTE_TEXTS } from "@/lib/billing/quote";

export interface Quoted { id: string; name: string; business: string; email: string; quote: Record<string, string> | null }

export function QuoteEditor({ inquiry, save, onClose }: { inquiry: Quoted; save: (body: object) => Promise<void>; onClose: () => void }) {
  const [q, setQ] = useState<Record<string, string>>(inquiry.quote ?? {});
  const set = (key: string, value: string) => setQ({ ...q, [key]: value });
  const n = (key: string) => Number(q[key]) || 0;
  const total = (price: number) => price * (1 - n("discount") / 100) * (1 + n("tax") / 100);
  const money = (v: number) => `$${v.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  const checks = [
    { label: "Monthly", result: margin(n("monthly") * (1 - n("discount") / 100), n("credits"), n("infra")) },
    { label: "Yearly", result: margin((n("yearly") * (1 - n("discount") / 100)) / 12, n("credits"), n("infra")) },
  ];

  return (
    <div className="space-y-3 rounded-md border p-3 text-sm">
      <style>{"@media print { body * { visibility: hidden } #quote, #quote * { visibility: visible } #quote { position: absolute; inset: 0 } }"}</style>
      <div className="grid gap-2 sm:grid-cols-2">
        {QUOTE_FIELDS.map(([key, label]) => <label key={key}>{label}<Input type="number" min={0} step="any" value={q[key] ?? ""} onChange={(e) => set(key, e.target.value)} /></label>)}
      </div>
      {QUOTE_TEXTS.map(([key, label]) => key === "valid_until"
        ? <label key={key} className="block">{label}<Input type="date" value={q[key] ?? ""} onChange={(e) => set(key, e.target.value)} /></label>
        : <label key={key} className="block">{label}<textarea rows={3} maxLength={2000} className="w-full rounded-md border bg-background p-2" value={q[key] ?? ""} onChange={(e) => set(key, e.target.value)} /></label>)}
      {checks.map(({ label, result }) => result && (
        <p key={label} className={result.percent < 20 ? "text-destructive" : "text-muted-foreground"}>
          {label}: estimated cost {money(result.cost)} a month, margin {result.percent.toFixed(1)}%{result.percent < 20 && " (below 20%)"}
        </p>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void save({ action: "quote", id: inquiry.id, quote: q })}>Save</Button>
        <Button variant="outline" onClick={() => window.print()}>Print or save as PDF</Button>
        <Button variant="ghost" onClick={onClose}>Close</Button>
      </div>
      <div id="quote" className="space-y-3 rounded-md border bg-background p-4">
        <h2 className="text-xl font-semibold">Quotation · NexusAI CRM</h2>
        <p className="break-words">For {inquiry.business}, attention {inquiry.name} ({inquiry.email})</p>
        {n("monthly") > 0 && <p>Monthly: {money(total(n("monthly")))}</p>}
        {n("yearly") > 0 && <p>Yearly: {money(total(n("yearly")))}</p>}
        {n("setup") > 0 && <p>One-time setup: {money(total(n("setup")))}</p>}
        {(n("discount") > 0 || n("tax") > 0) && <p>Prices include {n("discount")}% discount and {n("tax")}% tax.</p>}
        {n("credits") > 0 && <p>AI credits a month: {n("credits").toLocaleString("en-US")}</p>}
        {q.includes && <p className="whitespace-pre-wrap break-words">{q.includes}</p>}
        {q.terms && <p className="whitespace-pre-wrap break-words">{q.terms}</p>}
        {q.valid_until && <p>Valid until {q.valid_until}</p>}
      </div>
    </div>
  );
}
