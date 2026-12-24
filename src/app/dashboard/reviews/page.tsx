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

const VIEWS = ["Needs approval", "Not analyzed", "All"] as const;

export default function ReviewsPage() {
  const { mode, workspaceId, isAdmin } = useCrm();
  const [view, setView] = useState<(typeof VIEWS)[number]>("Needs approval");
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [auto, setAuto] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const db = getBrowserClient();
    if (mode !== "user" || !db) return;
    let query = db.from("reviews").select("id, content, rating, verified_purchase, ai_label, ai_confidence, ai_risk, ai_explanation, decision").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(50);
    if (view === "Needs approval") query = query.eq("needs_review", true);
    if (view === "Not analyzed") query = query.is("analyzed_at", null);
    const [{ data, error }, settings] = await Promise.all([query, db.from("moderation_settings").select("auto_quarantine").eq("workspace_id", workspaceId).maybeSingle()]);
    if (error) toast.error("Reviews could not be loaded.");
    setReviews(data ?? []);
    setAuto(settings.data?.auto_quarantine ?? false);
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

  async function act(id: string, decision: "approved" | "hidden" | "quarantined") {
    const db = getBrowserClient();
    if (!db) return;
    setBusy(true);
    const { error } = await db.from("reviews").update({ decision, needs_review: false }).eq("id", id).eq("workspace_id", workspaceId);
    const logged = error ? { error } : await db.from("moderation_log").insert({ workspace_id: workspaceId, review_id: id, actor: "admin", action: decision });
    if (error) toast.error("The decision was not saved.");
    else if (logged.error) toast.error("Saved, but the audit log entry failed.");
    await load();
    setBusy(false);
  }

  async function toggleAuto(value: boolean) {
    const { error } = (await getBrowserClient()?.from("moderation_settings").upsert({ workspace_id: workspaceId, auto_quarantine: value })) ?? {};
    if (error) toast.error("The setting was not saved.");
    else setAuto(value);
  }

  if (mode !== "user") return <p className="text-sm text-muted-foreground">Review moderation needs a real account with a connected store.</p>;

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Reviews</h1>
        <p className="text-sm text-muted-foreground">Decisions are recorded here only; they do not yet change the review on your store. Nothing is deleted.</p>
      </div>
      {isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm"><Switch checked={auto} onCheckedChange={(v) => void toggleAuto(v)} />Auto-quarantine clear spam (90%+ confidence)</label>
          <Button disabled={busy} onClick={() => void analyze()}>{busy ? "Working…" : "Analyze new reviews"}</Button>
        </div>
      )}
      <div className="flex gap-1">
        {VIEWS.map((name) => <Button key={name} size="sm" variant={view === name ? "default" : "ghost"} onClick={() => { setView(name); setReviews(null); }}>{name}</Button>)}
      </div>
      {!reviews && <p className="text-sm text-muted-foreground">Loading…</p>}
      {reviews?.length === 0 && <p className="rounded-md border p-4 text-sm text-muted-foreground">Nothing here.</p>}
      {reviews?.map((r) => (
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
              </div>
            )}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
