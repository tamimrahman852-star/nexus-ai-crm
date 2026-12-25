"use client";

import { useEffect, useState } from "react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { getBrowserClient } from "@/lib/supabase/client";

interface Row { currency: string; revenue: number; orders: number }
const DAY = 86_400_000;
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);

/** "+12%" against the earlier period, or nothing to compare with. */
const change = (now: number, before: number) => (before > 0 ? `${now >= before ? "+" : ""}${Math.round(((now - before) / before) * 100)}%` : "no earlier sales");

export function CompareCard({ workspaceId }: { workspaceId: string }) {
  const [from, setFrom] = useState(() => iso(Date.now() - 29 * DAY));
  const [to, setTo] = useState(() => iso(Date.now()));
  const [data, setData] = useState<{ now: Row[]; before: Row[] } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const db = getBrowserClient();
    if (!db || !from || !to || from > to) return;
    let stale = false;
    // The earlier period has the same number of days and ends the day before this one starts.
    const length = Date.parse(to) - Date.parse(from) + DAY;
    const query = (a: string, b: string) => db.rpc("sales_between", { p_ws: workspaceId, p_from: a, p_to: b });
    void Promise.all([query(from, to), query(iso(Date.parse(from) - length), iso(Date.parse(from) - DAY))]).then(([now, before]) => {
      if (stale) return;
      setFailed(Boolean(now.error || before.error));
      setData({ now: (now.data ?? []) as Row[], before: (before.data ?? []) as Row[] });
    });
    return () => { stale = true; };
  }, [workspaceId, from, to]);

  const currencies = data ? [...new Set([...data.now, ...data.before].map((r) => r.currency))] : [];

  return (
    <Card>
      <CardHeader><CardTitle>Compare with the period before</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex flex-wrap gap-2">
          <Input type="date" className="w-auto" aria-label="From" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />
          <Input type="date" className="w-auto" aria-label="To" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </div>
        {failed && <p role="alert" className="text-destructive">The comparison could not be loaded.</p>}
        {!failed && data && currencies.length === 0 && <p className="text-muted-foreground">No sales in either period.</p>}
        {!failed && currencies.map((currency) => {
          const now = data?.now.find((r) => r.currency === currency);
          const before = data?.before.find((r) => r.currency === currency);
          return (
            <div key={currency} className="rounded-md border p-3">
              <p>Revenue {currency} {Number(now?.revenue ?? 0).toLocaleString()} <span className="text-muted-foreground">({change(Number(now?.revenue ?? 0), Number(before?.revenue ?? 0))})</span></p>
              <p>Orders {now?.orders ?? 0} <span className="text-muted-foreground">({change(Number(now?.orders ?? 0), Number(before?.orders ?? 0))})</span></p>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
