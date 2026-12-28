"use client";

import { useState } from "react";
import Papa from "papaparse";
import { toast } from "sonner";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { sheetRecords } from "@/lib/commerce/sheet-rows";
import { getBrowserClient } from "@/lib/supabase/client";

const NAME = "CSV import";
const number = (value?: string) => (value?.trim() && Number.isFinite(Number(value)) ? Number(value) : null);

export function CsvImportCard({ workspaceId }: { workspaceId: string }) {
  const [kind, setKind] = useState<"products" | "customers">("products");
  const [busy, setBusy] = useState(false);

  async function load(file: File) {
    const db = getBrowserClient();
    if (!db) return;
    if (file.size > 2_000_000) return void toast.error("Use a file under 2 MB.");
    setBusy(true);
    try {
      let data: Record<string, string>[];
      if (file.name.toLowerCase().endsWith(".xlsx")) {
        // Loaded only when needed. The first sheet is read.
        const { readSheet } = await import("read-excel-file/browser");
        data = sheetRecords((await readSheet(file)) as unknown[][]);
      } else {
        data = Papa.parse<Record<string, string>>(await file.text(), { header: true, skipEmptyLines: true, transformHeader: (h) => h.trim().toLowerCase() }).data;
      }
      const found = await db.from("stores").select("id").eq("workspace_id", workspaceId).eq("platform", "csv").limit(1).maybeSingle();
      let storeId = found.data?.id as string | undefined;
      if (!storeId) {
        const created = await db.from("stores").insert({ workspace_id: workspaceId, platform: "csv", name: NAME, status: "connected" }).select("id").single();
        if (created.error) throw new Error("Only owners and admins can import.");
        storeId = created.data.id;
      }
      const owner = { workspace_id: workspaceId, store_id: storeId };
      // Rows are matched on SKU or email, so importing the same file again updates instead of duplicating.
      const rows = new Map<string, object>();
      for (const r of data) {
        const id = (kind === "products" ? r.sku || r.name : r.email || r.phone)?.trim();
        if (!id) continue;
        rows.set(id, kind === "products"
          ? { ...owner, source_id: id, name: r.name ?? "", sku: r.sku || null, price: number(r.price), stock_quantity: number(r.stock) === null ? null : Math.trunc(Number(r.stock)), categories: r.category || null }
          : { ...owner, source_id: id, full_name: r.name ?? "", email: r.email || null, phone: r.phone || null, country: r.country || null });
      }
      if (!rows.size) throw new Error("No usable rows. Check the column names.");
      const all = [...rows.values()];
      for (let i = 0; i < all.length; i += 500) {
        const saved = await db.from(kind === "products" ? "products" : "store_customers").upsert(all.slice(i, i + 500), { onConflict: "store_id,source_id" });
        if (saved.error) throw new Error(`Import stopped after ${i} rows.`);
      }
      toast.success(`Imported ${all.length} ${kind}${data.length > all.length ? `, skipped ${data.length - all.length}` : ""}`);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Import failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>CSV and Excel import</CardTitle>
        <CardDescription>Columns: {kind === "products" ? "name, sku, price, stock, category" : "name, email, phone, country"}. Upload a .csv or .xlsx file.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center gap-2 text-sm">
        <select aria-label="Data type" className="rounded-md border bg-background p-2" value={kind} onChange={(e) => setKind(e.target.value as "products" | "customers")}>
          <option value="products">Products</option>
          <option value="customers">Customers</option>
        </select>
        <input type="file" accept=".csv,text/csv,.xlsx" aria-label="CSV or Excel file" disabled={busy} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void load(file); }} />
        {busy && <span role="status">Importing…</span>}
      </CardContent>
    </Card>
  );
}
