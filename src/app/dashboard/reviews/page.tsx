"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { getBrowserClient } from "@/lib/supabase/client";

interface Review { id: string; content: string; rating: number | null; verified_purchase: boolean | null; ai_label: string | null; ai_confidence: number | null; ai_risk: string | null; ai_explanation: string | null; decision: string | null }

const VIEWS = ["Needs approval", "Not analyzed", "All", "Log"] as const;

export default function ReviewsPage() {
  const { mode, workspaceId, isAdmin } = useCrm();
  const [view, setView] = useState<(typeof VIEWS)[number]>("Needs approval");
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [auto, setAuto] = useState(false);
  const [push, setPush] = useState(false);
  const [threshold, setThreshold] = useState(0.9);
  const [log, setLog] = useState<{ id: string; actor: string; action: string; detail: string | null; created_at: string }[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    let query = db.from("reviews").select("id, content, rating, verified_purchase, ai_label, ai_confidence, ai_risk, ai_explanation, decision").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(50);
    if (view === "Needs approval") query = query.eq("needs_review", true);
    if (view === "Not analyzed") query = query.is("analyzed_at", null);
    const [{ data, error }, settings] = await Promise.all([query, db.from("moderation_settings").select("auto_quarantine, sync_to_store, threshold").eq("workspace_id", workspaceId).maybeSingle()]);
    if (error) toast.error("Reviews could not be loaded.");
    setReviews(data ?? []);
    setAuto(settings.data?.auto_quarantine ?? false);
    setPush(settings.data?.sync_to_store ?? false);
    setThreshold(Number(settings.data?.threshold ?? 0.9));
    if (view === "Log") {
      const entries = await db.from("moderation_log").select("id, actor, action, detail, created_at").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(50);
      setLog(entries.data ?? []);
    }
  }, [mode, workspaceId, view]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function analyze() {
    setBusy(true);
    const response = await fetch("/api/reviews/moderate", { method: "POST" }).catch(() => null);
    const data = await response?.json().catch(() => null);
    if (response?.ok) toast.success(`Analyzed ${data.done} reviews${data.more ? ". Run again for more." : ""}`);
    else toast.error(data?.error ?? "Moderation failed.");
    await load();
    setBusy(false);
  }

  async function act(reviewId: string, action: string) {
    setBusy(true);
    const response = await fetch("/api/reviews/decide", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ reviewId, action }) }).catch(() => null);
    const data = await response?.json().catch(() => null);
    if (response?.ok) toast.success(data.store ? "Saved and updated on the store" : "Saved");
    else toast.error(data?.error ?? "The decision was not saved.");
    await load();
    setBusy(false);
  }

  async function saveSetting(change: { auto_quarantine?: boolean; sync_to_store?: boolean; threshold?: number }) {
    const { error } = (await getBrowserClient()?.from("moderation_settings").upsert({ workspace_id: workspaceId, ...change })) ?? {};
    if (error) toast.error("The setting was not saved.");
    else await load();
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">Review moderation needs a real account with a connected store.</p>;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reviews</h1>
        <p className="text-sm text-muted-foreground">Admin decisions change the store only when that option is on. Nothing is deleted.</p>
      </div>
      {isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-2 text-sm">
            <label className="flex items-center gap-2"><Switch checked={auto} onCheckedChange={(v) => void saveSetting({ auto_quarantine: v })} />Auto-quarantine clear spam (recorded here)</label>
            <label className="flex items-center gap-2"><Switch checked={push} onCheckedChange={(v) => void saveSetting({ sync_to_store: v })} />Send my decisions to WooCommerce (needs a Read/Write key)</label>
            <label className="flex items-center gap-2">Minimum confidence
              <select className="rounded-md border bg-background px-2 py-1" value={threshold} onChange={(e) => void saveSetting({ threshold: Number(e.target.value) })}>
                {[0.8, 0.9, 0.95, 0.99].map((n) => <option key={n} value={n}>{Math.round(n * 100)}%</option>)}
              </select>
            </label>
          </div>
          <Button disabled={busy} onClick={() => void analyze()}>{busy ? "Working…" : "Analyze new reviews"}</Button>
        </div>
      )}
      <div className="flex gap-1">
        {VIEWS.map((name) => <Button key={name} size="sm" variant={view === name ? "default" : "ghost"} onClick={() => { setView(name); setReviews(null); }}>{name}</Button>)}
      </div>
      {!reviews && <p className="text-sm text-muted-foreground">Loading…</p>}
      {view !== "Log" && reviews?.length === 0 && <p className="rounded-md border p-4 text-sm text-muted-foreground">Nothing here.</p>}
      {view === "Log" && (
        <ul className="divide-y text-sm">
          {log.length === 0 && <li className="py-2 text-muted-foreground">No entries yet.</li>}
          {log.map((entry) => (
            <li key={entry.id} className="py-2">
              <span className="font-medium">{entry.actor}: {entry.action.replace(/_/g, " ")}</span>
              <span className="block text-muted-foreground">{new Date(entry.created_at).toLocaleString()}{entry.detail && ` · ${entry.detail}`}</span>
            </li>
          ))}
        </ul>
      )}
      {view !== "Log" && reviews?.map((r) => (
        <Card key={r.id}>
          <CardContent className="space-y-2 text-sm">
            <div className="flex flex-wrap gap-2">
              <Badge variant="outline">{r.rating ?? "?"} ★</Badge>
              <Badge variant="outline">{r.verified_purchase ? "Verified" : "Unverified"}</Badge>
              {r.ai_label && <Badge>{r.ai_label.replace(/_/g, " ")} · {Math.round((r.ai_confidence ?? 0) * 100)}%</Badge>}
              {r.ai_risk && <Badge variant="outline">{r.ai_risk} risk</Badge>}
              {r.decision && <Badge variant="outline">{r.decision}</Badge>}
            </div>
            <p className="whitespace-pre-wrap break-words">{r.content}</p>
            {r.ai_explanation && <p className="text-muted-foreground">{r.ai_explanation}</p>}
            {isAdmin && (
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={busy} onClick={() => void act(r.id, "approved")}>Approve</Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(r.id, "hidden")}>Hide</Button>
                <Button size="sm" variant="outline" disabled={busy} onClick={() => void act(r.id, "quarantined")}>Quarantine</Button>
                {r.decision && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(r.id, "restore")}>Restore</Button>}
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(r.id, "flag")}>Flag</Button>
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void act(r.id, "resolve")}>Resolve</Button>
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
