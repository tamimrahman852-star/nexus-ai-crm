"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  ArrowRightLeft,
  Check,
  Copy,
  FileText,
  Loader2,
  Maximize2,
  Mail,
  Pencil,
  Send,
  Phone,
  RefreshCw,
  Trash2,
  Sparkles,
  Users,
  Workflow,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import Link from "next/link";

import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { CompanyLookupPanel } from "@/components/ai/CompanyLookupPanel";
import { MeetingNotesPanel } from "@/components/ai/MeetingNotesPanel";
import { WinChancePanel } from "@/components/ai/WinChancePanel";
import { useCrm } from "@/components/crm/crm-provider";
import { formatCurrency, timeAgo } from "@/lib/demo-data";
import { cn } from "@/lib/utils";
import {
  EMAIL_TONES,
  type Activity,
  type ActivityType,
  type AiAnalyzeRequest,
  type AiAnalyzeResponse,
  type AiEmailResult,
  type AiScoreResult,
  type EmailTone,
  type Lead,
  type SentEmail,
} from "@/types/crm";

export type LeadSection = "score" | "email" | "tasks" | "meeting" | "lookup" | "timeline";

interface LeadDetailProps {
  lead: Lead;
  activities: Activity[];
  /** The clock used for "3d ago" labels: the fixed demo date for guests, the real time for accounts. */
  now: Date;
  /** Load the AI score and email draft. False while the drawer is closed. */
  active: boolean;
  onAddNote?: (leadId: string, text: string) => Promise<void>;
  /** Which sections to show. Omit to show all of them. */
  sections?: LeadSection[];
}

interface LeadCopilotDrawerProps {
  lead: Lead | null;
  activities: Activity[];
  /** The clock used for "3d ago" labels: the fixed demo date for guests, the real time for accounts. */
  now: Date;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onEdit?: (lead: Lead) => void;
  onDelete?: (lead: Lead) => void;
  onAddNote?: (leadId: string, text: string) => Promise<void>;
}

const ACTIVITY_ICON: Record<ActivityType, LucideIcon> = {
  email: Mail,
  call: Phone,
  meeting: Users,
  note: FileText,
  stage_change: ArrowRightLeft,
  ai_insight: Sparkles,
  automation: Workflow,
};

const PROVIDER_LABEL: Record<AiAnalyzeResponse["provider"], string> = {
  mock: "Demo engine",
  gemini: "Gemini",
  openai: "OpenAI",
};

const ARC_LENGTH = Math.PI * 54;

const EMAIL_STATUS_LABEL: Record<SentEmail["status"], string> = {
  queued: "Sending",
  sent: "Sent",
  delivered: "Delivered",
  bounced: "Bounced",
  complained: "Marked as spam",
  failed: "Failed",
};

const EMAIL_STATUS_STYLE: Record<SentEmail["status"], string> = {
  queued: "text-muted-foreground",
  sent: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  delivered: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
  bounced: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
  complained: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
  failed: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
};

interface ScoreState {
  key: string;
  score: AiScoreResult | null;
  provider: AiAnalyzeResponse["provider"];
  error: string | null;
}

interface EmailState {
  key: string;
  subject: string;
  body: string;
  error: string | null;
}

function toneColor(score: number): string {
  if (score >= 80) return "text-emerald-500";
  if (score >= 60) return "text-amber-500";
  return "text-slate-400";
}

function ScoreGauge({ score, label }: { score: number; label: string }) {
  return (
    <div className="flex items-center gap-4">
      <div className="relative h-20 w-32 shrink-0" role="img" aria-label={`AI lead score ${score} out of 100, ${label}`}>
        <svg viewBox="0 0 128 72" className="h-full w-full">
          <path d="M 10 64 A 54 54 0 0 1 118 64" fill="none" strokeWidth="10" strokeLinecap="round" className="stroke-muted" />
          <path
            d="M 10 64 A 54 54 0 0 1 118 64"
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            stroke="currentColor"
            className={cn("transition-all duration-700 ease-out", toneColor(score))}
            strokeDasharray={ARC_LENGTH}
            strokeDashoffset={ARC_LENGTH * (1 - score / 100)}
          />
        </svg>
        <span className="absolute inset-x-0 bottom-0 text-center text-2xl font-semibold tabular-nums leading-none">{score}</span>
      </div>
      <div>
        <p className="text-sm text-muted-foreground">AI lead score</p>
        <p className={cn("text-lg font-semibold", toneColor(score))}>{label}</p>
      </div>
    </div>
  );
}

