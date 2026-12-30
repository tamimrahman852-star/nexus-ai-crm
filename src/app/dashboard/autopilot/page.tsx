"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { getBrowserClient } from "@/lib/supabase/client";

interface Settings { autopilot?: boolean; auto_reply?: boolean; auto_confirm?: boolean; auto_quarantine?: boolean; sync_to_store?: boolean; email_alerts?: boolean; weekly_report?: boolean; confirm_limit?: number; business_info?: string; reply_language?: string; reply_templates?: string }
interface Reply { review_id: string; body: string; status: string; reviews: { content: string } | null }
interface Note { id: string; title: string; body: string | null; created_at: string }

const TOGGLES = [
  ["autopilot", "Autopilot on (acts on new reviews and orders only)"],
  ["auto_reply", "Reply to clearly positive reviews"],
  ["auto_quarantine", "Hide clear spam"],
  ["sync_to_store", "Apply hiding on the store too"],
  ["auto_confirm", "Send order confirmations to customers"],
  ["email_alerts", "Email me when something needs approval"],
  ["weekly_report", "Email me a weekly sales report"],
] as const;

export default function AutopilotPage() {
  const { mode, userId, workspaceId, isAdmin } = useCrm();
  const [settings, setSettings] = useState<Settings>({});
  const [replies, setReplies] = useState<Reply[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [stores, setStores] = useState<{ id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState("");
  const [comments, setComments] = useState<{ comment_id: string; message: string; reply: string | null }[]>([]);

  const load = useCallback(async () => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    const [s, r, n, st] = await Promise.all([
      db.from("moderation_settings").select("*").eq("workspace_id", workspaceId).maybeSingle(),
      db.from("review_replies").select("review_id, body, status, reviews(content)").eq("workspace_id", workspaceId).in("status", ["pending", "failed"]).limit(20),
      db.from("notifications").select("id, title, body, created_at").eq("workspace_id", workspaceId).eq("owner_id", userId).like("title", "Autopilot%").order("created_at", { ascending: false }).limit(30),
      db.from("stores").select("id, name").eq("workspace_id", workspaceId).eq("platform", "woocommerce").neq("status", "disconnected"),
    ]);
    setSettings(s.data ?? {});
    setReplies((r.data ?? []) as unknown as Reply[]);
    setNotes(n.data ?? []);
    setStores(st.data ?? []);
    const fb = await db.from("social_comments").select("comment_id, message, reply").eq("workspace_id", workspaceId).eq("status", "pending").limit(20);
    setComments(fb.data ?? []);
  }, [mode, userId, workspaceId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save(change: Settings) {
    const since = change.autopilot ? { autopilot_since: new Date().toISOString() } : {};
    const { error } = (await getBrowserClient()?.from("moderation_settings").upsert({ workspace_id: workspaceId, ...change, ...since })) ?? {};
    if (error) toast.error("The setting was not saved.");
    await load();
  }

  async function post(url: string, body: object | null, done: string) {
    setBusy(true);
    const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: body && JSON.stringify(body) }).catch(() => null);
    if (response?.ok) toast.success(done);
    else toast.error((await response?.json().catch(() => null))?.error ?? "Something went wrong.");
    await load();
    setBusy(false);
  }

  function connectWordPress(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    event.currentTarget.reset();
    void post("/api/automation/reply", { action: "wordpress", ...values }, "Saved");
  }

  if (mode !== "user" || !isAdmin) return <p className="text-sm text-muted-foreground">Autopilot is for owners and admins of a real account.</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold tracking-tight">Autopilot</h1>
        <Button disabled={busy || !settings.autopilot} onClick={() => void post("/api/automation/run", null, "Done")}>Run now</Button>
      </div>

      <Card>
        <CardContent className="space-y-3 text-sm">
          {TOGGLES.map(([key, label]) => (
            <label key={key} className="flex items-center gap-2"><Switch checked={Boolean(settings[key])} onCheckedChange={(v) => void save({ [key]: v })} />{label}</label>
          ))}
          <label className="block space-y-1">Business information the AI may use in replies (hours, delivery charge, return policy)
            <textarea key={settings.business_info} defaultValue={settings.business_info ?? ""} maxLength={4000} rows={4} className="w-full rounded-md border bg-background p-2" onBlur={(e) => void save({ business_info: e.target.value })} />
          </label>
          <label className="flex flex-wrap items-center gap-2">Reply language
            <select className="rounded-md border bg-background px-2 py-1" value={settings.reply_language ?? "auto"} onChange={(e) => void save({ reply_language: e.target.value })}>
              <option value="auto">Same as the customer</option>
              <option value="bn">Bengali</option>
              <option value="en">English</option>
            </select>
          </label>
          <label className="block space-y-1">Ready replies the AI should follow (one per line)
            <textarea key={settings.reply_templates} defaultValue={settings.reply_templates ?? ""} maxLength={4000} rows={4} className="w-full rounded-md border bg-background p-2" onBlur={(e) => void save({ reply_templates: e.target.value })} />
          </label>
          <label className="flex flex-wrap items-center gap-2">Orders above this total need you
            <Input type="number" min={0} className="w-32" key={settings.confirm_limit} defaultValue={settings.confirm_limit ?? 5000} onBlur={(e) => void save({ confirm_limit: Number(e.target.value) })} />
          </label>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Waiting for your approval</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-sm">
          {replies.length === 0 && <p className="text-muted-foreground">No replies waiting.</p>}
          {replies.map((r) => (
            <form key={r.review_id} className="space-y-2" onSubmit={(e) => {
              e.preventDefault();
              const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
              void post("/api/automation/reply", { action, reviewId: r.review_id, body: new FormData(e.currentTarget).get("body") }, "Saved");
            }}>
              <p className="break-words text-muted-foreground">{r.reviews?.content}</p>
              <textarea name="body" defaultValue={r.body} rows={3} aria-label="Reply" className="w-full rounded-md border bg-background p-2" />
              <div className="flex gap-2">
                <Button size="sm" type="submit" value="approve" disabled={busy}>Approve and publish</Button>
                <Button size="sm" type="submit" value="reject" variant="outline" disabled={busy}>Reject</Button>
              </div>
            </form>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>What happened</CardTitle></CardHeader>
        <CardContent>
          <ul className="divide-y text-sm">
            {notes.length === 0 && <li className="text-muted-foreground">Nothing yet.</li>}
            {notes.map((n) => (
              <li key={n.id} className="py-2">
                <span className={n.title === "Autopilot needs you" ? "font-medium text-destructive" : ""}>{n.body}</span>
                <span className="block text-muted-foreground">{new Date(n.created_at).toLocaleString()}</span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Facebook, Messenger, Instagram and WhatsApp</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-sm">
          {comments.map((c) => (
            <form key={c.comment_id} className="space-y-2" onSubmit={(e) => {
              e.preventDefault();
              const action = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
              void post("/api/automation/social", { action, commentId: c.comment_id, body: new FormData(e.currentTarget).get("body") }, "Saved");
            }}>
              <p className="break-words text-muted-foreground">{c.message}</p>
              <textarea name="body" defaultValue={c.reply ?? ""} rows={3} aria-label="Reply" className="w-full rounded-md border bg-background p-2" />
              <div className="flex gap-2">
                <Button size="sm" type="submit" value="approve" disabled={busy}>Approve and reply</Button>
                <Button size="sm" type="submit" value="reject" variant="outline" disabled={busy}>Reject</Button>
              </div>
            </form>
          ))}
          <form className="grid gap-2" onSubmit={(e) => {
            e.preventDefault();
            const values = Object.fromEntries(new FormData(e.currentTarget));
            e.currentTarget.reset();
            void post("/api/automation/social", { action: "connect", ...values }, "Page connected");
          }}>
            <select name="platform" aria-label="Platform" className="rounded-md border bg-background p-2">
              <option value="facebook">Facebook Page + Messenger</option>
              <option value="instagram">Instagram business account</option>
              <option value="whatsapp">WhatsApp Business number</option>
            </select>
            <Input name="pageId" required inputMode="numeric" placeholder="Page ID, Instagram ID or phone number ID" />
            <Input name="token" type="password" required placeholder="Access token" autoComplete="off" />
            <Button type="submit" disabled={busy}>Connect</Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>YouTube channel</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>Sign in with the Google account that owns the channel. Comments waiting for approval appear in the list above.</p>
          {/* A full page load is needed: this leaves the app for Google. */}
          <Button size="sm" onClick={() => window.location.assign("/api/automation/youtube")}>Connect YouTube</Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Your own website or app</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          <p>Your server sends each comment or message as <code className="break-all">POST /api/channels/inbound</code> with JSON <code>{'{"id","message"}'}</code> and gets back what to do. Keep the key on your server.</p>
          {key ? <p className="break-all">Authorization: <code>Bearer {key}</code></p> : (
            <Button size="sm" variant="outline" onClick={() => void fetch("/api/automation/social").then((r) => r.json()).then((d) => d.key ? setKey(d.key) : toast.error(d.error))}>Show API key</Button>
          )}
        </CardContent>
      </Card>

      {stores.length > 0 && (
        <Card>
          <CardHeader><CardTitle>WordPress login for publishing replies</CardTitle></CardHeader>
          <CardContent>
            <form onSubmit={connectWordPress} className="grid gap-2">
              <select name="storeId" aria-label="Store" className="rounded-md border bg-background p-2 text-sm">
                {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <Input name="user" required placeholder="WordPress username" autoComplete="off" />
              <Input name="password" type="password" required placeholder="Application password" autoComplete="off" />
              <Button type="submit" disabled={busy}>Save</Button>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
