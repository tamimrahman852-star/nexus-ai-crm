"use client";

import { useState } from "react";
import Link from "next/link";
import { Check, X } from "lucide-react";

import { useI18n } from "@/components/i18n/i18n-provider";
import { useCrm } from "@/components/crm/crm-provider";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

const KEY_PREFIX = "nexus:onboarding-hidden:";

function readHidden(workspaceId: string): boolean {
  try {
    return window.localStorage.getItem(KEY_PREFIX + workspaceId) === "1";
  } catch {
    return false;
  }
}

/**
 * A getting-started checklist for real accounts. Each step is ticked from what actually exists in the
 * workspace, so it can never claim progress that did not happen. It disappears once everything is done.
 */
export function OnboardingCard() {
  const { t } = useI18n();
  const { mode, workspaceId, leads, activities, tasks, rules, members, emails, canWrite } = useCrm();
  const [hidden, setHidden] = useState(() => readHidden(workspaceId));

  if (mode === "guest" || !canWrite || hidden) return null;

  const steps = [
    { id: "lead", label: "Add your first lead", done: leads.length > 0, href: "/dashboard/pipeline?new=1" },
    { id: "move", label: "Move a deal to a new stage", done: activities.some((activity) => activity.type === "stage_change"), href: "/dashboard/pipeline" },
    { id: "task", label: "Create a follow-up task", done: tasks.length > 0, href: "/dashboard/tasks" },
    { id: "rule", label: "Turn on an automation rule", done: rules.some((rule) => rule.isActive), href: "/dashboard/automations" },
    { id: "email", label: "Send an email from a lead", done: emails.length > 0, href: "/dashboard/pipeline" },
    { id: "team", label: "Invite a teammate", done: members.length > 1, href: "/dashboard/team" },
  ];
  const finished = steps.filter((step) => step.done).length;
  if (finished === steps.length) return null;

  function hide() {
    try {
      window.localStorage.setItem(KEY_PREFIX + workspaceId, "1");
    } catch {
      // Hiding only lasts for this visit if storage is blocked.
    }
    setHidden(true);
  }

  return (
    <Card>
      <CardContent className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">{t("onboarding.title")}</h2>
            <p className="text-sm text-muted-foreground">
              {t("onboarding.progress", { done: finished, total: steps.length })}
            </p>
          </div>
          <button type="button" onClick={hide} aria-label="Hide the setup checklist" className="rounded p-1 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={steps.length} aria-valuenow={finished} aria-label="Setup progress">
          <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${(finished / steps.length) * 100}%` }} />
        </div>
        <ul className="grid gap-1.5 sm:grid-cols-2">
          {steps.map((step) => (
            <li key={step.id}>
              <Link href={step.href} className={cn("flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors hover:bg-muted", step.done && "text-muted-foreground")}>
                <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border", step.done ? "border-indigo-600 bg-indigo-600 text-white" : "border-input")} aria-hidden>
                  {step.done && <Check className="size-3.5" />}
                </span>
                <span className={step.done ? "line-through" : ""}>{step.label}</span>
                <span className="sr-only">{step.done ? " (done)" : " (not done yet)"}</span>
              </Link>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
