"use client";

import { Bar, BarChart, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { downloadCsv } from "@/lib/commerce/csv";

export interface Daily {
  days: { day: string; revenue: number; cost: number }[];
  plans: { plan: string; workspaces: number }[];
}

export function PlatformCharts({ daily, from, to }: { daily: Daily; from: string; to: string }) {
  return (
    <Card>
      <CardHeader><CardTitle>Day by day</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {daily.days.length === 0 ? (
          <p className="text-muted-foreground">Nothing in this period.</p>
        ) : (
          <>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={daily.days}>
                  <XAxis dataKey="day" fontSize={12} />
                  <YAxis fontSize={12} width={48} />
                  <Tooltip />
                  <Legend />
                  <Bar dataKey="revenue" name="Money received $" fill="#6366f1" />
                  <Bar dataKey="cost" name="AI and recorded costs $" fill="#f59e0b" />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <Button size="sm" variant="outline" onClick={() => downloadCsv(`platform-${from}-${to}`, ["day", "revenue_usd", "cost_usd"], daily.days.map((d) => [d.day, d.revenue, d.cost]))}>Export CSV</Button>
          </>
        )}
        <p className="text-muted-foreground">Payment fees are not included in the daily cost.</p>
        {daily.plans.map((p) => <p key={p.plan} className="capitalize">{p.plan.replace(/_/g, " ")}: {p.workspaces}</p>)}
      </CardContent>
    </Card>
  );
}
