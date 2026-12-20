import { LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STAGES, type LeadPriority, type LeadSource, type LeadStage, type ViewMode } from "@/types/crm";

/** Everything that narrows or arranges the pipeline. It lives in the address, so a link, a chart bar, or a saved view can open it. */
export interface PipelineFilters {
  q: string;
  priority: "all" | LeadPriority;
  source: "all" | LeadSource;
  stage: "all" | LeadStage;
  /** "all", "me", "none", or a teammate's user id */
  assignee: string;
  /** Open deals with no contact for more than a week */
  idle: boolean;
  minScore: number;
  view: ViewMode;
}

export const DEFAULT_FILTERS: PipelineFilters = { q: "", priority: "all", source: "all", stage: "all", assignee: "all", idle: false, minScore: 0, view: "kanban" };

export const IDLE_DAYS = 7;

interface ParamReader {
  get(name: string): string | null;
}

function oneOf<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  return value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

/** Reads filters from a query string. Anything unrecognised is ignored, so a hand-edited link can never break the page. */
export function parseFilters(params: ParamReader): PipelineFilters {
  const assignee = params.get("assignee");
  const minScore = Number(params.get("minScore"));
  return {
    q: (params.get("q") ?? "").slice(0, 100),
    priority: oneOf(params.get("priority"), LEAD_PRIORITIES) ?? "all",
    source: oneOf(params.get("source"), LEAD_SOURCES) ?? "all",
    stage: oneOf(params.get("stage"), LEAD_STAGES) ?? "all",
    assignee: assignee && /^[A-Za-z0-9_-]{1,100}$/.test(assignee) ? assignee : "all",
    idle: params.get("idle") === "1",
    minScore: Number.isFinite(minScore) ? Math.min(100, Math.max(0, Math.round(minScore))) : 0,
    view: params.get("view") === "table" ? "table" : "kanban",
  };
}

/** Writes only the filters that differ from the defaults. */
export function filtersToParams(filters: PipelineFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.priority !== "all") params.set("priority", filters.priority);
  if (filters.source !== "all") params.set("source", filters.source);
  if (filters.stage !== "all") params.set("stage", filters.stage);
  if (filters.assignee !== "all") params.set("assignee", filters.assignee);
  if (filters.idle) params.set("idle", "1");
  if (filters.minScore > 0) params.set("minScore", String(filters.minScore));
  if (filters.view !== "kanban") params.set("view", filters.view);
  return params;
}

export interface SavedView {
  id: string;
  name: string;
  /** A query string such as "priority=High&view=table" */
  params: string;
}

export const BUILT_IN_VIEWS: SavedView[] = [
  { id: "builtin-mine", name: "My leads", params: "assignee=me&view=table" },
  { id: "builtin-high", name: "High priority", params: "priority=High&view=table" },
  { id: "builtin-idle", name: "Going quiet (idle 7+ days)", params: "idle=1&view=table" },
  { id: "builtin-hot", name: "Hot leads (AI score 80+)", params: "minScore=80&view=table" },
  { id: "builtin-unassigned", name: "Unassigned", params: "assignee=none&view=table" },
];

const STORAGE_PREFIX = "nexus:views:";
const MAX_SAVED_VIEWS = 20;

/** Saved views are kept in this browser, one list per workspace. They are a convenience, not shared data. */
export function loadSavedViews(workspaceId: string): SavedView[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_PREFIX + workspaceId);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is SavedView => typeof item?.id === "string" && typeof item?.name === "string" && typeof item?.params === "string")
      .map((item) => ({ id: item.id.slice(0, 60), name: item.name.slice(0, 60), params: item.params.slice(0, 400) }))
      .slice(0, MAX_SAVED_VIEWS);
  } catch {
    return [];
  }
}

export function storeSavedViews(workspaceId: string, views: SavedView[]): boolean {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + workspaceId, JSON.stringify(views.slice(0, MAX_SAVED_VIEWS)));
    return true;
  } catch {
    return false;
  }
}
