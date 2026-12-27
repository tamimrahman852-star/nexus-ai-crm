"use client";

import { useState } from "react";

import { QuoteEditor } from "@/components/commerce/quote-editor";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { DETAILS, INQUIRY_STATUSES } from "@/lib/billing/inquiry";

export interface Inquiry { id: string; created_at: string; name: string; business: string; email: string; details: Record<string, string>; status: string; note: string; quote: Record<string, string> | null }

export function InquiriesCard({ inquiries, save }: { inquiries: Inquiry[]; save: (body: object) => Promise<void> }) {
  const [quoting, setQuoting] = useState("");
  return (
    <Card>
      <CardHeader><CardTitle>Sales inquiries</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {inquiries.length === 0 && <p className="text-muted-foreground">None yet.</p>}
        {inquiries.map((i) => (
          <div key={i.id} className="space-y-2 rounded-md border p-3">
            <p className="break-words font-medium">{i.name} · {i.business}</p>
            <p className="break-all"><a className="underline" href={`mailto:${i.email}`}>{i.email}</a> <span className="text-muted-foreground">{new Date(i.created_at).toLocaleDateString()}</span></p>
            <details>
              <summary>Details</summary>
              {DETAILS.filter(([key]) => i.details[key]).map(([key, label]) => <p key={key} className="break-words">{label}: {i.details[key]}</p>)}
            </details>
            <select aria-label="Status" className="rounded-md border bg-background px-2 py-1" value={i.status} onChange={(e) => void save({ action: "inquiry", id: i.id, status: e.target.value, note: i.note })}>
              {INQUIRY_STATUSES.map((s) => <option key={s} value={s}>{s.replace(/_/g, " ")}</option>)}
            </select>
            {quoting === i.id ? <QuoteEditor inquiry={i} save={save} onClose={() => setQuoting("")} /> : <Button size="sm" variant="outline" onClick={() => setQuoting(i.id)}>Quotation</Button>}
            <textarea key={i.note} defaultValue={i.note} rows={2} maxLength={2000} aria-label="Note" placeholder="Note, quoted price" className="w-full rounded-md border bg-background p-2" onBlur={(e) => { if (e.target.value !== i.note) void save({ action: "inquiry", id: i.id, status: i.status, note: e.target.value }); }} />
          </div>
        ))}
      </CardContent>
    </Card>
  );
}
