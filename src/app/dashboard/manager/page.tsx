"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ACTIONS } from "@/lib/commerce/action-labels";
import { getBrowserClient } from "@/lib/supabase/client";

interface Order { id: string; source_id: string; status: string; total: number; currency: string; ordered_at: string | null; stores: { name: string; platform: string } }
const STATUSES = ["pending", "processing", "on-hold", "completed", "cancelled"];

export default function ManagerPage() {
  const { mode, workspaceId, isAdmin } = useCrm();
  const [counts, setCounts] = useState<Record<string, number> | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    const [items, open] = await Promise.all([
      db.rpc("action_items", { p_ws: workspaceId }),
      db.from("orders").select("id, source_id, status, total, currency, ordered_at, stores!inner(name, platform)").eq("workspace_id", workspaceId).in("status", ["pending", "processing", "on-hold"]).order("ordered_at").limit(30),
    ]);
    if (items.error || open.error) toast.error("The work list could not be loaded.");
    setCounts(items.data as Record<string, number> | null);
    setOrders((open.data ?? []) as unknown as Order[]);
  }, [mode, workspaceId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function change(orderId: string, status: string) {
    if (!window.confirm(`Set this order to "${status}" on your store? The customer may be emailed.`)) return;
    setBusy(true);
    const response = await fetch("/api/orders/status", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderId, status }) }).catch(() => null);
    if (response?.ok) toast.success("Updated on the store");
    else toast.error((await response?.json().catch(() => null))?.error ?? "Not updated.");
    await load();
    setBusy(false);
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">The manager needs a real account.</p>;
  const pending = ACTIONS.filter(([key]) => (counts?.[key] ?? 0) > 0);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">AI Manager</h1>
      <Card>
        <CardHeader><CardTitle>What needs doing</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {!counts && <p className="text-muted-foreground">Loading…</p>}
          {counts && pending.length === 0 && <p className="text-muted-foreground">Nothing is waiting.</p>}
          {pending.map(([key, label, href]) => (
            <Link key={key} href={href} className="flex items-center gap-3 rounded-md border p-3 hover:bg-muted">
              <span className="text-xl font-semibold">{counts?.[key]}</span>{label}
            </Link>
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle>Open orders</CardTitle></CardHeader>
        <CardContent className="divide-y text-sm">
          {orders.length === 0 && <p className="text-muted-foreground">No open orders.</p>}
          {orders.map((o) => (
            <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <div className="min-w-0">
                <p className="font-medium">#{o.source_id} · {o.currency} {o.total}</p>
                <p className="break-all text-muted-foreground">{o.stores.name}{o.ordered_at && ` · ${new Date(o.ordered_at).toLocaleDateString()}`}</p>
              </div>
              {isAdmin && o.stores.platform === "woocommerce" ? (
                <select aria-label={`Status of order ${o.source_id}`} disabled={busy} className="rounded-md border bg-background px-2 py-1" value={o.status} onChange={(e) => void change(o.id, e.target.value)}>
                  {STATUSES.map((s) => <option key={s} value={s} disabled={s === "pending"}>{s}</option>)}
                </select>
              ) : <span>{o.status}</span>}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
