"use client";

import { Suspense, useMemo, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { DragDropContext, Draggable, Droppable, type DropResult } from "@hello-pangea/dnd";
import Papa from "papaparse";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, ArrowUpDown, Clock, Columns3, Download, Plus, Search, Table2, Trash2, Upload, X } from "lucide-react";

import { LeadCopilotDrawer } from "@/components/ai/LeadCopilotDrawer";
import { ConfirmDeleteDialog } from "@/components/crm/confirm-delete-dialog";
import { useCrm, type BulkChange } from "@/components/crm/crm-provider";
import { useI18n } from "@/components/i18n/i18n-provider";
import { DataGate, EmptyWorkspace } from "@/components/crm/data-gate";
import { InlineMoney, InlineSelect } from "@/components/crm/inline-cells";
import { LeadFormDialog } from "@/components/crm/lead-form-dialog";
import { ViewsMenu } from "@/components/crm/views-menu";
import { useDeleteWithUndo } from "@/components/crm/use-delete-lead";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { daysSince, formatCurrency, getLeadActivities, timeAgo } from "@/lib/demo-data";
import { DEFAULT_FILTERS, IDLE_DAYS, filtersToParams, parseFilters } from "@/lib/pipeline-filters";
import { cn } from "@/lib/utils";
import {
  isOpenStage,
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STAGES,
  type Lead,
  type LeadInput,
  type LeadPriority,
  type LeadSource,
  type LeadStage,
  type ViewMode,
} from "@/types/crm";

// ─── Constants & helpers ────────────────────────────────────────
const MAX_IMPORT_BYTES = 2 * 1024 * 1024;
const MAX_IMPORT_ROWS = 1000;
const IDLE_THRESHOLD_DAYS = 3;

const STAGE_DOT: Record<LeadStage, string> = {
  New: "bg-slate-400",
  Contacted: "bg-sky-500",
  Qualified: "bg-indigo-500",
  "Proposal Sent": "bg-amber-500",
  Won: "bg-emerald-500",
  Lost: "bg-rose-500",
};

const PRIORITY_STYLE: Record<LeadPriority, string> = {
  High: "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
  Medium: "border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
  Low: "border-slate-500/30 bg-slate-500/10 text-slate-700 dark:text-slate-300",
};

function isLeadStage(value: string): value is LeadStage {
  return (LEAD_STAGES as readonly string[]).includes(value);
}

function scoreClass(score: number): string {
  if (score >= 80) return "text-emerald-600 dark:text-emerald-400";
  if (score >= 60) return "text-amber-600 dark:text-amber-400";
  return "text-muted-foreground";
}

function normalizeHeader(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function pick<T extends string>(value: string | undefined, allowed: readonly T[], fallback: T): T {
  const match = allowed.find((option) => option.toLowerCase() === (value ?? "").trim().toLowerCase());
  return match ?? fallback;
}

function toNumber(value: string | undefined): number {
  const parsed = Number(String(value ?? "").replace(/[^0-9.]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Prevents spreadsheet formula injection when a cell is opened in Excel or Sheets. */
function safeCell(value: string | number): string | number {
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(value)) return `'${value}`;
  return value;
}

function rowToLeadInput(row: Record<string, string>): LeadInput | null {
  const company = (row.company ?? "").trim().slice(0, 200);
  const contactName = (row.contactname ?? row.contact ?? "").trim().slice(0, 200);
  if (!company || !contactName) return null;

  return {
    company,
    contactName,
    contactRole: (row.contactrole ?? row.title ?? "").trim().slice(0, 200),
    email: (row.email ?? "").trim().slice(0, 320),
    phone: (row.phone ?? "").trim().slice(0, 60),
    website: (row.website ?? "").trim().slice(0, 300),
    industry: (row.industry ?? "").trim().slice(0, 200),
    employees: Math.min(10_000_000, Math.round(toNumber(row.employees))),
    dealValue: Math.min(1_000_000_000, toNumber(row.dealvalue ?? row.value ?? row.amount)),
    stage: pick(row.stage, LEAD_STAGES, "New"),
    priority: pick(row.priority, LEAD_PRIORITIES, "Medium"),
    source: pick(row.source, LEAD_SOURCES, "Website"),
    intentSignals: [],
    owner: (row.owner ?? "").trim().slice(0, 200),
    assignedTo: null,
    notes: (row.notes ?? "").trim().slice(0, 2000),
  };
}

type SortKey = "company" | "dealValue" | "aiScore" | "lastActivityAt";
type SortDirection = "asc" | "desc";

// ─── Page ───────────────────────────────────────────────────────
export default function PipelinePage() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading pipeline…</p>}>
      <PipelineView />
    </Suspense>
  );
}

