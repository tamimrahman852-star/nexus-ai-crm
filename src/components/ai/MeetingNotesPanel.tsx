"use client";

import { useState } from "react";
import { Loader2, NotebookPen } from "lucide-react";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { LEAD_STAGES, type Lead, type LeadStage } from "@/types/crm";

interface MeetingResult {
  summary: string;
  decisions: string[];
  actionItems: { title: string; dueInDays: number | null }[];
  buyingSignals: string[];
  risks: string[];
  suggestedStage: LeadStage | null;
  sentiment: "positive" | "neutral" | "negative";
}

interface Outcome {
  result: MeetingResult;
  provider: "gemini" | "openai" | "mock";
  note?: string;
}

const SENTIMENT_STYLE = { positive: "text-emerald-600 dark:text-emerald-400", neutral: "text-muted-foreground", negative: "text-red-600 dark:text-red-400" } as const;

/** Paste raw meeting notes, get a summary and action items, and save the ones you want to the lead. */
export function MeetingNotesPanel({ lead }: { lead: Lead }) {
  const { mode, now, saveMeeting } = useCrm();
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [picked, setPicked] = useState<boolean[]>([]);
  const [signalsPicked, setSignalsPicked] = useState(true);
  const [applyStage, setApplyStage] = useState(false);

  async function handleSummarize() {
    setBusy(true);
    setOutcome(null);
    try {
      const response = await fetch("/api/ai/meeting", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(mode === "guest" ? { notes, guestLead: { company: lead.company, stage: lead.stage } } : { notes, leadId: lead.id }),
      });
      const data = (await response.json().catch(() => null)) as (Outcome & { error?: string }) | null;
      if (!response.ok || !data?.result) throw new Error(data?.error ?? "The notes could not be summarized.");
      setOutcome(data);
      setPicked(data.result.actionItems.map(() => true));
      setSignalsPicked(true);
      setApplyStage(false);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The notes could not be summarized.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSave() {
    if (!outcome) return;
    setSaving(true);
    try {
      const { result } = outcome;
      await saveMeeting(lead.id, {
        summary: result.summary,
        decisions: result.decisions,
        tasks: result.actionItems
          .filter((_, index) => picked[index])
          .map((item) => ({ title: item.title, dueAt: item.dueInDays === null ? null : new Date(now.getTime() + item.dueInDays * 86_400_000).toISOString() })),
        newSignals: signalsPicked ? result.buyingSignals : [],
        stage: applyStage ? result.suggestedStage : null,
      });
      toast.success("Meeting saved to the timeline");
      setOutcome(null);
      setNotes("");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The meeting could not be saved.");
    } finally {
      setSaving(false);
    }
  }

  const result = outcome?.result;
  const stageChange = result?.suggestedStage && result.suggestedStage !== lead.stage && LEAD_STAGES.includes(result.suggestedStage) ? result.suggestedStage : null;

  return (
    <section aria-labelledby="copilot-meeting" className="space-y-3">
      <h3 id="copilot-meeting" className="text-sm font-semibold">
        Meeting notes
      </h3>
      <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Paste the notes from a call or meeting" aria-label="Meeting notes" maxLength={8000} className="min-h-28 text-[13px]" disabled={busy || saving} />
      <Button variant="outline" onClick={() => void handleSummarize()} disabled={busy || saving || notes.trim().length < 10}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <NotebookPen className="size-4" aria-hidden />}
        Summarize
      </Button>

      {result && outcome && (
        <div className="space-y-3 rounded-md border p-3 text-sm">
          <p>
            {result.summary} <span className={cn("text-xs font-medium", SENTIMENT_STYLE[result.sentiment])}>({result.sentiment} tone)</span>
          </p>
          {outcome.note && <p className="text-xs text-muted-foreground">{outcome.note}</p>}
          {outcome.provider === "mock" && !outcome.note && <p className="text-xs text-muted-foreground">Read by the built-in reader. Connect an AI provider for a deeper summary.</p>}

          {result.decisions.length > 0 && (
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Decisions</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {result.decisions.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {result.actionItems.length > 0 ? (
            <fieldset>
              <legend className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Create these tasks</legend>
              <ul className="mt-1 space-y-1.5">
                {result.actionItems.map((item, index) => (
                  <li key={`${item.title}-${index}`}>
                    <label className="flex cursor-pointer items-start gap-2">
                      <input type="checkbox" checked={picked[index] ?? false} onChange={(event) => setPicked((current) => current.map((value, i) => (i === index ? event.target.checked : value)))} className="mt-1 size-4 accent-indigo-600" />
                      <span>
                        {item.title}
                        <span className="text-xs text-muted-foreground">{item.dueInDays === null ? "" : item.dueInDays === 0 ? " · today" : ` · in ${item.dueInDays} ${item.dueInDays === 1 ? "day" : "days"}`}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ) : (
            <p className="text-xs text-muted-foreground">No action items were found.</p>
          )}

          {result.buyingSignals.length > 0 && (
            <label className="flex cursor-pointer items-start gap-2">
              <input type="checkbox" checked={signalsPicked} onChange={(event) => setSignalsPicked(event.target.checked)} className="mt-1 size-4 accent-indigo-600" />
              <span>
                Add as buying signals: <span className="text-muted-foreground">{result.buyingSignals.join("; ")}</span>
              </span>
            </label>
          )}
          {result.risks.length > 0 && <p className="text-xs text-amber-700 dark:text-amber-300">Risks noticed: {result.risks.join("; ")}</p>}
          {stageChange && (
            <label className="flex cursor-pointer items-start gap-2">
              <input type="checkbox" checked={applyStage} onChange={(event) => setApplyStage(event.target.checked)} className="mt-1 size-4 accent-indigo-600" />
              <span>
                Move this deal from {lead.stage} to <span className="font-medium">{stageChange}</span> <span className="text-muted-foreground">(a suggestion, so check it first)</span>
              </span>
            </label>
          )}

          <Button onClick={() => void handleSave()} disabled={saving} className="bg-indigo-600 text-white hover:bg-indigo-500">
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Save to this lead
          </Button>
        </div>
      )}
    </section>
  );
}
