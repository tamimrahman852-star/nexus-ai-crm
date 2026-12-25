"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";

import { OpenOrders } from "@/components/commerce/open-orders";
import { useCrm } from "@/components/crm/crm-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getBrowserClient } from "@/lib/supabase/client";

interface Action { key: string; priority: number; title: string; advice: string; link: string }
const LEVELS = ["", "Urgent", "Soon", "Idea"];

export default function TodayPage() {
  const { mode, workspaceId, isAdmin } = useCrm();
  const [items, setItems] = useState<Action[] | null>(null);
  const [plan, setPlan] = useState<{ briefing: string | null; briefing_at: string | null } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    const [list, settings] = await Promise.all([
      db.from("action_items").select("key, priority, title, advice, link").eq("workspace_id", workspaceId).eq("dismissed", false).order("priority"),
      db.from("moderation_settings").select("briefing, briefing_at").eq("workspace_id", workspaceId).maybeSingle(),
    ]);
    if (list.error) toast.error("The list could not be loaded.");
    setItems(list.data ?? []);
    setPlan(settings.data);
  }, [mode, workspaceId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function analyse() {
    setBusy(true);
    const response = await fetch("/api/automation/briefing", { method: "POST" }).catch(() => null);
    if (!response?.ok) toast.error((await response?.json().catch(() => null))?.error ?? "The analysis failed.");
    await load();
    setBusy(false);
  }

  async function dismiss(key: string) {
    const { error } = (await getBrowserClient()?.from("action_items").update({ dismissed: true }).eq("workspace_id", workspaceId).eq("key", key)) ?? {};
    if (error) toast.error("It was not saved.");
    await load();
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">The business manager needs a real account.</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Today</h1>
          <p className="text-sm text-muted-foreground">{plan?.briefing_at ? `Last checked ${new Date(plan.briefing_at).toLocaleString()}` : "Not checked yet."}</p>
        </div>
        {isAdmin && <Button disabled={busy} onClick={() => void analyse()}>{busy ? "Analysing…" : "Analyse now"}</Button>}
      </div>
      {plan?.briefing && <Card><CardContent className="whitespace-pre-wrap text-sm leading-7">{plan.briefing}</CardContent></Card>}
      {items?.length === 0 && plan?.briefing_at && <p className="rounded-md border p-4 text-sm text-muted-foreground">Nothing needs you in the data checked.</p>}
      {items?.map((a) => (
        <Card key={a.key}>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
            <div className="min-w-0 space-y-1">
              <Badge variant={a.priority === 1 ? "default" : "outline"}>{LEVELS[a.priority]}</Badge>
              <p className="font-medium">{a.title}</p>
              <p className="text-muted-foreground">{a.advice}</p>
            </div>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" asChild><Link href={a.link}>Open</Link></Button>
              <Button size="sm" variant="ghost" onClick={() => void dismiss(a.key)}>Dismiss</Button>
            </div>
          </CardContent>
        </Card>
      ))}
      <OpenOrders workspaceId={workspaceId} isAdmin={isAdmin} />
    </div>
  );
}
