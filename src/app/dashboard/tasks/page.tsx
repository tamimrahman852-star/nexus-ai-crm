"use client";

import { useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Check, Plus, Trash2, Zap } from "lucide-react";

import { useCrm } from "@/components/crm/crm-provider";
import { DataGate } from "@/components/crm/data-gate";
import { useI18n } from "@/components/i18n/i18n-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { LEAD_PRIORITIES, type LeadPriority, type Task } from "@/types/crm";

const NO_LEAD = "none";

const PRIORITY_STYLE: Record<LeadPriority, string> = {
  High: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
  Medium: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  Low: "border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300",
};

export default function TasksPage() {
  const { t } = useI18n();
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("tasks.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("tasks.subtitle")}</p>
      </div>
      <DataGate>
        <TasksContent />
      </DataGate>
    </div>
  );
}

function TasksContent() {
  const { t } = useI18n();
  const { tasks, leads, now, mode, canWrite, createTask, toggleTask, deleteTask } = useCrm();

  const [title, setTitle] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [priority, setPriority] = useState<LeadPriority>("Medium");
  const [leadId, setLeadId] = useState<string>(NO_LEAD);
  const [saving, setSaving] = useState(false);
  const [showDone, setShowDone] = useState(false);

  // Guest data renders on the server too, so day maths uses UTC there to keep server and browser identical.
  const utc = mode === "guest";
  const dayKey = (date: Date) =>
    utc
      ? date.toISOString().slice(0, 10)
      : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  const todayKey = dayKey(now);
  const formatDue = (iso: string) =>
    new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: utc ? "UTC" : undefined });

  const groups = useMemo(() => {
    const open = tasks.filter((task) => !task.isDone);
    const keyOf = (task: Task) => (task.dueAt ? dayKey(new Date(task.dueAt)) : null);
    const byDue = (a: Task, b: Task) => (a.dueAt ?? "").localeCompare(b.dueAt ?? "");
    return {
      overdue: open.filter((task) => keyOf(task) !== null && keyOf(task)! < todayKey).sort(byDue),
      today: open.filter((task) => keyOf(task) === todayKey),
      upcoming: open.filter((task) => keyOf(task) !== null && keyOf(task)! > todayKey).sort(byDue),
      undated: open.filter((task) => task.dueAt === null),
      done: tasks.filter((task) => task.isDone),
    };
    // dayKey depends only on `utc`, which comes from `mode`
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks, todayKey, utc]);

  const companyOf = (id: string | null) => (id ? leads.find((lead) => lead.id === id)?.company : undefined);

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = title.trim();
    if (!trimmed) {
      toast.error("Enter what needs to be done.");
      return;
    }
    setSaving(true);
    try {
      await createTask({
        leadId: leadId === NO_LEAD ? null : leadId,
        title: trimmed.slice(0, 300),
        dueAt: dueDate ? new Date(utc ? `${dueDate}T12:00:00Z` : `${dueDate}T17:00:00`).toISOString() : null,
        priority,
      });
      setTitle("");
      setDueDate("");
      toast.success("Task added");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The task could not be saved. Try again.");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggle(task: Task) {
    try {
      await toggleTask(task.id, !task.isDone);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The task could not be updated. Try again.");
    }
  }

  async function handleDelete(task: Task) {
    try {
      await deleteTask(task.id);
      toast.success("Task deleted");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The task could not be deleted. Try again.");
    }
  }

  function renderRow(task: Task, tone?: "overdue") {
    const company = companyOf(task.leadId);
    return (
      <li key={task.id} className="flex items-start gap-3 py-3">
        <button
          type="button"
          role="checkbox"
          aria-checked={task.isDone}
          aria-label={task.isDone ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
          onClick={() => void handleToggle(task)}
          disabled={!canWrite}
          className={cn(
            "mt-0.5 grid size-5 shrink-0 place-items-center rounded border outline-none transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50",
            task.isDone ? "border-indigo-600 bg-indigo-600 text-white" : "border-input hover:border-indigo-500",
          )}
        >
          {task.isDone && <Check className="size-3.5" aria-hidden />}
        </button>
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm font-medium", task.isDone && "text-muted-foreground line-through")}>{task.title}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
            {task.dueAt && <span className={cn(tone === "overdue" && "font-medium text-red-600 dark:text-red-400")}>Due {formatDue(task.dueAt)}</span>}
            {company && <span>{company}</span>}
            {task.createdByRule && (
              <span className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
                <Zap className="size-3" aria-hidden />
                Created by automation
              </span>
            )}
          </p>
          {task.notes && <p className="mt-1 text-xs text-muted-foreground">{task.notes}</p>}
        </div>
        <Badge variant="outline" className={cn("hidden font-normal sm:inline-flex", PRIORITY_STYLE[task.priority])}>
          {task.priority}
        </Badge>
        {canWrite && (
          <Button variant="ghost" size="icon" onClick={() => void handleDelete(task)} aria-label={`Delete task ${task.title}`}>
            <Trash2 className="size-4" aria-hidden />
          </Button>
        )}
      </li>
    );
  }

  function renderGroup(id: string, label: string, items: Task[], tone?: "overdue") {
    if (items.length === 0) return null;
    return (
      <section aria-label={id}>
        <h2 className={cn("mb-1 text-sm font-semibold", tone === "overdue" && "text-red-600 dark:text-red-400")}>
          {label} <span className="font-normal text-muted-foreground">({items.length})</span>
        </h2>
        <ul className="divide-y">{items.map((task) => renderRow(task, tone))}</ul>
      </section>
    );
  }

  const openCount = groups.overdue.length + groups.today.length + groups.upcoming.length + groups.undated.length;

  return (
    <div className="space-y-6">
      {!canWrite && (
        <p className="rounded-md border bg-muted/50 p-3 text-sm text-muted-foreground">You have view-only access to this workspace, so tasks are read-only.</p>
      )}
      {canWrite && (
      <Card>
        <CardHeader>
          <CardTitle>{t("tasks.new")}</CardTitle>
          <CardDescription>Link it to a lead so it shows up next to that deal.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-3 md:grid-cols-[1fr_10rem_9rem_12rem_auto] md:items-end">
            <div>
              <label htmlFor="task-title" className="mb-1.5 block text-sm font-medium">
                Task
              </label>
              <Input id="task-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} placeholder="Send the proposal" />
            </div>
            <div>
              <label htmlFor="task-due" className="mb-1.5 block text-sm font-medium">
                Due date
              </label>
              <Input id="task-due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            </div>
            <div>
              <label htmlFor="task-priority" className="mb-1.5 block text-sm font-medium">
                Priority
              </label>
              <Select value={priority} onValueChange={(value) => setPriority(value as LeadPriority)}>
                <SelectTrigger id="task-priority" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {LEAD_PRIORITIES.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <label htmlFor="task-lead" className="mb-1.5 block text-sm font-medium">
                Lead (optional)
              </label>
              <Select value={leadId} onValueChange={setLeadId}>
                <SelectTrigger id="task-lead" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_LEAD}>No lead</SelectItem>
                  {leads.map((lead) => (
                    <SelectItem key={lead.id} value={lead.id}>
                      {lead.company}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={saving} className="bg-indigo-600 text-white hover:bg-indigo-500">
              <Plus className="size-4" aria-hidden />
              Add
            </Button>
          </form>
        </CardContent>
      </Card>
      )}

      <div className="space-y-6">
        {openCount === 0 && (
          <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted-foreground">
            No open tasks. Add one above, or let an automation rule create follow-ups for you.
          </p>
        )}
        {renderGroup("Overdue", t("tasks.overdue"), groups.overdue, "overdue")}
        {renderGroup("Today", t("tasks.today"), groups.today)}
        {renderGroup("Upcoming", t("tasks.upcoming"), groups.upcoming)}
        {renderGroup("No due date", t("tasks.noDue"), groups.undated)}

        {groups.done.length > 0 && (
          <section aria-label="Completed">
            <button type="button" onClick={() => setShowDone((value) => !value)} aria-expanded={showDone} className="text-sm font-semibold hover:underline">
              {t("tasks.completed")} <span className="font-normal text-muted-foreground">({groups.done.length})</span>
            </button>
            {showDone && <ul className="mt-1 divide-y">{groups.done.map((task) => renderRow(task))}</ul>}
          </section>
        )}
      </div>
    </div>
  );
}