async function requestAnalysis(body: AiAnalyzeRequest, signal: AbortSignal): Promise<AiAnalyzeResponse> {
  const response = await fetch("/api/ai/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
        ? data.error
        : "The AI request failed. Try again.";
    throw new Error(message);
  }
  return data as AiAnalyzeResponse;
}

export function LeadDetail({ lead, activities, now, active, onAddNote, sections }: LeadDetailProps) {
  const [tone, setTone] = useState<EmailTone>("Professional");
  const [scoreState, setScoreState] = useState<ScoreState | null>(null);
  const [emailState, setEmailState] = useState<EmailState | null>(null);
  const [copied, setCopied] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [noteText, setNoteText] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);
  const { tasks, createTask, toggleTask, mode, canWrite, emails, sendEmail } = useCrm();
  const [sending, setSending] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDue, setTaskDue] = useState("");
  const [taskSaving, setTaskSaving] = useState(false);

  const leadId = lead.id;

  // Results are stored under the request they answer. Loading is derived from "no result for the
  // current request yet", so stale responses are ignored and no state is set synchronously in effects.
  const scoreKey = `${leadId}:${reloadKey}`;
  const emailKey = `${leadId}:${tone}:${reloadKey}`;
  const scoreCurrent = scoreState?.key === scoreKey ? scoreState : null;
  const emailCurrent = emailState?.key === emailKey ? emailState : null;

  const scoreLoading = active && scoreCurrent === null;
  const emailLoading = active && emailCurrent === null;
  const score = scoreCurrent?.score ?? null;
  const scoreProvider = scoreCurrent?.provider ?? "mock";
  const scoreError = scoreCurrent?.error ?? null;
  const subject = emailCurrent?.subject ?? "";
  const body = emailCurrent?.body ?? "";
  const emailError = emailCurrent?.error ?? null;

  // Lead score and insights: load whenever a different lead is opened (or the user retries).
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const key = scoreKey;

    requestAnalysis({ mode: "score", lead, activities }, controller.signal)
      .then((result) => {
        if (result.score) {
          setScoreState({ key, score: result.score, provider: result.provider, error: null });
        } else {
          setScoreState({ key, score: null, provider: result.provider, error: "The AI returned no score. Try again." });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setScoreState({
          key,
          score: null,
          provider: "mock",
          error: error instanceof Error ? error.message : "The AI request failed. Try again.",
        });
      });

    return () => controller.abort();
    // Re-scoring follows the lead's identity, not every edit to the lead object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, leadId, reloadKey]);

  // Outreach email: regenerate when the lead or tone changes.
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const key = emailKey;

    requestAnalysis({ mode: "email", lead, activities, tone }, controller.signal)
      .then((result) => {
        const email: AiEmailResult | undefined = result.email;
        if (email) {
          setEmailState({ key, subject: email.subject, body: email.body, error: null });
        } else {
          setEmailState({ key, subject: "", body: "", error: "The AI returned no email. Try again." });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setEmailState({
          key,
          subject: "",
          body: "",
          error: error instanceof Error ? error.message : "The email could not be generated. Try again.",
        });
      });

    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, leadId, tone, reloadKey]);

  function updateEmail(patch: Partial<Pick<EmailState, "subject" | "body">>) {
    setEmailState((current) => (current ? { ...current, ...patch } : current));
  }

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(`Subject: ${subject}\n\n${body}`);
      setCopied(true);
      toast.success("Email copied to clipboard");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Copy failed. Select the text and copy it manually.");
    }
  }, [subject, body]);

  async function handleAddNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!onAddNote || !noteText.trim()) return;
    setNoteSaving(true);
    try {
      await onAddNote(lead.id, noteText);
      setNoteText("");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The note could not be saved. Try again.");
    } finally {
      setNoteSaving(false);
    }
  }

  async function handleAddTask(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!taskTitle.trim()) return;
    setTaskSaving(true);
    try {
      await createTask({
        leadId: lead.id,
        title: taskTitle.trim().slice(0, 300),
        dueAt: taskDue ? new Date(mode === "guest" ? `${taskDue}T12:00:00Z` : `${taskDue}T17:00:00`).toISOString() : null,
        priority: lead.priority,
      });
      setTaskTitle("");
      setTaskDue("");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The task could not be saved. Try again.");
    } finally {
      setTaskSaving(false);
    }
  }

  async function handleSend() {
    setSending(true);
    try {
      await sendEmail(lead.id, subject, body);
      toast.success(`Email sent to ${lead.email}`);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The email could not be sent. Try again.");
    } finally {
      setSending(false);
    }
  }

  const leadEmails = emails.filter((item) => item.leadId === lead.id).slice(0, 6);
  const leadTasks = tasks.filter((task) => task.leadId === lead.id);

  const shownScore = score?.score ?? lead.aiScore;
  const shownLabel = score?.label ?? (lead.aiScore >= 80 ? "Hot" : lead.aiScore >= 60 ? "Warm" : "Cold");
  const timeline = activities.slice(0, 8);

  const show = (name: LeadSection) => !sections || sections.includes(name);

  return (
    <div className="space-y-6">
          {show("score") && (
<section aria-labelledby="copilot-score" className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 id="copilot-score" className="text-sm font-semibold">
                Buying intent
              </h3>
              <span className="text-xs text-muted-foreground">{PROVIDER_LABEL[scoreProvider]}</span>
            </div>

            <ScoreGauge score={shownScore} label={shownLabel} />
            <WinChancePanel lead={lead} />

            {scoreLoading && (
              <div className="space-y-2" aria-live="polite" aria-busy="true">
                {[0, 1, 2].map((item) => (
                  <div key={item} className="h-4 animate-pulse rounded bg-muted" style={{ width: `${92 - item * 12}%` }} />
                ))}
                <span className="sr-only">Analyzing lead</span>
              </div>
            )}

            {scoreError && (
              <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm">
                <p>{scoreError}</p>
                <Button variant="outline" size="sm" className="mt-2" onClick={() => setReloadKey((key) => key + 1)}>
                  <RefreshCw className="size-4" aria-hidden />
                  Try again
                </Button>
              </div>
            )}

            {score && !scoreLoading && (
              <>
                <ul className="space-y-2">
                  {score.insights.map((insight) => (
                    <li key={insight} className="flex gap-2.5 text-sm">
                      <Sparkles className="mt-0.5 size-4 shrink-0 text-indigo-500" aria-hidden />
                      <span>{insight}</span>
                    </li>
                  ))}
                </ul>
                <div className="rounded-md bg-indigo-500/10 p-3 text-sm">
                  <p className="font-medium">Recommended next step</p>
                  <p className="mt-0.5 text-muted-foreground">{score.recommendedNextStep}</p>
                </div>
              </>
            )}
          </section>
      )}

          {show("email") && (
<section aria-labelledby="copilot-email" className="space-y-3">
            <h3 id="copilot-email" className="text-sm font-semibold">
              Outreach email
            </h3>

            <Tabs value={tone} onValueChange={(value) => setTone(value as EmailTone)}>
              <TabsList className="w-full" aria-label="Email tone">
                {EMAIL_TONES.map((option) => (
                  <TabsTrigger key={option} value={option}>
                    {option}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>

            {emailError ? (
              <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm">
                <p>{emailError}</p>
                <Button variant="outline" size="sm" className="mt-2" onClick={() => setReloadKey((key) => key + 1)}>
                  <RefreshCw className="size-4" aria-hidden />
                  Try again
                </Button>
              </div>
            ) : (
              <div className={cn("space-y-2", emailLoading && "opacity-60")} aria-busy={emailLoading}>
                <Input value={subject} onChange={(event) => updateEmail({ subject: event.target.value })} aria-label="Email subject" placeholder="Subject" />
                <Textarea
                  value={body}
                  onChange={(event) => updateEmail({ body: event.target.value })}
                  aria-label="Email body"
                  placeholder={emailLoading ? "Writing the email…" : "Email body"}
                  className="min-h-56 text-[13px] leading-relaxed"
                />
              </div>
            )}

            <div className="flex items-center gap-2">
              <Button onClick={handleCopy} disabled={emailLoading || !body} className="bg-indigo-600 text-white hover:bg-indigo-500">
                {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                {copied ? "Copied" : "Copy email"}
              </Button>
              <Button variant="outline" onClick={() => setReloadKey((key) => key + 1)} disabled={emailLoading}>
                <RefreshCw className={cn("size-4", emailLoading && "animate-spin")} aria-hidden />
                Regenerate
              </Button>
              {canWrite && (
                <Button
                  variant="outline"
                  onClick={() => void handleSend()}
                  disabled={sending || emailLoading || !body || !subject || !lead.email}
                  title={lead.email ? `Send to ${lead.email}` : "Add an email address to this lead first"}
                >
                  {sending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
                  Send
                </Button>
              )}
            </div>
            {canWrite && (
              <p className="text-xs text-muted-foreground">
                {lead.email ? `Sends from your workspace to ${lead.email}. Replies go to your own inbox.` : "Add an email address to this lead to send email."}
              </p>
            )}

            {leadEmails.length > 0 && (
              <ul className="space-y-2 pt-1" aria-label="Emails sent to this lead">
                {leadEmails.map((item) => (
                  <li key={item.id} className="rounded-md border p-2.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate font-medium">{item.subject}</span>
                      <Badge variant="outline" className={cn("shrink-0 font-normal", EMAIL_STATUS_STYLE[item.status])}>
                        {EMAIL_STATUS_LABEL[item.status]}
                      </Badge>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {item.sentAt ? timeAgo(item.sentAt, now) : timeAgo(item.createdAt, now)}
                      {item.tracking ? ` · ${item.openedCount} ${item.openedCount === 1 ? "open" : "opens"} · ${item.clickCount} ${item.clickCount === 1 ? "click" : "clicks"}` : ""}
                    </p>
                    {item.error && <p className="mt-0.5 text-xs text-destructive">{item.error}</p>}
                  </li>
                ))}
                {leadEmails.some((item) => item.tracking) && (
                  <p className="text-xs text-muted-foreground">Open counts are approximate. Some mail apps load images automatically or block them.</p>
                )}
              </ul>
            )}
          </section>
      )}

          {show("tasks") && (
<section aria-labelledby="copilot-tasks" className="space-y-3">
            <h3 id="copilot-tasks" className="text-sm font-semibold">
              Tasks
            </h3>
            {canWrite && (
            <form onSubmit={handleAddTask} className="flex flex-wrap gap-2">
              <Input
                value={taskTitle}
                onChange={(event) => setTaskTitle(event.target.value)}
                placeholder="Add a follow-up task"
                aria-label="Task title"
                maxLength={300}
                disabled={taskSaving}
                className="min-w-40 flex-1"
              />
              <Input type="date" value={taskDue} onChange={(event) => setTaskDue(event.target.value)} aria-label="Task due date" disabled={taskSaving} className="w-40" />
              <Button type="submit" variant="outline" disabled={taskSaving || !taskTitle.trim()}>
                Add task
              </Button>
            </form>
            )}
            {leadTasks.length > 0 && (
              <ul className="space-y-2">
                {leadTasks.map((task) => (
                  <li key={task.id} className="flex items-center gap-2.5 text-sm">
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={task.isDone}
                      aria-label={task.isDone ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
                      disabled={!canWrite}
                      onClick={() => void toggleTask(task.id, !task.isDone).catch((cause: unknown) => toast.error(cause instanceof Error ? cause.message : "Could not update the task."))}
                      className={cn(
                        "grid size-5 shrink-0 place-items-center rounded border outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
                        task.isDone ? "border-indigo-600 bg-indigo-600 text-white" : "border-input hover:border-indigo-500",
                      )}
                    >
                      {task.isDone && <Check className="size-3.5" aria-hidden />}
                    </button>
                    <span className={cn("flex-1", task.isDone && "text-muted-foreground line-through")}>{task.title}</span>
                    {task.dueAt && (
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {new Date(task.dueAt).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: mode === "guest" ? "UTC" : undefined })}
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
      )}

          {show("meeting") && canWrite && <MeetingNotesPanel lead={lead} />}
          {show("lookup") && canWrite && mode === "user" && <CompanyLookupPanel lead={lead} />}

          {show("timeline") && (
<section aria-labelledby="copilot-timeline" className="space-y-3">
            <h3 id="copilot-timeline" className="text-sm font-semibold">
              Activity timeline
            </h3>
            {onAddNote && (
              <form onSubmit={handleAddNote} className="flex gap-2">
                <Input
                  value={noteText}
                  onChange={(event) => setNoteText(event.target.value)}
                  placeholder="Log a call, meeting, or note"
                  aria-label="Add a note to the timeline"
                  maxLength={1000}
                  disabled={noteSaving}
                />
                <Button type="submit" variant="outline" disabled={noteSaving || !noteText.trim()}>
                  Add note
                </Button>
              </form>
            )}
            {timeline.length === 0 ? (
              <p className="text-sm text-muted-foreground">No activity yet. Log a call or send the email above to get started.</p>
            ) : (
              <ol className="relative space-y-4 border-l pl-5">
                {timeline.map((activity) => {
                  const Icon = ACTIVITY_ICON[activity.type];
                  return (
                    <li key={activity.id} className="relative">
                      <span className="absolute -left-[30px] top-0.5 grid size-5 place-items-center rounded-full border bg-background text-muted-foreground">
                        <Icon className="size-3" aria-hidden />
                      </span>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-sm font-medium">{activity.title}</p>
                        <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(activity.createdAt, now)}</span>
                      </div>
                      <p className="mt-0.5 text-sm text-muted-foreground">{activity.description}</p>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
      )}
    </div>
  );
}


/** The slide-over version of a lead's detail, opened from the pipeline. */
export function LeadCopilotDrawer({ lead, activities, now, open, onOpenChange, onEdit, onDelete, onAddNote }: LeadCopilotDrawerProps) {
  if (!lead) return null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader className="border-b pb-4">
          <SheetTitle className="pr-8 text-lg">{lead.company}</SheetTitle>
          <SheetDescription>
            {lead.contactName}, {lead.contactRole}
          </SheetDescription>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Badge variant="secondary">{lead.stage}</Badge>
            <Badge variant="outline">{lead.priority} priority</Badge>
            <span className="text-sm font-semibold tabular-nums">{formatCurrency(lead.dealValue)}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Link href={`/dashboard/leads/${lead.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
              <Maximize2 className="size-4" aria-hidden />
              Open full page
            </Link>
            {onEdit && (
              <Button variant="outline" size="sm" onClick={() => onEdit(lead)}>
                <Pencil className="size-4" aria-hidden />
                Edit
              </Button>
            )}
            {onDelete && (
              <Button variant="outline" size="sm" onClick={() => onDelete(lead)} className="text-destructive hover:text-destructive">
                <Trash2 className="size-4" aria-hidden />
                Delete
              </Button>
            )}
          </div>
        </SheetHeader>
        <div className="px-4 pb-8">
          <LeadDetail lead={lead} activities={activities} now={now} active={open} onAddNote={onAddNote} />
        </div>
      </SheetContent>
    </Sheet>
  );
}
