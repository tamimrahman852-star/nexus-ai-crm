"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Attachments } from "@/components/commerce/attachments";
import { slaState } from "@/lib/commerce/sla";
import { useCrm } from "@/components/crm/crm-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getBrowserClient } from "@/lib/supabase/client";

interface Ticket { id: string; category: string; message: string; priority: string; status: string; notes: string; created_at: string; assignee_id: string | null }
const STATUSES = ["open", "in_progress", "resolved"] as const;
const label = (value: string) => value.replace(/_/g, " ");

export default function TicketsPage() {
  const { mode, workspaceId, isAdmin, members, loadAdminData } = useCrm();
  const [status, setStatus] = useState<string>("open");
  const [tickets, setTickets] = useState<Ticket[] | null>(null);

  const load = useCallback(async () => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    const { data, error } = await db.from("support_tickets").select("id, category, message, priority, status, notes, created_at, assignee_id").eq("workspace_id", workspaceId).eq("status", status).order("created_at", { ascending: status === "resolved" ? false : true }).limit(50);
    if (error) toast.error("Tickets could not be loaded.");
    setTickets(data ?? []);
  }, [mode, workspaceId, status]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  useEffect(() => {
    if (mode === "user" && isAdmin) void loadAdminData();
  }, [mode, isAdmin, loadAdminData]);

  async function change(id: string, values: { status?: string; notes?: string; assignee_id?: string | null }) {
    const resolved = values.status ? { resolved_at: values.status === "resolved" ? new Date().toISOString() : null } : {};
    const { error } = (await getBrowserClient()?.from("support_tickets").update({ ...values, ...resolved }).eq("id", id)) ?? {};
    if (error) toast.error("The ticket was not saved.");
    await load();
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">Tickets need a real account.</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Support tickets</h1>
      <div className="flex gap-1">
        {STATUSES.map((s) => <Button key={s} size="sm" className="capitalize" variant={status === s ? "default" : "ghost"} onClick={() => { setStatus(s); setTickets(null); }}>{label(s)}</Button>)}
      </div>
      {!tickets && <p className="text-sm text-muted-foreground">Loading…</p>}
      {tickets?.length === 0 && <p className="rounded-md border p-4 text-sm text-muted-foreground">No tickets here. Complaints found by Autopilot appear automatically.</p>}
      {tickets?.map((t) => (
        <Card key={t.id}>
          <CardContent className="space-y-2 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <Badge className="capitalize">{label(t.category)}</Badge>
              {t.priority === "high" && <Badge variant="outline">High priority</Badge>}
              {t.status !== "resolved" && <span className={slaState(t.created_at, t.priority).overdue ? "font-medium text-destructive" : "text-muted-foreground"}>{slaState(t.created_at, t.priority).text}</span>}
              <span className="text-muted-foreground">{new Date(t.created_at).toLocaleString()}</span>
            </div>
            <p className="whitespace-pre-wrap break-words">{t.message}</p>
            <textarea defaultValue={t.notes} rows={2} aria-label="Internal notes" placeholder="Internal notes" className="w-full rounded-md border bg-background p-2" onBlur={(e) => { if (e.target.value !== t.notes) void change(t.id, { notes: e.target.value }); }} />
            <Attachments folder={`${workspaceId}/${t.id}`} />
            {isAdmin && (
              <label className="flex items-center gap-2">Assigned to
                <select className="rounded-md border bg-background px-2 py-1" value={t.assignee_id ?? ""} onChange={(e) => void change(t.id, { assignee_id: e.target.value || null })}>
                  <option value="">Nobody</option>
                  {members.filter((m) => m.role !== "viewer").map((m) => <option key={m.userId} value={m.userId}>{m.name}</option>)}
                </select>
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              {STATUSES.filter((s) => s !== t.status).map((s) => <Button key={s} size="sm" variant="outline" className="capitalize" onClick={() => void change(t.id, { status: s })}>Mark {label(s)}</Button>)}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
