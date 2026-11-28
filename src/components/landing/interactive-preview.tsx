"use client";

import { useMemo, useState } from "react";
import { Check, Copy, Sparkles } from "lucide-react";

import { demoLeads, formatCurrency } from "@/lib/demo-data";
import { EMAIL_TONES, type EmailTone, type Lead } from "@/types/crm";
import { cn, possessive } from "@/lib/utils";

const PREVIEW_LEAD_IDS = ["lead-001", "lead-002", "lead-004", "lead-006"] as const;

function buildEmail(lead: Lead, tone: EmailTone): string {
  const first = lead.contactName.split(" ")[0];
  const signal = lead.intentSignals[0]?.toLowerCase() ?? "your recent activity";

  switch (tone) {
    case "Concise":
      return `Hi ${first},\n\nOne thing stood out: ${signal}. Worth 15 minutes this week to map NexusAI to ${lead.company}?\n\nAlex`;
    case "Consultative":
      return `Hi ${first},\n\nTeams in ${lead.industry.toLowerCase()} usually tell us the hardest part is knowing which accounts deserve attention first. One thing stood out: ${signal}. I'd like to understand what you're trying to fix at ${lead.company} before suggesting anything.\n\nCould we spend 20 minutes on that?\n\nAlex`;
    default:
      return `Hi ${first},\n\nThank you for your time so far. Given that one thing stood out (${signal}), I'd like to propose a short working session to outline how NexusAI CRM can support ${possessive(lead.company)} goals this quarter.\n\nBest regards,\nAlex Morgan`;
  }
}

function scoreStyle(score: number): { label: string; className: string } {
  if (score >= 80) return { label: "Hot", className: "text-emerald-500" };
  if (score >= 60) return { label: "Warm", className: "text-amber-500" };
  return { label: "Cold", className: "text-slate-400" };
}

const ARC_LENGTH = Math.PI * 54;

export function InteractivePreview() {
  const leads = useMemo(
    () =>
      PREVIEW_LEAD_IDS.map((id) => demoLeads.find((lead) => lead.id === id)).filter(
        (lead): lead is Lead => lead !== undefined,
      ),
    [],
  );

  const [selectedId, setSelectedId] = useState<string>(leads[0].id);
  const [tone, setTone] = useState<EmailTone>("Professional");
  const [copied, setCopied] = useState(false);

  const selected = leads.find((lead) => lead.id === selectedId) ?? leads[0];
  const style = scoreStyle(selected.aiScore);
  const email = buildEmail(selected, tone);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(email);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-card shadow-xl shadow-indigo-950/5 dark:shadow-none">
      <div className="flex items-center gap-1.5 border-b px-4 py-2.5">
        <span className="size-2.5 rounded-full bg-border" />
        <span className="size-2.5 rounded-full bg-border" />
        <span className="size-2.5 rounded-full bg-border" />
        <span className="ml-3 text-xs text-muted-foreground">Try it: pick a lead, pick a tone</span>
      </div>

      <div className="grid md:grid-cols-[13rem_1fr]">
        <ul className="flex gap-1 overflow-x-auto border-b p-2 md:flex-col md:overflow-visible md:border-b-0 md:border-r">
          {leads.map((lead) => {
            const active = lead.id === selected.id;
            return (
              <li key={lead.id} className="shrink-0 md:shrink">
                <button
                  type="button"
                  onClick={() => setSelectedId(lead.id)}
                  aria-pressed={active}
                  className={cn(
                    "flex w-full min-w-40 flex-col rounded-md px-3 py-2 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500",
                    active ? "bg-indigo-500/10 text-foreground" : "text-muted-foreground hover:bg-muted",
                  )}
                >
                  <span className="font-medium text-foreground">{lead.company}</span>
                  <span className="flex items-center justify-between text-xs">
                    <span>{formatCurrency(lead.dealValue, true)}</span>
                    <span className={scoreStyle(lead.aiScore).className}>{lead.aiScore}</span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>

        <div className="space-y-5 p-5">
          <div className="flex items-center gap-5">
            <div className="relative h-20 w-32 shrink-0" role="img" aria-label={`AI lead score ${selected.aiScore} out of 100`}>
              <svg viewBox="0 0 128 72" className="h-full w-full">
                <path
                  d="M 10 64 A 54 54 0 0 1 118 64"
                  fill="none"
                  strokeWidth="10"
                  strokeLinecap="round"
                  className="stroke-muted"
                />
                <path
                  d="M 10 64 A 54 54 0 0 1 118 64"
                  fill="none"
                  strokeWidth="10"
                  strokeLinecap="round"
                  stroke="currentColor"
                  className={cn("transition-all duration-700 ease-out", style.className)}
                  strokeDasharray={ARC_LENGTH}
                  strokeDashoffset={ARC_LENGTH * (1 - selected.aiScore / 100)}
                />
              </svg>
              <div className="absolute inset-x-0 bottom-0 text-center">
                <span className="text-2xl font-semibold tabular-nums leading-none">{selected.aiScore}</span>
              </div>
            </div>
            <div className="min-w-0">
              <p className="truncate text-base font-semibold">{selected.company}</p>
              <p className="truncate text-sm text-muted-foreground">
                {selected.contactName}, {selected.contactRole}
              </p>
              <p className={cn("mt-1 flex items-center gap-1 text-sm font-medium", style.className)}>
                <Sparkles className="size-3.5" />
                {style.label} lead · {selected.stage}
              </p>
            </div>
          </div>

          <ul className="space-y-1.5 text-sm">
            {selected.intentSignals.slice(0, 3).map((signal) => (
              <li key={signal} className="flex gap-2">
                <span className="mt-2 size-1.5 shrink-0 rounded-full bg-indigo-500" />
                <span className="text-muted-foreground">{signal}</span>
              </li>
            ))}
          </ul>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex gap-1 rounded-md bg-muted p-0.5" role="group" aria-label="Email tone">
                {EMAIL_TONES.map((option) => (
                  <button
                    key={option}
                    type="button"
                    onClick={() => setTone(option)}
                    aria-pressed={tone === option}
                    className={cn(
                      "rounded px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500",
                      tone === option ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {option}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-2 focus-visible:outline-indigo-500"
              >
                {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <pre
              className="max-h-44 overflow-y-auto whitespace-pre-wrap rounded-md border bg-muted/40 p-3 font-sans text-[13px] leading-relaxed"
              aria-live="polite"
            >
              {email}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