function PipelineView() {
  return (
    <DataGate>
      <PipelineContent />
    </DataGate>
  );
}

function PipelineContent() {
  const { t, stage: stageLabel, priority: priorityLabel } = useI18n();
  const { leads, activities, now, winChance, members, userId, workspaceId, canWrite, isAdmin, createLead, createLeads, updateLead, moveLead, patchLead, bulkUpdate, addNote } = useCrm();
  const deleteWithUndo = useDeleteWithUndo();
  const searchParams = useSearchParams();
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Filters live in the address (?priority=High&view=table), so links, chart bars, and saved views can open them.
  const initial = parseFilters(searchParams);
  const [view, setView] = useState<ViewMode>(initial.view);
  const [query, setQuery] = useState(initial.q);
  const [priorityFilter, setPriorityFilter] = useState<"all" | LeadPriority>(initial.priority);
  const [sourceFilter, setSourceFilter] = useState<"all" | LeadSource>(initial.source);
  const [assigneeFilter, setAssigneeFilter] = useState<string>(initial.assignee);
  const [stageFilter, setStageFilter] = useState<"all" | LeadStage>(initial.stage);
  const [idleOnly, setIdleOnly] = useState(initial.idle);
  const [minScore, setMinScore] = useState(initial.minScore);

  // When the address changes (a saved view, a link from a chart, the header search), adopt it.
  const addressSignature = filtersToParams(initial).toString();
  const [syncedSignature, setSyncedSignature] = useState(addressSignature);
  if (addressSignature !== syncedSignature) {
    setSyncedSignature(addressSignature);
    setView(initial.view);
    setQuery(initial.q);
    setPriorityFilter(initial.priority);
    setSourceFilter(initial.source);
    setAssigneeFilter(initial.assignee);
    setStageFilter(initial.stage);
    setIdleOnly(initial.idle);
    setMinScore(initial.minScore);
  }

  const [sortKey, setSortKey] = useState<SortKey>("aiScore");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  // A link such as /dashboard/pipeline?lead=ID (from the assistant) opens that lead's drawer.
  const leadParam = searchParams.get("lead");
  const [selectedId, setSelectedId] = useState<string | null>(leadParam);
  const [drawerOpen, setDrawerOpen] = useState(Boolean(leadParam));
  const [syncedLeadParam, setSyncedLeadParam] = useState(leadParam);
  if (leadParam !== syncedLeadParam) {
    setSyncedLeadParam(leadParam);
    if (leadParam) {
      setSelectedId(leadParam);
      setDrawerOpen(true);
    }
  }
  // /dashboard/pipeline?new=1 (from the command palette) opens the New lead form.
  const newParam = searchParams.get("new");
  const [formOpen, setFormOpen] = useState(newParam === "1" && canWrite);
  const [syncedNewParam, setSyncedNewParam] = useState(newParam);
  if (newParam !== syncedNewParam) {
    setSyncedNewParam(newParam);
    if (newParam === "1" && canWrite) setFormOpen(true);
  }
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const hasFilters = query.trim() !== "" || priorityFilter !== "all" || sourceFilter !== "all" || stageFilter !== "all" || assigneeFilter !== "all" || idleOnly || minScore > 0;

  const currentParams = filtersToParams({ ...DEFAULT_FILTERS, q: query, priority: priorityFilter, source: sourceFilter, stage: stageFilter, assignee: assigneeFilter, idle: idleOnly, minScore, view }).toString();
  const applyView = (params: string) => router.push(`/dashboard/pipeline${params ? `?${params}` : ""}`);

  // Selection for bulk actions (table view)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return leads.filter((lead) => {
      if (priorityFilter !== "all" && lead.priority !== priorityFilter) return false;
      if (sourceFilter !== "all" && lead.source !== sourceFilter) return false;
      if (assigneeFilter === "me" && lead.assignedTo !== userId) return false;
      if (assigneeFilter === "none" && lead.assignedTo !== null) return false;
      if (assigneeFilter !== "all" && assigneeFilter !== "me" && assigneeFilter !== "none" && lead.assignedTo !== assigneeFilter) return false;
      if (view === "table" && stageFilter !== "all" && lead.stage !== stageFilter) return false;
      if (idleOnly && !(isOpenStage(lead.stage) && daysSince(lead.lastActivityAt, now) > IDLE_DAYS)) return false;
      if (minScore > 0 && lead.aiScore < minScore) return false;
      if (!needle) return true;
      return [lead.company, lead.contactName, lead.contactRole, lead.industry, lead.email]
        .join(" ")
        .toLowerCase()
        .includes(needle);
    });
  }, [leads, query, priorityFilter, sourceFilter, stageFilter, assigneeFilter, idleOnly, minScore, now, userId, view]);

  const byStage = useMemo(() => {
    const groups = {} as Record<LeadStage, Lead[]>;
    for (const stage of LEAD_STAGES) {
      groups[stage] = filtered.filter((lead) => lead.stage === stage).sort((a, b) => b.aiScore - a.aiScore);
    }
    return groups;
  }, [filtered]);

  const sorted = useMemo(() => {
    const direction = sortDirection === "asc" ? 1 : -1;
    return [...filtered].sort((a, b) => {
      if (sortKey === "company") return a.company.localeCompare(b.company) * direction;
      if (sortKey === "lastActivityAt") {
        return (new Date(a.lastActivityAt).getTime() - new Date(b.lastActivityAt).getTime()) * direction;
      }
      return (a[sortKey] - b[sortKey]) * direction;
    });
  }, [filtered, sortKey, sortDirection]);

  const selectedLead = leads.find((lead) => lead.id === selectedId) ?? null;
  const editingLead = leads.find((lead) => lead.id === editingId) ?? null;
  const deletingLead = leads.find((lead) => lead.id === deletingId) ?? null;

  function openCreate() {
    setEditingId(null);
    setFormOpen(true);
  }

  function openEdit(lead: Lead) {
    setEditingId(lead.id);
    setFormOpen(true);
  }

  async function handleFormSubmit(input: LeadInput) {
    if (editingLead) {
      await updateLead(editingLead.id, input);
      toast.success(`${input.company} updated`);
    } else {
      const created = await createLead(input);
      toast.success(`${created.company} added to ${created.stage}`);
    }
    setFormOpen(false);
  }

  async function handleConfirmDelete() {
    if (!deletingLead) return;
    await deleteWithUndo([deletingLead.id]);
    if (selectedId === deletingLead.id) {
      setDrawerOpen(false);
      setSelectedId(null);
    }
    setDeletingId(null);
  }

  function openLead(lead: Lead) {
    setSelectedId(lead.id);
    setDrawerOpen(true);
  }

  function clearFilters() {
    setQuery("");
    setPriorityFilter("all");
    setSourceFilter("all");
    setStageFilter("all");
    setAssigneeFilter("all");
    setIdleOnly(false);
    setMinScore(0);
  }

  function toggleSort(key: SortKey) {
    if (sortKey === key) {
      setSortDirection((current) => (current === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDirection(key === "company" ? "asc" : "desc");
    }
  }

  function handleDragEnd(result: DropResult) {
    const { destination, source, draggableId } = result;
    if (!destination || destination.droppableId === source.droppableId) return;
    if (!isLeadStage(destination.droppableId)) return;
    void moveLead(draggableId, destination.droppableId);
  }

  const visibleSelected = sorted.filter((lead) => selectedIds.has(lead.id));
  const allVisibleSelected = sorted.length > 0 && visibleSelected.length === sorted.length;

  function toggleSelected(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function toggleAllVisible() {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) sorted.forEach((lead) => next.delete(lead.id));
      else sorted.forEach((lead) => next.add(lead.id));
      return next;
    });
  }

  async function handleBulkChange(change: BulkChange, description: string) {
    setBulkBusy(true);
    try {
      const result = await bulkUpdate(visibleSelected.map((lead) => lead.id), change);
      if (result.done > 0) toast.success(`${description}: ${result.done} ${result.done === 1 ? "lead" : "leads"} updated`);
      if (result.failed > 0) toast.error(`${result.failed} could not be changed. ${result.firstError ?? ""}`.trim());
    } finally {
      setBulkBusy(false);
    }
  }

  async function handleBulkDelete() {
    const result = await deleteWithUndo(visibleSelected.map((lead) => lead.id));
    setSelectedIds(new Set());
    setBulkDeleteOpen(false);
    return result;
  }

  function handleExport(list: Lead[] = sorted) {
    if (list.length === 0) {
      toast.error("There are no leads to export. Clear your filters and try again.");
      return;
    }

    const rows = list.map((lead) => ({
      company: safeCell(lead.company),
      contactName: safeCell(lead.contactName),
      contactRole: safeCell(lead.contactRole),
      email: safeCell(lead.email),
      phone: safeCell(lead.phone),
      website: safeCell(lead.website),
      industry: safeCell(lead.industry),
      employees: lead.employees,
      dealValue: lead.dealValue,
      stage: lead.stage,
      priority: lead.priority,
      source: lead.source,
      aiScore: lead.aiScore,
      owner: safeCell(lead.owner),
      notes: safeCell(lead.notes),
    }));

    const blob = new Blob([Papa.unparse(rows)], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "nexusai-leads.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success(`Exported ${rows.length} ${rows.length === 1 ? "lead" : "leads"}`);
  }

  function handleImport(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".csv")) {
      toast.error("Choose a .csv file. Export the current view to see the expected columns.");
      return;
    }
    if (file.size > MAX_IMPORT_BYTES) {
      toast.error("That file is larger than 2 MB. Split it into smaller files and import them one at a time.");
      return;
    }

    Papa.parse<Record<string, string>>(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: normalizeHeader,
      complete: (results) => {
        const rows = results.data.slice(0, MAX_IMPORT_ROWS);
        const imported = rows.map(rowToLeadInput).filter((lead): lead is LeadInput => lead !== null);
        const skipped = rows.length - imported.length;

        if (imported.length === 0) {
          toast.error("No leads were imported. Each row needs at least a company and contactName column.");
          return;
        }

        createLeads(imported)
          .then(() => {
            toast.success(
              `Imported ${imported.length} ${imported.length === 1 ? "lead" : "leads"}` +
                (skipped > 0 ? `. Skipped ${skipped} without a company or contact.` : "."),
            );
          })
          .catch((cause: unknown) => {
            toast.error(cause instanceof Error ? cause.message : "The import could not be saved. Try again.");
          });
      },
      error: () => {
        toast.error("The file could not be read. Check that it is a valid CSV and try again.");
      },
    });
  }

  function handleCardKeyDown(event: KeyboardEvent<HTMLDivElement>, lead: Lead) {
    if (event.key === "Enter") {
      event.preventDefault();
      openLead(lead);
    }
  }

  const sortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="size-3.5 opacity-50" aria-hidden />;
    return sortDirection === "asc" ? <ArrowUp className="size-3.5" aria-hidden /> : <ArrowDown className="size-3.5" aria-hidden />;
  };

  return (
    <div className="mx-auto max-w-[1600px] space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("pipeline.title")}</h1>
          <p className="text-sm text-muted-foreground">
            {filtered.length} {filtered.length === 1 ? "lead" : "leads"}
            {hasFilters ? " match your filters" : " in this workspace"}. Drag a card to change its stage, or select it to open the AI copilot.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={handleImport}
            aria-label="Import leads from a CSV file"
            tabIndex={-1}
          />
          {canWrite && (
            <>
              <Button size="sm" onClick={openCreate} className="bg-indigo-600 text-white hover:bg-indigo-500">
                <Plus className="size-4" aria-hidden />
                {t("pipeline.newLead")}
              </Button>
              <Button variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                <Upload className="size-4" aria-hidden />
                {t("pipeline.import")}
              </Button>
            </>
          )}
          <Button variant="outline" size="sm" onClick={() => handleExport()}>
            <Download className="size-4" aria-hidden />
            {t("pipeline.export")}
          </Button>
          <ViewsMenu workspaceId={workspaceId} currentParams={currentParams} onApply={applyView} />
          <Tabs value={view} onValueChange={(value) => setView(value as ViewMode)}>
            <TabsList>
              <TabsTrigger value="kanban">
                <Columns3 className="size-4" aria-hidden />
                {t("pipeline.board")}
              </TabsTrigger>
              <TabsTrigger value="table">
                <Table2 className="size-4" aria-hidden />
                {t("pipeline.table")}
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {leads.length === 0 && !canWrite && (
        <p className="rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
          This workspace has no leads yet. You have view-only access, so ask an admin to add some.
        </p>
      )}
      {leads.length === 0 && canWrite && (
        <EmptyWorkspace>
          <Button onClick={openCreate} className="bg-indigo-600 text-white hover:bg-indigo-500">
            <Plus className="size-4" aria-hidden />
            Add your first lead
          </Button>
        </EmptyWorkspace>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("pipeline.filter")}
            aria-label={t("pipeline.filter")}
            className="h-9 pl-9"
          />
        </div>

        <Select value={priorityFilter} onValueChange={(value) => setPriorityFilter(value as "all" | LeadPriority)}>
          <SelectTrigger className="h-9 w-36" aria-label="Filter by priority">
            <SelectValue placeholder={t("pipeline.priorityPlaceholder")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("pipeline.allPriorities")}</SelectItem>
            {LEAD_PRIORITIES.map((priority) => (
              <SelectItem key={priority} value={priority}>
                {priorityLabel(priority)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={sourceFilter} onValueChange={(value) => setSourceFilter(value as "all" | LeadSource)}>
          <SelectTrigger className="h-9 w-40" aria-label="Filter by source">
            <SelectValue placeholder={t("pipeline.sourcePlaceholder")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("pipeline.allSources")}</SelectItem>
            {LEAD_SOURCES.map((source) => (
              <SelectItem key={source} value={source}>
                {source}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>

        <Select value={assigneeFilter} onValueChange={setAssigneeFilter}>
          <SelectTrigger className="h-9 w-44" aria-label="Filter by assignee">
            <SelectValue placeholder={t("pipeline.assigneePlaceholder")} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">{t("pipeline.anyone")}</SelectItem>
            <SelectItem value="me">{t("pipeline.assignedToMe")}</SelectItem>
            <SelectItem value="none">{t("pipeline.unassigned")}</SelectItem>
            {members
              .filter((member) => member.userId !== userId)
              .map((member) => (
                <SelectItem key={member.userId} value={member.userId}>
                  {member.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>

        {view === "table" && (
          <Select value={stageFilter} onValueChange={(value) => setStageFilter(value as "all" | LeadStage)}>
            <SelectTrigger className="h-9 w-40" aria-label="Filter by stage">
              <SelectValue placeholder={t("pipeline.stagePlaceholder")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("pipeline.allStages")}</SelectItem>
              {LEAD_STAGES.map((stage) => (
                <SelectItem key={stage} value={stage}>
                  {stageLabel(stage)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <Button variant={idleOnly ? "default" : "outline"} size="sm" className="h-9" aria-pressed={idleOnly} onClick={() => setIdleOnly((value) => !value)}>
          <Clock className="size-4" aria-hidden />
          {t("pipeline.idle", { days: IDLE_DAYS })}
        </Button>
        {minScore > 0 && (
          <Button variant="default" size="sm" className="h-9" onClick={() => setMinScore(0)} aria-label={`AI score ${minScore} or more. Remove this filter`}>
            {t("pipeline.minScore", { n: minScore })}
            <X className="size-3.5" aria-hidden />
          </Button>
        )}

        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={clearFilters}>
            <X className="size-4" aria-hidden />
            {t("common.clearFilters")}
          </Button>
        )}
      </div>

      {view === "kanban" ? (
        <DragDropContext onDragEnd={handleDragEnd}>
          <div className="flex gap-3 overflow-x-auto pb-3">
            {LEAD_STAGES.map((stage) => {
              const columnLeads = byStage[stage];
              const total = columnLeads.reduce((sum, lead) => sum + lead.dealValue, 0);

              return (
                <section key={stage} aria-label={`${stage} ${t("pipeline.column")}`} className="flex w-72 shrink-0 flex-col rounded-xl bg-muted/50">
                  <header className="flex items-center gap-2 px-3 py-2.5">
                    <span className={cn("size-2 rounded-full", STAGE_DOT[stage])} aria-hidden />
                    <h2 className="text-sm font-semibold">{stageLabel(stage)}</h2>
                    <span className="text-xs text-muted-foreground">{columnLeads.length}</span>
                    <span className="ml-auto text-xs tabular-nums text-muted-foreground">{formatCurrency(total, true)}</span>
                  </header>

                  <Droppable droppableId={stage}>
                    {(provided, snapshot) => (
                      <div
                        ref={provided.innerRef}
                        {...provided.droppableProps}
                        className={cn(
                          "flex min-h-32 flex-1 flex-col gap-2 rounded-b-xl p-2 transition-colors",
                          snapshot.isDraggingOver && "bg-indigo-500/10",
                        )}
                      >
                        {columnLeads.map((lead, index) => {
                          const idle = isOpenStage(lead.stage) ? daysSince(lead.lastActivityAt, now) : 0;
                          return (
                            <Draggable key={lead.id} draggableId={lead.id} index={index} isDragDisabled={!canWrite}>
                              {(dragProvided, dragSnapshot) => (
                                <div
                                  ref={dragProvided.innerRef}
                                  {...dragProvided.draggableProps}
                                  {...dragProvided.dragHandleProps}
                                  role="button"
                                  onClick={() => openLead(lead)}
                                  onKeyDown={(event) => handleCardKeyDown(event, lead)}
                                  aria-label={`${lead.company}, ${formatCurrency(lead.dealValue)}, AI score ${lead.aiScore}. Press Enter to open, Space to pick up.`}
                                  className={cn(
                                    "rounded-lg border bg-card p-3 text-left shadow-xs outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-indigo-500",
                                    dragSnapshot.isDragging && "shadow-lg ring-2 ring-indigo-500/50",
                                  )}
                                >
                                  <div className="flex items-start justify-between gap-2">
                                    <div className="min-w-0">
                                      <p className="truncate text-sm font-medium">{lead.company}</p>
                                      <p className="truncate text-xs text-muted-foreground">{lead.contactName}</p>
                                    </div>
                                    <span className={cn("text-sm font-semibold tabular-nums", scoreClass(lead.aiScore))} title="AI score">
                                      {lead.aiScore}
                                    </span>
                                  </div>
                                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                                    <span className="text-sm font-semibold tabular-nums">{formatCurrency(lead.dealValue)}</span>
                                    <Badge variant="outline" className={cn("font-normal", PRIORITY_STYLE[lead.priority])}>
                                      {priorityLabel(lead.priority)}
                                    </Badge>
                                    {isOpenStage(lead.stage) && winChance(lead) !== null && (
                                      <span className="text-xs text-muted-foreground" title="Estimated win chance, learned from your closed deals">
                                        {winChance(lead)}% win
                                      </span>
                                    )}
                                    {lead.owner && (
                                      <span className="ml-auto text-xs text-muted-foreground" title={`Owner: ${lead.owner}`}>
                                        {lead.owner.split(" ")[0]}
                                      </span>
                                    )}
                                    {idle > IDLE_THRESHOLD_DAYS && (
                                      <span className="inline-flex items-center gap-1 text-xs text-amber-600 dark:text-amber-400">
                                        <Clock className="size-3" aria-hidden />
                                        Idle {idle}d
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )}
                            </Draggable>
                          );
                        })}
                        {provided.placeholder}
                        {columnLeads.length === 0 && !snapshot.isDraggingOver && (
                          <p className="px-2 py-6 text-center text-xs text-muted-foreground">
                            {hasFilters ? t("pipeline.noMatch") : t("pipeline.dropHere")}
                          </p>
                        )}
                      </div>
                    )}
                  </Droppable>
                </section>
              );
            })}
          </div>
        </DragDropContext>
      ) : (
        <div className="space-y-3">
          {canWrite && visibleSelected.length > 0 && (
            <div role="toolbar" aria-label="Bulk actions" className="flex flex-wrap items-center gap-2 rounded-lg border bg-indigo-500/10 px-3 py-2">
              <span className="text-sm font-medium">{t("bulk.selected", { n: visibleSelected.length })}</span>
              <Select disabled={bulkBusy} value="" onValueChange={(value) => void handleBulkChange({ stage: value as LeadStage }, `Moved to ${value}`)}>
                <SelectTrigger aria-label="Move selected leads to a stage" className="h-8 w-36 bg-background">
                  <SelectValue placeholder={t("bulk.moveTo")} />
                </SelectTrigger>
                <SelectContent>
                  {LEAD_STAGES.map((stage) => (
                    <SelectItem key={stage} value={stage}>
                      {stageLabel(stage)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select disabled={bulkBusy} value="" onValueChange={(value) => void handleBulkChange({ priority: value as LeadPriority }, `Priority set to ${value}`)}>
                <SelectTrigger aria-label="Set priority for selected leads" className="h-8 w-36 bg-background">
                  <SelectValue placeholder={t("bulk.setPriority")} />
                </SelectTrigger>
                <SelectContent>
                  {LEAD_PRIORITIES.map((priority) => (
                    <SelectItem key={priority} value={priority}>
                      {priorityLabel(priority)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                disabled={bulkBusy}
                value=""
                onValueChange={(value) => void handleBulkChange({ assignedTo: value === "unassigned" ? null : value }, value === "unassigned" ? "Unassigned" : `Assigned to ${members.find((member) => member.userId === value)?.name ?? "a teammate"}`)}
              >
                <SelectTrigger aria-label="Assign selected leads" className="h-8 w-36 bg-background">
                  <SelectValue placeholder={t("bulk.assign")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">{t("pipeline.unassigned")}</SelectItem>
                  {members
                    .filter((member) => member.role !== "viewer")
                    .map((member) => (
                      <SelectItem key={member.userId} value={member.userId}>
                        {member.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <Button variant="outline" size="sm" className="h-8 bg-background" onClick={() => handleExport(visibleSelected)}>
                <Download className="size-4" aria-hidden />
                {t("bulk.export")}
              </Button>
              <Button variant="outline" size="sm" className="h-8 bg-background text-destructive hover:text-destructive" onClick={() => setBulkDeleteOpen(true)}>
                <Trash2 className="size-4" aria-hidden />
                Delete
              </Button>
              <Button variant="ghost" size="sm" className="ml-auto h-8" onClick={() => setSelectedIds(new Set())}>
                {t("bulk.clear")}
              </Button>
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  {canWrite && (
                    <TableHead className="w-10">
                      <input type="checkbox" aria-label="Select all leads shown" checked={allVisibleSelected} onChange={toggleAllVisible} className="size-4 accent-indigo-600" />
                    </TableHead>
                  )}
                  <TableHead>
                    <button type="button" className="inline-flex items-center gap-1.5 font-medium" onClick={() => toggleSort("company")}>
                      {t("col.company")} {sortIcon("company")}
                    </button>
                  </TableHead>
                  <TableHead>{t("col.contact")}</TableHead>
                  <TableHead>{t("col.stage")}</TableHead>
                  <TableHead>{t("col.priority")}</TableHead>
                  <TableHead>{t("col.source")}</TableHead>
                  <TableHead>{t("col.owner")}</TableHead>
                  <TableHead className="text-right">
                    <button type="button" className="inline-flex items-center gap-1.5 font-medium" onClick={() => toggleSort("dealValue")}>
                      {t("col.value")} {sortIcon("dealValue")}
                    </button>
                  </TableHead>
                  <TableHead className="text-right">
                    <button type="button" className="inline-flex items-center gap-1.5 font-medium" onClick={() => toggleSort("aiScore")}>
                      {t("col.score")} {sortIcon("aiScore")}
                    </button>
                  </TableHead>
                  <TableHead className="text-right">{t("col.win")}</TableHead>
                  <TableHead>
                    <button type="button" className="inline-flex items-center gap-1.5 font-medium" onClick={() => toggleSort("lastActivityAt")}>
                      {t("col.last")} {sortIcon("lastActivityAt")}
                    </button>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sorted.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={canWrite ? 11 : 10} className="py-12 text-center text-sm text-muted-foreground">
                      No leads match these filters.{" "}
                      <button type="button" className="font-medium text-indigo-600 underline-offset-4 hover:underline dark:text-indigo-400" onClick={clearFilters}>
                        Clear filters
                      </button>
                    </TableCell>
                  </TableRow>
                ) : (
                  sorted.map((lead) => {
                    const chance = winChance(lead);
                    return (
                      <TableRow
                        key={lead.id}
                        tabIndex={0}
                        data-lead-row={lead.company}
                        onClick={() => openLead(lead)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") openLead(lead);
                        }}
                        className={cn("cursor-pointer focus-visible:bg-muted focus-visible:outline-none", selectedIds.has(lead.id) && "bg-indigo-500/5")}
                      >
                        {canWrite && (
                          <TableCell onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
                            <input type="checkbox" aria-label={`Select ${lead.company}`} checked={selectedIds.has(lead.id)} onChange={() => toggleSelected(lead.id)} className="size-4 accent-indigo-600" />
                          </TableCell>
                        )}
                        <TableCell>
                          <p className="font-medium">{lead.company}</p>
                          <p className="text-xs text-muted-foreground">{lead.industry}</p>
                        </TableCell>
                        <TableCell>
                          <p>{lead.contactName}</p>
                          <p className="text-xs text-muted-foreground">{lead.contactRole}</p>
                        </TableCell>
                        <TableCell>
                          {canWrite ? (
                            <InlineSelect<LeadStage> value={lead.stage} label={`Stage for ${lead.company}`} options={LEAD_STAGES.map((stage) => ({ value: stage, label: stageLabel(stage) }))} onChange={(stage) => moveLead(lead.id, stage)} />
                          ) : (
                            <span className="inline-flex items-center gap-2">
                              <span className={cn("size-2 rounded-full", STAGE_DOT[lead.stage])} aria-hidden />
                              {stageLabel(lead.stage)}
                            </span>
                          )}
                        </TableCell>
                        <TableCell>
                          {canWrite ? (
                            <InlineSelect<LeadPriority> value={lead.priority} label={`Priority for ${lead.company}`} options={LEAD_PRIORITIES.map((priority) => ({ value: priority, label: priorityLabel(priority) }))} onChange={(priority) => patchLead(lead.id, { priority })} />
                          ) : (
                            <Badge variant="outline" className={cn("font-normal", PRIORITY_STYLE[lead.priority])}>
                              {priorityLabel(lead.priority)}
                            </Badge>
                          )}
                        </TableCell>
                        <TableCell className="text-muted-foreground">{lead.source}</TableCell>
                        <TableCell>
                          {canWrite ? (
                            <InlineSelect<string>
                              value={lead.assignedTo ?? "unassigned"}
                              label={`Owner of ${lead.company}`}
                              options={[{ value: "unassigned", label: lead.assignedTo === null && lead.owner ? lead.owner : "Unassigned" }, ...members.filter((member) => member.role !== "viewer").map((member) => ({ value: member.userId, label: member.name }))]}
                              onChange={(value) => patchLead(lead.id, { assignedTo: value === "unassigned" ? null : value })}
                            />
                          ) : (
                            <span className="text-muted-foreground">{lead.owner || "Unassigned"}</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          {canWrite ? <InlineMoney value={lead.dealValue} label={`Deal value for ${lead.company}`} onSave={(dealValue) => patchLead(lead.id, { dealValue })} /> : <span className="font-medium tabular-nums">{formatCurrency(lead.dealValue)}</span>}
                        </TableCell>
                        <TableCell className={cn("text-right font-semibold tabular-nums", scoreClass(lead.aiScore))}>{lead.aiScore}</TableCell>
                        <TableCell className="text-right tabular-nums text-muted-foreground">{chance === null ? "–" : `${chance}%`}</TableCell>
                        <TableCell className="text-muted-foreground">{timeAgo(lead.lastActivityAt, now)}</TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      <LeadCopilotDrawer
        lead={selectedLead}
        activities={selectedLead ? getLeadActivities(selectedLead.id, activities) : []}
        now={now}
        open={drawerOpen}
        onOpenChange={setDrawerOpen}
        onEdit={canWrite ? openEdit : undefined}
        onDelete={selectedLead && (isAdmin || (canWrite && selectedLead.createdBy === userId)) ? (lead) => setDeletingId(lead.id) : undefined}
        onAddNote={canWrite ? addNote : undefined}
      />

      <LeadFormDialog open={formOpen} onOpenChange={setFormOpen} lead={editingLead} onSubmit={handleFormSubmit} />

      <ConfirmDeleteDialog
        open={deletingLead !== null}
        onOpenChange={(open) => {
          if (!open) setDeletingId(null);
        }}
        title={deletingLead ? `Delete ${deletingLead.company}?` : "Delete lead?"}
        description="This removes the lead and its activity history. You can undo for a few seconds, but undo does not bring the history back."
        onConfirm={handleConfirmDelete}
      />

      <ConfirmDeleteDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        title={`Delete ${visibleSelected.length} ${visibleSelected.length === 1 ? "lead" : "leads"}?`}
        description="This removes the leads and their activity history. Admins can delete any lead; other roles can only delete leads they created. You can undo for a few seconds, but undo does not bring the history back."
        onConfirm={async () => {
          await handleBulkDelete();
        }}
      />
    </div>
  );
}
