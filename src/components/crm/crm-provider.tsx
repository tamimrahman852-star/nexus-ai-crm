"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { createDemoRepository } from "@/lib/data/demo-repository";
import type { CrmRepository } from "@/lib/data/repository";
import { createSupabaseRepository } from "@/lib/data/supabase-repository";
import { DEMO_NOW, demoActivities, demoAutomationRules, demoLeads, demoMembers, demoTasks } from "@/lib/demo-data";
import { leadToInput } from "@/lib/lead-form";
import { trainWinModel, winChancePercent, type WinModel } from "@/lib/ml/win-model";
import { estimateLeadScore } from "@/lib/scoring";
import { getBrowserClient } from "@/lib/supabase/client";
import { permissionsFor, type Activity, type AssignableRole, type AuditEntry, type AutomationRule, type CaptureForm, type CaptureFormPatch, type NewCaptureForm, type SentEmail, type AutomationRun, type Invite, type Lead, type LeadInput, type LeadPriority, type LeadStage, type Member, type NewRule, type NewTask, type Notification, type Task, type WorkspaceRole } from "@/types/crm";

export type CrmMode = "guest" | "user";

export interface BulkChange {
  stage?: LeadStage;
  priority?: LeadPriority;
  /** A teammate's user id, or null to unassign. */
  assignedTo?: string | null;
}

export interface BulkResult {
  done: number;
  failed: number;
  firstError: string | null;
}

export interface MeetingSave {
  summary: string;
  decisions: string[];
  tasks: { title: string; dueAt: string | null }[];
  newSignals: string[];
  stage: LeadStage | null;
}
type Status = "loading" | "ready" | "error";

interface CrmContextValue {
  mode: CrmMode;
  userId: string;
  workspaceId: string;
  role: WorkspaceRole;
  canWrite: boolean;
  isAdmin: boolean;
  members: Member[];
  emails: SentEmail[];
  /** A win-probability model learned from this workspace's closed deals, or null while there is too little data. */
  winModel: WinModel | null;
  winModelReason: string | null;
  /** The win chance of an open lead as a percent, or null. */
  winChance: (lead: Lead) => number | null;
  saveMeeting: (leadId: string, outcome: MeetingSave) => Promise<void>;
  /** Changes one field of a lead (priority, deal value, or assignee) without opening the full form. */
  patchLead: (id: string, patch: { priority?: LeadPriority; dealValue?: number; assignedTo?: string | null }) => Promise<void>;
  bulkUpdate: (ids: string[], change: BulkChange) => Promise<BulkResult>;
  /** Deletes the leads it is allowed to, and returns copies of them so the delete can be undone. */
  bulkDelete: (ids: string[]) => Promise<BulkResult & { removed: Lead[] }>;
  /** Puts deleted leads back. Their activity history is not restored. */
  restoreLeads: (leads: Lead[]) => Promise<number>;
  now: Date;
  status: Status;
  error: string | null;
  leads: Lead[];
  activities: Activity[];
  rules: AutomationRule[];
  tasks: Task[];
  notifications: Notification[];
  runs: AutomationRun[];
  reload: () => void;
  createLead: (input: LeadInput) => Promise<Lead>;
  createLeads: (inputs: LeadInput[]) => Promise<Lead[]>;
  updateLead: (id: string, input: LeadInput) => Promise<void>;
  moveLead: (id: string, stage: LeadStage) => Promise<void>;
  deleteLead: (id: string) => Promise<void>;
  addNote: (leadId: string, text: string) => Promise<void>;
  createRule: (input: NewRule) => Promise<void>;
  toggleRule: (id: string, isActive: boolean) => Promise<void>;
  deleteRule: (id: string) => Promise<void>;
  createTask: (input: NewTask) => Promise<void>;
  toggleTask: (id: string, isDone: boolean) => Promise<void>;
  deleteTask: (id: string) => Promise<void>;
  markNotificationRead: (id: string) => Promise<void>;
  markAllNotificationsRead: () => Promise<void>;
  loadAdminData: () => Promise<{ invites: Invite[]; audit: AuditEntry[]; forms: CaptureForm[] }>;
  createForm: (input: NewCaptureForm) => Promise<CaptureForm>;
  updateForm: (id: string, patch: CaptureFormPatch) => Promise<CaptureForm>;
  deleteForm: (id: string) => Promise<void>;
  /** Sends an email to a lead through the server. Needs a real account and the email settings. */
  sendEmail: (leadId: string, subject: string, body: string) => Promise<SentEmail>;
  createInvite: (email: string, role: AssignableRole) => Promise<Invite>;
  revokeInvite: (id: string) => Promise<void>;
  setMemberRole: (userId: string, role: WorkspaceRole) => Promise<void>;
  removeMember: (userId: string) => Promise<void>;
  renameWorkspace: (name: string) => Promise<void>;
  /** Runs every active rule once and returns how many actions were performed. */
  runAutomationsNow: () => Promise<number>;
  seedSampleData: () => Promise<void>;
}

