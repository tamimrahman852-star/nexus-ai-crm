"use client";

import Link from "next/link";
import { useMemo } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Sparkles, Trophy, Users, Wallet, Workflow, type LucideIcon } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { DataGate, EmptyWorkspace } from "@/components/crm/data-gate";
import { useCrm } from "@/components/crm/crm-provider";
import { buildRevenueSeries } from "@/lib/analytics";
import {
  demoRevenueForecast,
  formatCurrency,
  getDashboardKpis,
  getLeadSourceStats,
  getRecentAiActivities,
  timeAgo,
} from "@/lib/demo-data";

const INDIGO = "#6366f1";
const EMERALD = "#10b981";

interface KpiCardProps {
  label: string;
  value: string;
  hint: string;
  icon: LucideIcon;
}

function KpiCard({ label, value, hint, icon: Icon }: KpiCardProps) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 p-5">
        <div className="min-w-0">
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="mt-1.5 text-3xl font-semibold tabular-nums tracking-tight">{value}</p>
          <p className="mt-1 text-xs text-muted-foreground">{hint}</p>
        </div>
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
          <Icon className="size-5" aria-hidden />
        </span>
      </CardContent>
    </Card>
  );
}

interface TooltipEntry {
  name?: unknown;
  value?: unknown;
  color?: string;
}

interface ChartTooltipProps {
  active?: boolean;
  label?: unknown;
  payload?: readonly TooltipEntry[];
  currency?: boolean;
}

function ChartTooltip({ active, label, payload, currency = false }: ChartTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div className="rounded-md border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-md">
      <p className="mb-1 font-medium">{String(label ?? "")}</p>
      {payload.map((entry) => (
        <p key={String(entry.name)} className="flex items-center gap-2">
          <span className="size-2 rounded-full" style={{ backgroundColor: entry.color }} />
          <span className="text-muted-foreground">{String(entry.name)}</span>
          <span className="ml-auto pl-3 font-medium tabular-nums">
            {currency ? formatCurrency(Number(entry.value ?? 0)) : String(entry.value)}
          </span>
        </p>
      ))}
    </div>
  );
}

export default function DashboardOverviewPage() {
  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Executive overview</h1>
        <p className="text-sm text-muted-foreground">Pipeline health, revenue outlook, and what the AI noticed today.</p>
      </div>
      <DataGate>
        <OverviewContent />
      </DataGate>
    </div>
  );
}

