"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { createDemoRepository } from "@/lib/data/demo-repository";
import type { CrmRepository } from "@/lib/data/repository";
import { createSupabaseRepository } from "@/lib/data/supabase-repository";
import { DEMO_NOW, demoActivities, demoAutomationRules, demoLeads } from "@/lib/demo-data";
import { leadToInput } from "@/lib/lead-form";
import { estimateLeadScore } from "@/lib/scoring";
import { getBrowserClient } from "@/lib/supabase/client";
import type { Activity, AutomationRule, Lead, LeadInput, LeadStage, NewRule } from "@/types/crm";

export type CrmMode = "guest" | "user";
type Status = "loading" | "ready" | "error";

interface CrmContextValue {
  mode: CrmMode;
  now: Date;
  status: Status;
  error: string | null;
  leads: Lead[];
  activities: Activity[];
  rules: AutomationRule[];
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
  seedSampleData: () => Promise<void>;
}

const CrmContext = createContext<CrmContextValue | null>(null);

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

interface CrmProviderProps {
  mode: CrmMode;
  /** Display name used as the default owner of new leads. */
  ownerName: string;
  children: ReactNode;
}

export function CrmProvider({ mode, ownerName, children }: CrmProviderProps) {
  const repository = useMemo<CrmRepository | null>(() => {
    if (mode === "guest") return createDemoRepository();
    const client = getBrowserClient();
    return client ? createSupabaseRepository(client) : null;
  }, [mode]);

  const isGuest = mode === "guest";
  const [leads, setLeads] = useState<Lead[]>(isGuest ? demoLeads : []);
  const [activities, setActivities] = useState<Activity[]>(isGuest ? demoActivities : []);
  const [rules, setRules] = useState<AutomationRule[]>(isGuest ? demoAutomationRules : []);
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

  const createLeads = useCallback(
    async (inputs: LeadInput[]): Promise<Lead[]> => {
      const repo = requireRepository();
      const created = await repo.createLeads(
        inputs.map((input) => ({
          ...input,
          owner: input.owner || ownerName,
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
    [ownerName, requireRepository, stamp],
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
      const updated = await repo.updateLead(id, { ...input, owner: input.owner || ownerName, aiScore: estimateLeadScore(input) });
      setLeads((current) => current.map((lead) => (lead.id === id ? updated : lead)));

      if (previous && previous.stage !== input.stage) {
        try {
          await logActivity(id, `Moved to ${input.stage}`, `Stage changed from ${previous.stage} to ${input.stage}.`, "stage_change");
        } catch (cause) {
          console.warn("Could not record the stage change:", cause);
        }
      }
    },
    [leads, logActivity, ownerName, requireRepository],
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

  const value = useMemo<CrmContextValue>(
    () => ({
      mode,
      now,
      status,
      error,
      leads,
      activities,
      rules,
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
      seedSampleData,
    }),
    [mode, now, status, error, leads, activities, rules, reload, createLead, createLeads, updateLead, moveLead, deleteLead, addNote, createRule, toggleRule, deleteRule, seedSampleData],
  );

  return <CrmContext.Provider value={value}>{children}</CrmContext.Provider>;
}

export function useCrm(): CrmContextValue {
  const context = useContext(CrmContext);
  if (!context) throw new Error("useCrm must be used inside <CrmProvider>.");
  return context;
}