const CrmContext = createContext<CrmContextValue | null>(null);

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

interface CrmProviderProps {
  mode: CrmMode;
  /** The signed-in user's id (a fixed demo id for guests). */
  userId: string;
  workspaceId: string;
  /** The user's role in this workspace. The database enforces it too. */
  role: WorkspaceRole;
  /** Display name used as the default owner of new leads. */
  ownerName: string;
  children: ReactNode;
}

export function CrmProvider({ mode, userId, workspaceId, role, ownerName, children }: CrmProviderProps) {
  const repository = useMemo<CrmRepository | null>(() => {
    if (mode === "guest") return createDemoRepository();
    const client = getBrowserClient();
    return client ? createSupabaseRepository(client, workspaceId) : null;
  }, [mode, workspaceId]);

  const isGuest = mode === "guest";
  const [leads, setLeads] = useState<Lead[]>(isGuest ? demoLeads : []);
  const [activities, setActivities] = useState<Activity[]>(isGuest ? demoActivities : []);
  const [rules, setRules] = useState<AutomationRule[]>(isGuest ? demoAutomationRules : []);
  const [tasks, setTasks] = useState<Task[]>(isGuest ? demoTasks : []);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [runs, setRuns] = useState<AutomationRun[]>([]);
  const [members, setMembers] = useState<Member[]>(isGuest ? demoMembers : []);
  const [emails, setEmails] = useState<SentEmail[]>([]);
  const [status, setStatus] = useState<Status>(isGuest ? "ready" : repository ? "loading" : "error");
  const [error, setError] = useState<string | null>(
    !isGuest && !repository ? "Supabase is not configured for this deployment." : null,
  );
  const [loadedAt, setLoadedAt] = useState<number>(() => (isGuest ? DEMO_NOW.getTime() : 0));
  const [reloadKey, setReloadKey] = useState(0);

  const now = useMemo(() => (isGuest ? DEMO_NOW : new Date(loadedAt || 0)), [isGuest, loadedAt]);

  // Real accounts load from Postgres on mount and whenever reload() is called.
  useEffect(() => {
    if (isGuest || !repository) return;
    let cancelled = false;

    repository
      .loadAll()
      .then((data) => {
        if (cancelled) return;
        setLeads(data.leads);
        setActivities(data.activities);
        setRules(data.rules);
        setTasks(data.tasks);
        setNotifications(data.notifications);
        setRuns(data.runs);
        setMembers(data.members);
        setEmails(data.emails);
        setLoadedAt(Date.now());
        setError(null);
        setStatus("ready");
      })
      .catch((cause: unknown) => {
        if (cancelled) return;
        setError(errorMessage(cause, "Your data could not be loaded."));
        setStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, [isGuest, repository, reloadKey]);

  const applyData = useCallback((data: Awaited<ReturnType<CrmRepository["loadAll"]>>) => {
    setLeads(data.leads);
    setActivities(data.activities);
    setRules(data.rules);
    setTasks(data.tasks);
    setNotifications(data.notifications);
    setRuns(data.runs);
    setMembers(data.members);
    setEmails(data.emails);
    setLoadedAt(Date.now());
  }, []);

  // Realtime: when a teammate (or a scheduled automation) changes something, refetch quietly.
  // Postgres Changes respects Row Level Security, so this only ever delivers rows the user may see.
  useEffect(() => {
    if (isGuest || !repository || status !== "ready") return;
    const client = getBrowserClient();
    if (!client) return;

    let timer: number | undefined;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        repository
          .loadAll()
          .then(applyData)
          .catch(() => undefined);
      }, 400);
    };

    const channel = client.channel(`workspace:${workspaceId}`);
    for (const table of ["leads", "activities", "tasks", "notifications", "automation_rules", "workspace_members", "emails"]) {
      channel.on("postgres_changes", { event: "*", schema: "public", table, filter: `workspace_id=eq.${workspaceId}` }, refresh);
    }
    channel.subscribe();

    return () => {
      window.clearTimeout(timer);
      void client.removeChannel(channel);
    };
  }, [isGuest, repository, status, workspaceId, applyData]);

  // Automations also run on a schedule inside the database, so quietly pick up new notifications and tasks.
  useEffect(() => {
    if (isGuest || !repository || status !== "ready") return;
    const timer = window.setInterval(() => {
      repository
        .loadAll()
        .then(applyData)
        .catch(() => {
          // A failed background refresh is not worth interrupting the user for.
        });
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [isGuest, repository, status, applyData]);

  const reload = useCallback(() => {
    setStatus("loading");
    setError(null);
    setReloadKey((key) => key + 1);
  }, []);

  const requireRepository = useCallback((): CrmRepository => {
    if (!repository) throw new Error("Supabase is not configured for this deployment.");
    return repository;
  }, [repository]);

  const stamp = useCallback(() => (isGuest ? DEMO_NOW : new Date()).toISOString(), [isGuest]);

  /** The display name stored with a lead: the assigned teammate, otherwise the creator. */
  const ownerFor = useCallback(
    (input: LeadInput): string => {
      const assignee = input.assignedTo ? members.find((member) => member.userId === input.assignedTo) : undefined;
      return assignee?.name ?? (input.owner || ownerName);
    },
    [members, ownerName],
  );

  const createLeads = useCallback(
    async (inputs: LeadInput[]): Promise<Lead[]> => {
      const repo = requireRepository();
      const created = await repo.createLeads(
        inputs.map((input) => ({
          ...input,
          owner: ownerFor(input),
          aiScore: estimateLeadScore(input),
          createdAt: stamp(),
          lastActivityAt: stamp(),
        })),
      );
      setLeads((current) => [...created, ...current]);

      try {
        const logged = await repo.createActivities(
          created.map((lead) => ({
            leadId: lead.id,
            type: "note" as const,
            title: "Lead added",
            description: `${lead.company} was added to the pipeline.`,
            createdAt: stamp(),
          })),
        );
        setActivities((current) => [...logged, ...current]);
      } catch (cause) {
        // The lead itself is saved. A missing history entry should not fail the whole action.
        console.warn("Could not record the activity for a new lead:", cause);
      }
      return created;
    },
    [ownerFor, requireRepository, stamp],
  );

  const createLead = useCallback(
    async (input: LeadInput): Promise<Lead> => {
      const [lead] = await createLeads([input]);
      return lead;
    },
    [createLeads],
  );

  const logActivity = useCallback(
    async (leadId: string, title: string, description: string, type: Activity["type"]) => {
      const repo = requireRepository();
      const [created] = await repo.createActivities([{ leadId, type, title, description, createdAt: stamp() }]);
      setActivities((current) => [created, ...current]);
    },
    [requireRepository, stamp],
  );

  const updateLead = useCallback(
    async (id: string, input: LeadInput) => {
      const repo = requireRepository();
      const previous = leads.find((lead) => lead.id === id);
      const updated = await repo.updateLead(id, { ...input, owner: ownerFor(input), aiScore: estimateLeadScore(input) });
      setLeads((current) => current.map((lead) => (lead.id === id ? updated : lead)));

      if (previous && previous.stage !== input.stage) {
        try {
          await logActivity(id, `Moved to ${input.stage}`, `Stage changed from ${previous.stage} to ${input.stage}.`, "stage_change");
        } catch (cause) {
          console.warn("Could not record the stage change:", cause);
        }
      }
    },
    [leads, logActivity, ownerFor, requireRepository],
  );

  const moveLead = useCallback(
    async (id: string, stage: LeadStage) => {
      const repo = requireRepository();
      const previous = leads.find((lead) => lead.id === id);
      if (!previous || previous.stage === stage) return;

      const activityAt = stamp();
      const score = estimateLeadScore({ ...previous, stage });

      // Optimistic update keeps drag and drop instant. It is rolled back if the database refuses the change.
      setLeads((current) =>
        current.map((lead) => (lead.id === id ? { ...lead, stage, aiScore: score, lastActivityAt: activityAt } : lead)),
      );

      try {
        const saved = await repo.updateLead(id, { stage, aiScore: score, lastActivityAt: activityAt });
        setLeads((current) => current.map((lead) => (lead.id === id ? saved : lead)));
        await logActivity(id, `Moved to ${stage}`, `Stage changed from ${previous.stage} to ${stage}.`, "stage_change");
        toast.success(`${previous.company} moved to ${stage}`);
      } catch (cause) {
        setLeads((current) => current.map((lead) => (lead.id === id ? previous : lead)));
        toast.error(`Could not move ${previous.company}. ${errorMessage(cause, "Try again.")}`);
      }
    },
    [leads, logActivity, requireRepository, stamp],
  );

  const deleteLead = useCallback(
    async (id: string) => {
      const repo = requireRepository();
      await repo.deleteLead(id);
      setLeads((current) => current.filter((lead) => lead.id !== id));
      setActivities((current) => current.filter((activity) => activity.leadId !== id));
    },
    [requireRepository],
  );

  const addNote = useCallback(
    async (leadId: string, text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;
      await logActivity(leadId, "Note added", trimmed.slice(0, 1000), "note");
      const repo = requireRepository();
      const saved = await repo.updateLead(leadId, { lastActivityAt: stamp() });
      setLeads((current) => current.map((lead) => (lead.id === leadId ? saved : lead)));
    },
    [logActivity, requireRepository, stamp],
  );

  const createRule = useCallback(
    async (input: NewRule) => {
      const repo = requireRepository();
      const created = await repo.createRules([input]);
      setRules((current) => [...created, ...current]);
    },
    [requireRepository],
  );

  const toggleRule = useCallback(
    async (id: string, isActive: boolean) => {
      const repo = requireRepository();
      const previous = rules.find((rule) => rule.id === id);
      setRules((current) => current.map((rule) => (rule.id === id ? { ...rule, isActive } : rule)));
      try {
        const saved = await repo.updateRule(id, { isActive });
        setRules((current) => current.map((rule) => (rule.id === id ? saved : rule)));
      } catch (cause) {
        if (previous) setRules((current) => current.map((rule) => (rule.id === id ? previous : rule)));
        throw cause;
      }
    },
    [requireRepository, rules],
  );

  const deleteRule = useCallback(
    async (id: string) => {
      const repo = requireRepository();
      await repo.deleteRule(id);
      setRules((current) => current.filter((rule) => rule.id !== id));
    },
    [requireRepository],
  );

  const createTask = useCallback(
    async (input: NewTask) => {
      const repo = requireRepository();
      const created = await repo.createTasks([input]);
      setTasks((current) => [...created, ...current]);
    },
    [requireRepository],
  );

  const toggleTask = useCallback(
    async (id: string, isDone: boolean) => {
      const repo = requireRepository();
      const previous = tasks.find((task) => task.id === id);
      setTasks((current) => current.map((task) => (task.id === id ? { ...task, isDone, doneAt: isDone ? stamp() : null } : task)));
      try {
        const saved = await repo.updateTask(id, { isDone });
        setTasks((current) => current.map((task) => (task.id === id ? saved : task)));
      } catch (cause) {
        if (previous) setTasks((current) => current.map((task) => (task.id === id ? previous : task)));
        throw cause;
      }
    },
    [requireRepository, stamp, tasks],
  );

  const deleteTask = useCallback(
    async (id: string) => {
      const repo = requireRepository();
      await repo.deleteTask(id);
      setTasks((current) => current.filter((task) => task.id !== id));
    },
    [requireRepository],
  );

  const markNotificationRead = useCallback(
    async (id: string) => {
      const repo = requireRepository();
      setNotifications((current) => current.map((item) => (item.id === id ? { ...item, isRead: true } : item)));
      try {
        await repo.markNotificationsRead([id]);
      } catch (cause) {
        setNotifications((current) => current.map((item) => (item.id === id ? { ...item, isRead: false } : item)));
        throw cause;
      }
    },
    [requireRepository],
  );

  const markAllNotificationsRead = useCallback(async () => {
    const repo = requireRepository();
    const unread = notifications.filter((item) => !item.isRead).map((item) => item.id);
    if (unread.length === 0) return;
    setNotifications((current) => current.map((item) => ({ ...item, isRead: true })));
    try {
      await repo.markNotificationsRead("all");
    } catch (cause) {
      setNotifications((current) => current.map((item) => (unread.includes(item.id) ? { ...item, isRead: false } : item)));
      throw cause;
    }
  }, [notifications, requireRepository]);

  const runAutomationsNow = useCallback(async (): Promise<number> => {
    const repo = requireRepository();
    const fired = await repo.runAutomations();
    // The engine changes leads, activities, tasks, notifications, and counters, so reload everything.
    applyData(await repo.loadAll());
    return fired;
  }, [applyData, requireRepository]);

  const loadAdminData = useCallback(() => requireRepository().loadAdminData(), [requireRepository]);
  const createInvite = useCallback((email: string, inviteRole: AssignableRole) => requireRepository().createInvite(email, inviteRole), [requireRepository]);
  const revokeInvite = useCallback((id: string) => requireRepository().revokeInvite(id), [requireRepository]);
  const createForm = useCallback((input: NewCaptureForm) => requireRepository().createForm(input), [requireRepository]);
  const updateForm = useCallback((id: string, patch: CaptureFormPatch) => requireRepository().updateForm(id, patch), [requireRepository]);
  const deleteForm = useCallback((id: string) => requireRepository().deleteForm(id), [requireRepository]);

  const sendEmail = useCallback(
    async (leadId: string, subject: string, body: string): Promise<SentEmail> => {
      if (isGuest) throw new Error("Create a free account to send real email. The guest demo cannot send.");
      const repo = requireRepository();
      const response = await fetch("/api/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ leadId, subject, body }),
      });
      const data = (await response.json().catch(() => null)) as { email?: SentEmail; error?: string } | null;
      if (!response.ok || !data?.email) throw new Error(data?.error ?? "The email could not be sent. Try again.");
      // The server also logs the email on the lead's timeline, so reload everything.
      applyData(await repo.loadAll());
      return data.email;
    },
    [applyData, isGuest, requireRepository],
  );

  const renameWorkspace = useCallback((name: string) => requireRepository().renameWorkspace(name), [requireRepository]);

  const setMemberRole = useCallback(
    async (memberId: string, newRole: WorkspaceRole) => {
      await requireRepository().setMemberRole(memberId, newRole);
      setMembers((current) => current.map((member) => (member.userId === memberId ? { ...member, role: newRole } : member)));
    },
    [requireRepository],
  );

  const removeMember = useCallback(
    async (memberId: string) => {
      await requireRepository().removeMember(memberId);
      setMembers((current) => current.filter((member) => member.userId !== memberId));
      setLeads((current) => current.map((lead) => (lead.assignedTo === memberId ? { ...lead, assignedTo: null, owner: "" } : lead)));
    },
    [requireRepository],
  );

  const seedSampleData = useCallback(async () => {
    const repo = requireRepository();
    // Shift the sample timeline so "3 days ago" stays "3 days ago" for real accounts.
    const offset = isGuest ? 0 : Date.now() - DEMO_NOW.getTime();
    const shift = (iso: string) => new Date(new Date(iso).getTime() + offset).toISOString();

    const createdLeads = await repo.createLeads(
      demoLeads.map((lead) => ({
        ...leadToInput(lead),
        aiScore: lead.aiScore,
        createdAt: shift(lead.createdAt),
        lastActivityAt: shift(lead.lastActivityAt),
      })),
    );
    setLeads((current) => [...createdLeads, ...current]);

    const idByDemoId = new Map(demoLeads.map((lead, index) => [lead.id, createdLeads[index]?.id]));
    const createdActivities = await repo.createActivities(
      demoActivities.flatMap((activity) => {
        const leadId = idByDemoId.get(activity.leadId);
        return leadId
          ? [{ leadId, type: activity.type, title: activity.title, description: activity.description, createdAt: shift(activity.createdAt) }]
          : [];
      }),
    );
    setActivities((current) => [...createdActivities, ...current]);

    const createdTasks = await repo.createTasks(
      demoTasks.flatMap((task) => {
        const leadId = task.leadId ? idByDemoId.get(task.leadId) : null;
        if (task.leadId && !leadId) return [];
        return [{ leadId: leadId ?? null, title: task.title, notes: task.notes, dueAt: task.dueAt ? shift(task.dueAt) : null, priority: task.priority }];
      }),
    );
    setTasks((current) => [...createdTasks, ...current]);

    if (rules.length === 0) {
      const createdRules = await repo.createRules(
        demoAutomationRules.map((rule) => ({
          name: rule.name,
          description: rule.description,
          triggerType: rule.triggerType,
          triggerValue: rule.triggerValue,
          actionType: rule.actionType,
          isActive: rule.isActive,
        })),
      );
      setRules((current) => [...createdRules, ...current]);
    }
  }, [isGuest, requireRepository, rules.length]);

  const { canWrite, isAdmin } = permissionsFor(role);

  const patchLead = useCallback(
    async (id: string, patch: { priority?: LeadPriority; dealValue?: number; assignedTo?: string | null }) => {
      const repo = requireRepository();
      const current = leads.find((lead) => lead.id === id);
      if (!current) throw new Error("That lead no longer exists.");
      const next = { ...current, ...patch };
      const assignee = patch.assignedTo ? members.find((member) => member.userId === patch.assignedTo) : undefined;
      const saved = await repo.updateLead(id, {
        ...patch,
        aiScore: estimateLeadScore(next),
        ...(patch.assignedTo !== undefined ? { owner: assignee?.name ?? ownerName } : {}),
      });
      setLeads((all) => all.map((lead) => (lead.id === id ? saved : lead)));
    },
    [leads, members, ownerName, requireRepository],
  );

  const bulkUpdate = useCallback(
    async (ids: string[], change: BulkChange): Promise<BulkResult> => {
      const repo = requireRepository();
      const assignee = change.assignedTo ? members.find((member) => member.userId === change.assignedTo) : undefined;
      let done = 0;
      let failed = 0;
      let firstError: string | null = null;
      const logged: { leadId: string; from: LeadStage; to: LeadStage }[] = [];

      // One at a time: each lead is checked against the database rules on its own, so a few refusals never block the rest.
      for (const id of ids) {
        const current = leads.find((lead) => lead.id === id);
        if (!current) continue;
        const next = { ...current, ...(change.stage ? { stage: change.stage } : {}), ...(change.priority ? { priority: change.priority } : {}) };
        try {
          const saved = await repo.updateLead(id, {
            ...(change.stage ? { stage: change.stage, lastActivityAt: stamp() } : {}),
            ...(change.priority ? { priority: change.priority } : {}),
            ...(change.assignedTo !== undefined ? { assignedTo: change.assignedTo, owner: assignee?.name ?? ownerName } : {}),
            aiScore: estimateLeadScore(next),
          });
          setLeads((all) => all.map((lead) => (lead.id === id ? saved : lead)));
          if (change.stage && change.stage !== current.stage) logged.push({ leadId: id, from: current.stage, to: change.stage });
          done += 1;
        } catch (cause) {
          failed += 1;
          firstError ??= errorMessage(cause, "A lead could not be updated.");
        }
      }

      if (logged.length > 0) {
        try {
          const created = await repo.createActivities(logged.map((item) => ({ leadId: item.leadId, type: "stage_change" as const, title: `Moved to ${item.to}`, description: `Stage changed from ${item.from} to ${item.to}.`, createdAt: stamp() })));
          setActivities((all) => [...created, ...all]);
        } catch (cause) {
          console.warn("Could not record the stage changes:", cause);
        }
      }
      return { done, failed, firstError };
    },
    [leads, members, ownerName, requireRepository, stamp],
  );

  const bulkDelete = useCallback(
    async (ids: string[]): Promise<BulkResult & { removed: Lead[] }> => {
      const repo = requireRepository();
      const removed: Lead[] = [];
      let failed = 0;
      let firstError: string | null = null;
      for (const id of ids) {
        const current = leads.find((lead) => lead.id === id);
        if (!current) continue;
        try {
          await repo.deleteLead(id);
          removed.push(current);
        } catch (cause) {
          failed += 1;
          firstError ??= errorMessage(cause, "A lead could not be deleted.");
        }
      }
      if (removed.length > 0) {
        const gone = new Set(removed.map((lead) => lead.id));
        setLeads((all) => all.filter((lead) => !gone.has(lead.id)));
        setActivities((all) => all.filter((activity) => !gone.has(activity.leadId)));
        setTasks((all) => all.filter((task) => task.leadId === null || !gone.has(task.leadId)));
      }
      return { done: removed.length, failed, firstError, removed };
    },
    [leads, requireRepository],
  );

  const restoreLeads = useCallback(
    async (toRestore: Lead[]): Promise<number> => {
      if (toRestore.length === 0) return 0;
      const repo = requireRepository();
      const created = await repo.createLeads(
        toRestore.map((lead) => ({ ...leadToInput(lead), aiScore: lead.aiScore, createdAt: lead.createdAt, lastActivityAt: lead.lastActivityAt })),
      );
      setLeads((all) => [...created, ...all]);
      return created.length;
    },
    [requireRepository],
  );

  const modelResult = useMemo(() => trainWinModel(leads, { emails, activities }), [leads, emails, activities]);
  const winModel = modelResult.model;
  const winChance = useCallback((lead: Lead) => winChancePercent(winModel, lead), [winModel]);

  const saveMeeting = useCallback(
    async (leadId: string, outcome: MeetingSave) => {
      const repo = requireRepository();
      const lead = leads.find((item) => item.id === leadId);
      if (!lead) throw new Error("That lead no longer exists.");

      const body = [outcome.summary, ...(outcome.decisions.length ? ["", "Decisions:", ...outcome.decisions.map((item) => `- ${item}`)] : [])].join("\n").slice(0, 1500);
      const [meeting] = await repo.createActivities([{ leadId, type: "meeting", title: "Meeting notes", description: body, createdAt: stamp() }]);
      setActivities((current) => [meeting, ...current]);

      if (outcome.tasks.length > 0) {
        const created = await repo.createTasks(outcome.tasks.map((task) => ({ leadId, title: task.title, dueAt: task.dueAt, priority: lead.priority })));
        setTasks((current) => [...created, ...current]);
      }

      const signals = [...new Set([...lead.intentSignals, ...outcome.newSignals])].slice(0, 20);
      const saved = await repo.updateLead(leadId, { intentSignals: signals, lastActivityAt: stamp() });
      setLeads((current) => current.map((item) => (item.id === leadId ? saved : item)));

      if (outcome.stage && outcome.stage !== lead.stage) await moveLead(leadId, outcome.stage);
    },
    [leads, moveLead, requireRepository, stamp],
  );

  const value = useMemo<CrmContextValue>(
    () => ({
      mode,
      userId,
      workspaceId,
      role,
      canWrite,
      isAdmin,
      members,
      emails,
      winModel,
      winModelReason: modelResult.reason,
      winChance,
      saveMeeting,
      patchLead,
      bulkUpdate,
      bulkDelete,
      restoreLeads,
      now,
      status,
      error,
      leads,
      activities,
      rules,
      tasks,
      notifications,
      runs,
      reload,
      createLead,
      createLeads,
      updateLead,
      moveLead,
      deleteLead,
      addNote,
      createRule,
      toggleRule,
      deleteRule,
      createTask,
      toggleTask,
      deleteTask,
      markNotificationRead,
      markAllNotificationsRead,
      loadAdminData,
      createForm,
      updateForm,
      deleteForm,
      sendEmail,
      createInvite,
      revokeInvite,
      setMemberRole,
      removeMember,
      renameWorkspace,
      runAutomationsNow,
      seedSampleData,
    }),
    [mode, userId, workspaceId, role, canWrite, isAdmin, members, emails, winModel, modelResult.reason, winChance, saveMeeting, patchLead, bulkUpdate, bulkDelete, restoreLeads, loadAdminData, createForm, updateForm, deleteForm, sendEmail, createInvite, revokeInvite, setMemberRole, removeMember, renameWorkspace, now, status, error, leads, activities, rules, tasks, notifications, runs, reload, createLead, createLeads, updateLead, moveLead, deleteLead, addNote, createRule, toggleRule, deleteRule, createTask, toggleTask, deleteTask, markNotificationRead, markAllNotificationsRead, runAutomationsNow, seedSampleData],
  );

  return <CrmContext.Provider value={value}>{children}</CrmContext.Provider>;
}

export function useCrm(): CrmContextValue {
  const context = useContext(CrmContext);
  if (!context) throw new Error("useCrm must be used inside <CrmProvider>.");
  return context;
}
