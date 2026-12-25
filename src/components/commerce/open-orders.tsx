"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getBrowserClient } from "@/lib/supabase/client";

interface Order { id: string; source_id: string; status: string; total: number; currency: string; ordered_at: string | null; stores: { name: string; platform: string } }
const STATUSES = ["pending", "processing", "on-hold", "completed", "cancelled"];

export function OpenOrders({ workspaceId, isAdmin }: { workspaceId: string; isAdmin: boolean }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const open = await getBrowserClient()?.from("orders").select("id, source_id, status, total, currency, ordered_at, stores!inner(name, platform)").eq("workspace_id", workspaceId).in("status", ["pending", "processing", "on-hold"]).order("ordered_at").limit(30);
    if (open?.error) toast.error("Orders could not be loaded.");
    setOrders((open?.data ?? []) as unknown as Order[]);
  }, [workspaceId]);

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

  return (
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
  );
}
