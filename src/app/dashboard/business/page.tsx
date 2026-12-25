"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { CompareCard } from "@/components/commerce/compare-card";
import { useCrm } from "@/components/crm/crm-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { downloadCsv } from "@/lib/commerce/csv";
import { getBrowserClient } from "@/lib/supabase/client";

interface Summary {
  orders: number;
  products: number;
  customers: number;
  revenue: { currency: string; total: number; orders: number; average: number }[];
  daily: { day: string; currency: string; total: number }[];
  top_products: { name: string; currency: string; units: number; total: number }[];
}

const LISTS = {
  Orders: { table: "orders", columns: "id, source_id, status, total, refunded_total, shipping_total, tax_total, payment_method, currency, ordered_at", order: "ordered_at" },
  Products: { table: "products", columns: "id, name, sku, categories, attributes, price, stock_quantity, status", order: "name" },
  Customers: { table: "store_customers", columns: "id, full_name, email, phone, country", order: "full_name" },
  Variations: { table: "product_variants", columns: "id, name, attributes, sku, price, stock_quantity", order: "name" },
  Coupons: { table: "coupons", columns: "id, code, discount_type, amount, usage_count", order: "code" },
} as const;
type Tab = keyof typeof LISTS;

const RANGES = [["30 days", 30], ["90 days", 90], ["All time", 0]] as const;
const PAGE = 20;

export default function BusinessPage() {
  const { mode, workspaceId } = useCrm();
  const [days, setDays] = useState<number>(30);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [tab, setTab] = useState<Tab>("Orders");
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState<Record<string, unknown>[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const client = getBrowserClient();
    if (mode !== "user" || !client) return;
    let stale = false;
    const from = days ? new Date(Date.now() - days * 86_400_000).toISOString() : null;
    void client.rpc("commerce_summary", { p_ws: workspaceId, p_from: from }).then(({ data, error: failed }) => {
      if (stale) return;
      setError(failed ? "Business data could not be loaded." : null);
      setSummary(data as Summary | null);
    });
    return () => { stale = true; };
  }, [mode, workspaceId, days]);

  useEffect(() => {
    const client = getBrowserClient();
    if (mode !== "user" || !client) return;
    let stale = false;
    const list = LISTS[tab];
    void client.from(list.table).select(list.columns).eq("workspace_id", workspaceId)
      .order(list.order, { ascending: tab !== "Orders" }).order("id").range(page * PAGE, page * PAGE + PAGE - 1)
      .then(({ data, error: failed }) => {
        if (stale) return;
        if (failed) setError("Business data could not be loaded.");
        setRows((data ?? []) as unknown as Record<string, unknown>[]);
      });
    return () => { stale = true; };
  }, [mode, workspaceId, tab, page]);

  /** Exports every row of the open list, fetched in blocks. */
  async function exportList() {
    const client = getBrowserClient();
    if (!client) return;
    const list = LISTS[tab];
    const columns = list.columns.split(", ").slice(1);
    const all: Record<string, unknown>[] = [];
    for (let start = 0; start < 20_000; start += 1000) {
      const { data, error: failed } = await client.from(list.table).select(list.columns).eq("workspace_id", workspaceId).order("id").range(start, start + 999);
      if (failed) return setError("The export failed.");
      all.push(...(data as unknown as Record<string, unknown>[]));
      if (data.length < 1000) break;
    }
    downloadCsv(tab.toLowerCase(), columns, all.map((row) => columns.map((c) => row[c])));
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">Business data needs a real account with a connected store.</p>;

  const money = (value: number, currency: string) => `${currency} ${Number(value).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  const main = summary?.revenue[0]?.currency;
  const chart = summary?.daily.filter((d) => d.currency === main) ?? [];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Business</h1>
          <p className="text-sm text-muted-foreground">Synced store data only. Dates are UTC; revenue is net of refunds.</p>
        </div>
        <div className="flex gap-1">
          {RANGES.map(([label, value]) => (
            <Button key={label} size="sm" variant={days === value ? "default" : "outline"} onClick={() => setDays(value)}>{label}</Button>
          ))}
        </div>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!summary && !error && <p role="status" className="text-sm text-muted-foreground">Loading…</p>}
      {summary && summary.orders + summary.products + summary.customers === 0 && (
        <p className="rounded-md border p-4 text-sm">No data here yet. <Link href="/dashboard/integrations" className="font-medium underline">Connect a store</Link> to see real figures.</p>
      )}

      {summary && (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              ["Revenue", summary.revenue.map((r) => money(r.total, r.currency)).join(" · ") || "—"],
              ["Average order", summary.revenue.map((r) => money(r.average, r.currency)).join(" · ") || "—"],
              ["Orders", summary.orders],
              ["Products / Customers", `${summary.products} / ${summary.customers}`],
            ].map(([label, value]) => (
              <Card key={label}>
                <CardContent>
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="mt-1 text-xl font-semibold break-words">{value}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          {chart.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Daily revenue ({main})</CardTitle></CardHeader>
              <CardContent className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chart}>
                    <XAxis dataKey="day" fontSize={12} />
                    <YAxis fontSize={12} width={48} />
                    <Tooltip />
                    <Bar dataKey="total" fill="#6366f1" radius={4} />
                  </BarChart>
                </ResponsiveContainer>
              </CardContent>
            </Card>
          )}

          {summary.top_products.length > 0 && (
            <Card>
              <CardHeader><CardTitle>Best-selling products</CardTitle></CardHeader>
              <CardContent>
                <ul className="divide-y text-sm">
                  {summary.top_products.map((p) => (
                    <li key={p.name + p.currency} className="flex justify-between gap-3 py-2">
                      <span className="min-w-0 truncate">{p.name}</span>
                      <span className="shrink-0 text-muted-foreground">{p.units} sold · {money(p.total, p.currency)}</span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </>
      )}

      <CompareCard workspaceId={workspaceId} />

      <Card>
        <CardHeader>
          <div className="flex gap-1">
            {(Object.keys(LISTS) as Tab[]).map((name) => (
              <Button key={name} size="sm" variant={tab === name ? "default" : "ghost"} onClick={() => { setTab(name); setPage(0); setRows(null); }}>{name}</Button>
            ))}
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          <Button size="sm" variant="outline" disabled={!rows?.length} onClick={() => void exportList()}>Export CSV</Button>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b">
                  {LISTS[tab].columns.split(", ").slice(1).map((c) => <th key={c} className="p-2 font-medium capitalize">{c.replace("source_id", "order no").replace(/_/g, " ")}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows?.map((row) => (
                  <tr key={String(row.id)} className="border-b">
                    {LISTS[tab].columns.split(", ").slice(1).map((c) => <td key={c} className="whitespace-nowrap p-2">{c === "ordered_at" && row[c] ? new Date(String(row[c])).toLocaleDateString() : String(row[c] ?? "—")}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rows && <p className="text-sm text-muted-foreground">Loading…</p>}
          {rows?.length === 0 && <p className="text-sm text-muted-foreground">Nothing to show.</p>}
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button>
            <Button size="sm" variant="outline" disabled={(rows?.length ?? 0) < PAGE} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
