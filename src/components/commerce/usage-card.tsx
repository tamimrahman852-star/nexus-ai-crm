"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getBrowserClient } from "@/lib/supabase/client";

interface Usage { kind: string; used: number; cap: number | null }
const NAMES: Record<string, string> = { integrations: "Store connections", members: "Team members", customers: "Customers", orders: "Orders this month", comments: "Reviews and messages this month" };

export function UsageCard({ workspaceId }: { workspaceId: string }) {
  const [rows, setRows] = useState<Usage[]>([]);

  useEffect(() => {
    void getBrowserClient()?.rpc("plan_usage", { p_ws: workspaceId }).then(({ data }) => setRows((data ?? []) as Usage[]));
  }, [workspaceId]);

  if (!rows.length) return null;
  return (
    <Card>
      <CardHeader><CardTitle>Plan usage</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        {rows.map((r) => {
          const percent = r.cap ? Math.round((Number(r.used) / Number(r.cap)) * 100) : 0;
          const step = [100, 90, 75, 50].find((level) => percent >= level);
          return (
            <div key={r.kind}>
              <p className={percent >= 90 ? "text-destructive" : ""}>{NAMES[r.kind] ?? r.kind}: {Number(r.used).toLocaleString("en-US")} of {r.cap == null ? "custom" : Number(r.cap).toLocaleString("en-US")}{step && ` (${step === 100 ? "limit reached" : `over ${step}%`})`}</p>
              <progress className="h-2 w-full" max={100} value={Math.min(percent, 100)} aria-label={NAMES[r.kind] ?? r.kind} />
            </div>
          );
        })}
        <Link href="/pricing" className="underline">Compare plans</Link>
      </CardContent>
    </Card>
  );
}
