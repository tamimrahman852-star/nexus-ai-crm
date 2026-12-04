"use client";

import { Gauge } from "lucide-react";

import { useCrm } from "@/components/crm/crm-provider";
import { isOpenStage, type Lead } from "@/types/crm";

/** The learned win chance for one lead, with what the model learned from and how far to trust it. */
export function WinChancePanel({ lead }: { lead: Lead }) {
  const { winModel, winModelReason, winChance } = useCrm();

  if (!isOpenStage(lead.stage)) return null;

  if (!winModel) {
    return (
      <p className="flex gap-2 rounded-md border border-dashed p-3 text-xs text-muted-foreground">
        <Gauge className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          <span className="font-medium text-foreground">Win chance is not available yet.</span> {winModelReason} It learns from your own won and lost deals.
        </span>
      </p>
    );
  }

  const chance = winChance(lead);
  return (
    <div className="space-y-2 rounded-md border p-3 text-sm">
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex items-center gap-2 font-medium">
          <Gauge className="size-4 text-indigo-500" aria-hidden />
          Win chance
        </span>
        <span className="text-xl font-semibold tabular-nums">{chance}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-muted" role="img" aria-label={`Win chance ${chance} percent`}>
        <div className="h-full rounded-full bg-indigo-500 transition-all duration-500" style={{ width: `${chance}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">
        An estimate learned from your {winModel.trainedOn} closed deals ({winModel.won} won, {winModel.lost} lost). On those deals it was right about {Math.round(winModel.accuracy * 100)}% of the time when tested on deals it had not seen.
      </p>
      {winModel.factors.length > 0 && (
        <ul className="space-y-0.5 text-xs">
          {winModel.factors.slice(0, 3).map((factor) => (
            <li key={factor.label} className="text-muted-foreground">
              <span className={factor.effect === "raises" ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600 dark:text-amber-400"}>{factor.effect === "raises" ? "↑" : "↓"}</span> {factor.label} {factor.effect} the chance
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
