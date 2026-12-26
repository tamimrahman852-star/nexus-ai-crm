"use client";

import { useEffect, useState } from "react";
import Link from "next/link";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getBrowserClient } from "@/lib/supabase/client";

interface Status { plan: string; daily_limit: number | null; monthly_limit: number | null; daily_used: number; monthly_used: number }

export function CreditCard({ workspaceId }: { workspaceId: string }) {
  const [status, setStatus] = useState<Status | null>(null);

  useEffect(() => {
    void getBrowserClient()?.rpc("credit_status", { p_ws: workspaceId }).then(({ data }) => setStatus((data as Status[] | null)?.[0] ?? null));
  }, [workspaceId]);

  if (!status) return null;
  const line = (label: string, used: number, limit: number | null) => {
    const percent = limit ? Math.min(Math.round((used / limit) * 100), 100) : 0;
    return (
      <div>
        <p>{label}: {used} of {limit ?? "custom"}{percent >= 50 && ` (${percent}% used)`}</p>
        <progress className="h-2 w-full" max={100} value={percent} aria-label={label} />
      </div>
    );
  };
  return (
    <Card>
      <CardHeader><CardTitle className="capitalize">AI credits · {status.plan.replace("_", " ")} plan</CardTitle></CardHeader>
      <CardContent className="space-y-2 text-sm">
        {line("Today (UTC)", Number(status.daily_used), status.daily_limit)}
        {line("This month", Number(status.monthly_used), status.monthly_limit)}
        <Link href="/pricing" className="underline">See all plans</Link>
      </CardContent>
    </Card>
  );
}