function OverviewContent() {
  const { leads, activities, tasks, now, mode, winModel, winChance } = useCrm();
  const openTasks = tasks
    .filter((task) => !task.isDone)
    .sort((a, b) => (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999"))
    .slice(0, 5);

  const kpis = useMemo(() => getDashboardKpis(leads), [leads]);
  const sourceStats = useMemo(() => getLeadSourceStats(leads).sort((a, b) => b.leads - a.leads), [leads]);
  const recent = useMemo(() => getRecentAiActivities(6, leads, activities), [leads, activities]);
  const revenue = useMemo(() => (mode === "guest" ? demoRevenueForecast : buildRevenueSeries(leads, now, (lead) => { const chance = winChance(lead); return chance === null ? null : chance / 100; })), [mode, leads, now, winChance]);
  
  if (leads.length === 0) {
    return (
      <EmptyWorkspace>
        <Link href="/dashboard/pipeline" className="inline-flex h-9 items-center rounded-md bg-indigo-600 px-4 text-sm font-medium text-white transition-colors hover:bg-indigo-500">
          Go to pipeline to add a lead
        </Link>
      </EmptyWorkspace>
    );
  }

  return (
    <div className="space-y-6">
      <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Total pipeline value"
          value={formatCurrency(kpis.totalPipelineValue, true)}
          hint={`Across ${kpis.activeLeads} open deals`}
          icon={Wallet}
        />
        <KpiCard
          label="Win rate"
          value={`${kpis.winRate}%`}
          hint={kpis.wonCount + kpis.lostCount === 0 ? "No closed deals yet" : `${kpis.wonCount} won, ${kpis.lostCount} lost`}
          icon={Trophy}
        />
        <KpiCard
          label="Active leads"
          value={String(kpis.activeLeads)}
          hint="Not yet closed won"
          icon={Users}
        />
        <KpiCard
          label="High-intent AI leads"
          value={String(kpis.highIntentLeads)}
          hint="Open deals with an AI score of 80 or higher"
          icon={Sparkles}
        />
      </section>

      <section className="grid gap-4 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader>
            <CardTitle>Revenue forecast</CardTitle>
            <CardDescription>{mode === "guest" ? "Actual revenue against the forecast, with the next three months projected." : winModel ? `Won deals by month, plus the open pipeline weighted by a win chance learned from your ${winModel.trainedOn} closed deals.` : "Won deals by month, plus the open pipeline weighted by AI score over the next three months."}</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-72 text-muted-foreground" role="img" aria-label="Area chart of monthly actual revenue and forecast">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={revenue} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} className="stroke-border" />
                  <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fill: "currentColor", fontSize: 12 }} />
                  <YAxis
                    tickLine={false}
                    axisLine={false}
                    width={48}
                    tick={{ fill: "currentColor", fontSize: 12 }}
                    tickFormatter={(value: number) => `$${Math.round(value / 1000)}k`}
                  />
                  <Tooltip content={<ChartTooltip currency />} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  <Area
                    type="monotone"
                    dataKey="forecast"
                    name="Forecast"
                    stroke={EMERALD}
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    fill="none"
                  />
                  <Area
                    type="monotone"
                    dataKey="actual"
                    name="Actual"
                    stroke={INDIGO}
                    strokeWidth={2}
                    fill={INDIGO}
                    fillOpacity={0.14}
                    connectNulls={false}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Lead sources</CardTitle>
            <CardDescription>Where leads come from, and how many of them closed.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-72 text-muted-foreground" role="img" aria-label="Bar chart of leads and won deals by source">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={sourceStats} layout="vertical" margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} className="stroke-border" />
                  <XAxis
                    type="number"
                    allowDecimals={false}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "currentColor", fontSize: 12 }}
                  />
                  <YAxis
                    type="category"
                    dataKey="source"
                    width={92}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: "currentColor", fontSize: 12 }}
                  />
                  <Tooltip cursor={{ fill: "rgba(99,102,241,0.08)" }} content={<ChartTooltip />} />
                  <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
                  <Bar dataKey="leads" name="Leads" fill={INDIGO} radius={[0, 4, 4, 0]} barSize={10} />
                  <Bar dataKey="won" name="Won" fill={EMERALD} radius={[0, 4, 4, 0]} barSize={10} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </section>

      <section className="grid gap-4 lg:grid-cols-5">
      <Card className="lg:col-span-3">
        <CardHeader>
          <CardTitle>Recent AI activities</CardTitle>
          <CardDescription>Insights and automation runs from the last few days. Select one to open the lead in the pipeline.</CardDescription>
        </CardHeader>
        <CardContent>
          {recent.length === 0 && <p className="py-4 text-sm text-muted-foreground">No AI insights or automation runs yet.</p>}
          <ul className="divide-y">
            {recent.map((item) => {
              const isAutomation = item.type === "automation";
              const Icon = isAutomation ? Workflow : Sparkles;
              return (
                <li key={item.id}>
                  <Link
                    href={`/dashboard/pipeline?q=${encodeURIComponent(item.company)}`}
                    className="flex items-start gap-3 py-3 transition-colors hover:bg-muted/50 focus-visible:outline-2 focus-visible:outline-indigo-500"
                  >
                    <span
                      className={
                        isAutomation
                          ? "mt-0.5 grid size-8 shrink-0 place-items-center rounded-md bg-amber-500/10 text-amber-600 dark:text-amber-400"
                          : "mt-0.5 grid size-8 shrink-0 place-items-center rounded-md bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                      }
                    >
                      <Icon className="size-4" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{item.title}</span>
                        <Badge variant="secondary" className="font-normal">
                          {item.company}
                        </Badge>
                      </span>
                      <span className="mt-0.5 block text-sm text-muted-foreground">{item.description}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(item.createdAt, now)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Open tasks</CardTitle>
            <CardDescription>The next things to do, soonest first.</CardDescription>
          </CardHeader>
          <CardContent>
            {openTasks.length === 0 ? (
              <p className="py-4 text-sm text-muted-foreground">Nothing to do. Add a task from a lead or the Tasks page.</p>
            ) : (
              <ul className="divide-y">
                {openTasks.map((task) => (
                  <li key={task.id} className="py-2.5">
                    <p className="text-sm font-medium">{task.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {task.dueAt ? `Due ${new Date(task.dueAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: mode === "guest" ? "UTC" : undefined })}` : "No due date"}
                      {task.createdByRule ? " · created by automation" : ""}
                    </p>
                  </li>
                ))}
              </ul>
            )}
            <Link href="/dashboard/tasks" className="mt-3 inline-block text-sm font-medium text-indigo-600 underline-offset-4 hover:underline dark:text-indigo-400">
              View all tasks
            </Link>
          </CardContent>
        </Card>
      </section>
    </div>
  );
}
