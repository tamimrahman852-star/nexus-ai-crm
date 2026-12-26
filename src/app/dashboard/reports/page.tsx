"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { downloadCsv } from "@/lib/commerce/csv";
import { getBrowserClient } from "@/lib/supabase/client";

interface Row { dimension: string; label: string; currency: string; orders: number; units: number | null; revenue: number }
const SECTIONS = [["day", "By day"], ["store", "By store"], ["country", "By country"], ["product", "By product"], ["category", "By category"]] as const;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

export default function ReportsPage() {
  const { mode, workspaceId } = useCrm();
  const [from, setFrom] = useState(() => iso(Date.now() - 29 * 86_400_000));
  const [to, setTo] = useState(() => iso(Date.now()));
  const [store, setStore] = useState("");
  const [country, setCountry] = useState("");
  const [stores, setStores] = useState<{ id: string; name: string }[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);

  useEffect(() => {
    if (mode !== "user") return;
    void getBrowserClient()?.from("stores").select("id, name").eq("workspace_id", workspaceId).then(({ data }) => setStores(data ?? []));
  }, [mode, workspaceId]);

  useEffect(() => {
    const db = getBrowserClient();
    if (mode !== "user" || !db || !from || !to) return;
    let stale = false;
    void db.rpc("sales_report", { p_ws: workspaceId, p_from: from, p_to: to, p_store: store || null, p_country: country.length === 2 ? country.toUpperCase() : null }).then(({ data, error }) => {
      if (stale) return;
      if (error) toast.error("The report could not be loaded.");
      setRows((data ?? []) as Row[]);
    });
    return () => { stale = true; };
  }, [mode, workspaceId, from, to, store, country]);

  /** One sheet per section, with real number cells so Excel can add them up. */
  async function exportExcel() {
    try {
      // Loaded only when asked for, to keep the page small.
      const { default: writeXlsxFile } = await import("write-excel-file/browser");
      const sheets = SECTIONS.map(([key, title]) => ({
        sheet: title,
        columns: [{ width: 36 }, { width: 10 }, { width: 10 }, { width: 10 }, { width: 14 }],
        data: [
          ["Name", "Currency", "Orders", "Units", "Revenue"].map((value) => ({ value, fontWeight: "bold" as const })),
          ...(rows ?? []).filter((r) => r.dimension === key).map((r) => [
            { value: r.label, type: String },
            { value: r.currency, type: String },
            { value: Number(r.orders), type: Number },
            r.units == null ? null : { value: Number(r.units), type: Number },
            { value: Number(r.revenue), type: Number, format: "#,##0.00" },
          ]),
        ],
      }));
      await writeXlsxFile(sheets).toFile(`sales-${from}-${to}.xlsx`);
    } catch {
      toast.error("The Excel file could not be made.");
    }
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">Reports need a real account with a connected store.</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {/* Only the report is printed; "Save as PDF" is in the print dialog. */}
      <style>{"@media print { body * { visibility: hidden } #report, #report * { visibility: visible } #report { position: absolute; inset: 0 } }"}</style>
      <h1 className="text-2xl font-semibold tracking-tight">Sales report</h1>
      <div className="flex flex-wrap gap-2 text-sm">
        <Input type="date" className="w-auto" aria-label="From" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
        <Input type="date" className="w-auto" aria-label="To" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        <select aria-label="Store" className="rounded-md border bg-background px-2 py-1" value={store} onChange={(e) => setStore(e.target.value)}>
          <option value="">All stores</option>
          {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <Input className="w-40" maxLength={2} placeholder="Country (BD)" aria-label="Country code" value={country} onChange={(e) => setCountry(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" disabled={!rows?.length} onClick={() => downloadCsv(`sales-${from}-${to}`, ["section", "name", "currency", "orders", "units", "revenue"], (rows ?? []).map((r) => [r.dimension, r.label, r.currency, Number(r.orders), r.units == null ? "" : Number(r.units), Number(r.revenue)]))}>CSV</Button>
        <Button size="sm" variant="outline" disabled={!rows?.length} onClick={() => void exportExcel()}>Excel (.xlsx)</Button>
        <Button size="sm" variant="outline" disabled={!rows?.length} onClick={() => window.print()}>Print or save as PDF</Button>
      </div>
      <div id="report" className="space-y-4 text-sm">
        <p className="text-muted-foreground">{from} to {to} (UTC){store && ` · ${stores.find((s) => s.id === store)?.name}`}{country.length === 2 && ` · ${country.toUpperCase()}`}</p>
        {!rows && <p>Loading…</p>}
        {rows?.length === 0 && <p className="rounded-md border p-4 text-muted-foreground">No sales match these filters.</p>}
        {SECTIONS.map(([key, title]) => {
          const list = (rows ?? []).filter((r) => r.dimension === key).sort((a, b) => (key === "day" ? a.label.localeCompare(b.label) : Number(b.revenue) - Number(a.revenue)));
          if (!list.length) return null;
          return (
            <section key={key}>
              <h2 className="font-semibold">{title}</h2>
              <ul className="divide-y">
                {list.map((r) => (
                  <li key={r.label + r.currency} className="flex justify-between gap-3 py-1">
                    <span className="min-w-0 break-words">{r.label}</span>
                    <span className="shrink-0">{r.units != null ? `${r.units} units · ` : `${r.orders} orders · `}{r.currency} {Number(r.revenue).toLocaleString()}</span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
