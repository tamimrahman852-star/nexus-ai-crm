"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getBrowserClient } from "@/lib/supabase/client";

interface Message { comment_id: string; kind: string; page_id: string; target: string | null; message: string; reply: string | null; status: string; ai_label: string | null; assignee_id: string | null; note: string; created_at: string; read_at: string | null }

const CHANNELS: Record<string, string> = { fb_comment: "Facebook comment", fb_message: "Messenger", ig_comment: "Instagram comment", ig_message: "Instagram message", wa_message: "WhatsApp", yt_comment: "YouTube", api: "Website/app", web_chat: "Website chat", email: "Email" };
const FILTERS = { waiting: ["pending", "failed"], replied: ["replied"], all: null } as const;

export default function InboxPage() {
  const { mode, workspaceId, isAdmin, members, loadAdminData } = useCrm();
  const [filter, setFilter] = useState<keyof typeof FILTERS>("waiting");
  const [channel, setChannel] = useState("");
  const [search, setSearch] = useState("");
  const [person, setPerson] = useState<Message | null>(null);
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (mode === "user" && isAdmin) void loadAdminData();
  }, [mode, isAdmin, loadAdminData]);

  const load = useCallback(async () => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    let query = db.from("social_comments").select("comment_id, kind, page_id, target, message, reply, status, ai_label, assignee_id, note, created_at, read_at").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(50);
    // One person's history: direct messages from the same sender on the same account.
    if (person) query = query.eq("page_id", person.page_id).eq("target", person.target ?? "");
    else {
      const statuses = FILTERS[filter];
      if (statuses) query = query.in("status", [...statuses]);
      if (channel) query = query.eq("kind", channel);
      if (search) query = query.ilike("message", `%${search.replace(/[\\%_]/g, "\\$&")}%`);
    }
    const { data, error } = await query;
    if (error) toast.error("The inbox could not be loaded.");
    setMessages((data ?? []) as Message[]);
  }, [mode, workspaceId, filter, channel, search, person]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save(id: string, values: { note?: string; assignee_id?: string | null; read_at?: string | null }) {
    const { data, error } = (await getBrowserClient()?.from("social_comments").update(values).eq("comment_id", id).select("comment_id")) ?? {};
    if (error || !data?.length) toast.error("Not saved.");
    else toast.success("Saved");
    await load();
  }

  async function reply(event: FormEvent<HTMLFormElement>, commentId: string) {
    event.preventDefault();
    const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
    const body = new FormData(event.currentTarget).get("body");
    setBusy(true);
    const response = await fetch("/api/automation/social", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, commentId, body: body || "-" }) }).catch(() => null);
    if (response?.ok) toast.success(action === "approve" ? "Reply sent" : "Closed without reply");
    else toast.error((await response?.json().catch(() => null))?.error ?? "Not sent.");
    await load();
    setBusy(false);
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">The inbox needs a real account with a connected channel.</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-3">
      <h1 className="text-2xl font-semibold tracking-tight">Inbox</h1>
      {person ? (
        <Button size="sm" variant="outline" onClick={() => { setPerson(null); setMessages(null); }}>← Back to inbox</Button>
      ) : (
        <div className="flex flex-wrap gap-2 text-sm">
          {(Object.keys(FILTERS) as (keyof typeof FILTERS)[]).map((f) => <Button key={f} size="sm" className="capitalize" variant={filter === f ? "default" : "ghost"} onClick={() => { setFilter(f); setMessages(null); }}>{f}</Button>)}
          <select aria-label="Channel" className="rounded-md border bg-background px-2 py-1" value={channel} onChange={(e) => setChannel(e.target.value)}>
            <option value="">All channels</option>
            {Object.entries(CHANNELS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
          <Input className="max-w-52" placeholder="Search messages" aria-label="Search messages" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
      )}
      {!messages && <p className="text-sm text-muted-foreground">Loading…</p>}
      {messages?.length === 0 && <p className="rounded-md border p-4 text-sm text-muted-foreground">No messages here. They arrive while Autopilot is on.</p>}
      {messages?.map((m) => (
        <div key={m.comment_id} className="space-y-2 rounded-md border p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            {!m.read_at && <span className="font-semibold text-indigo-600 dark:text-indigo-400">● New</span>}
            <Badge>{CHANNELS[m.kind] ?? m.kind}</Badge>
            {m.ai_label && <Badge variant="outline">{m.ai_label.replace(/_/g, " ")}</Badge>}
            <Badge variant="outline">{m.status}</Badge>
            <span className="text-muted-foreground">{new Date(m.created_at).toLocaleString()}</span>
          </div>
          <p className="whitespace-pre-wrap break-words">{m.message}</p>
          <Button size="sm" variant="ghost" onClick={() => void save(m.comment_id, { read_at: m.read_at ? null : new Date().toISOString() })}>{m.read_at ? "Mark unread" : "Mark read"}</Button>
          {m.status === "replied" && m.reply && <p className="break-words border-l-2 pl-2 text-muted-foreground">{m.reply}</p>}
          {isAdmin && (m.status === "pending" || m.status === "failed") && (
            <form key={m.reply} className="space-y-2" onSubmit={(e) => void reply(e, m.comment_id)}>
              <textarea name="body" defaultValue={m.reply ?? ""} maxLength={800} rows={3} aria-label="Reply" placeholder="Write a reply" className="w-full rounded-md border bg-background p-2" />
              <div className="flex gap-2">
                {m.kind !== "api" && <Button size="sm" type="submit" value="approve" disabled={busy}>Send reply</Button>}
                <Button size="sm" type="submit" value="reject" variant="outline" disabled={busy}>Close without reply</Button>
              </div>
            </form>
          )}
          <Input key={m.note} defaultValue={m.note} placeholder="Private team note" aria-label="Private note" onBlur={(e) => { if (e.target.value !== m.note) void save(m.comment_id, { note: e.target.value }); }} />
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin && (
              <select aria-label="Assigned to" className="rounded-md border bg-background px-2 py-1" value={m.assignee_id ?? ""} onChange={(e) => void save(m.comment_id, { assignee_id: e.target.value || null })}>
                <option value="">Not assigned</option>
                {members.filter((u) => u.role !== "viewer").map((u) => <option key={u.userId} value={u.userId}>{u.name}</option>)}
              </select>
            )}
            {!person && (m.kind.endsWith("_message") || m.kind === "web_chat" || m.kind === "email") && m.target && <Button size="sm" variant="ghost" onClick={() => { setPerson(m); setMessages(null); }}>Conversation history</Button>}
          </div>
        </div>
      ))}
    </div>
  );
}
