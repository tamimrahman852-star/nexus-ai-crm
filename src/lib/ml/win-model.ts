import { LEAD_SOURCES, isOpenStage, type Activity, type Lead, type LeadPriority, type SentEmail } from "@/types/crm";

/**
 * A small, transparent win-probability model trained on a workspace's own closed deals.
 * It is a regularised logistic regression written in plain TypeScript: no external service,
 * deterministic, and explainable. Stage and AI score are deliberately NOT inputs, because they
 * would leak the outcome or be circular.
 */

export const MIN_CLOSED_DEALS = 10;
export const MIN_PER_CLASS = 3;
/** Below this tested accuracy the model has not found a real pattern, so it is not shown at all. */
export const MIN_ACCURACY = 0.6;

export interface WinFactor {
  label: string;
  effect: "raises" | "lowers";
  /** Relative size of the effect, from 0 to 1 (1 is the strongest factor). */
  strength: number;
}

export interface WinModel {
  trainedOn: number;
  won: number;
  lost: number;
  /** Leave-one-out (or 5-fold for large sets) accuracy on the closed deals, from 0 to 1. */
  accuracy: number;
  factors: WinFactor[];
  /** Probability from 0 to 1 that the lead is won. */
  predict: (lead: Lead) => number;
}

export type WinModelResult = { model: WinModel; reason: null } | { model: null; reason: string };

export interface ModelContext {
  emails: SentEmail[];
  activities: Activity[];
}

const PRIORITY_VALUE: Record<LeadPriority, number> = { Low: 0, Medium: 1, High: 2 };
const SOURCE_FEATURES = LEAD_SOURCES.slice(1);
const FEATURE_LABELS = [
  "Larger deal size",
  "Larger company",
  "More buying signals",
  "Higher priority",
  "More email opens",
  "More email clicks",
  "More logged activity",
  "Assigned to a teammate",
  ...SOURCE_FEATURES.map((source) => `Source: ${source}`),
];

function featuresFor(lead: Lead, byLead: Map<string, { opens: number; clicks: number; activity: number }>): number[] {
  const stats = byLead.get(lead.id) ?? { opens: 0, clicks: 0, activity: 0 };
  return [
    Math.log1p(lead.dealValue),
    Math.log1p(lead.employees),
    lead.intentSignals.length,
    PRIORITY_VALUE[lead.priority],
    Math.log1p(stats.opens),
    Math.log1p(stats.clicks),
    Math.log1p(stats.activity),
    lead.assignedTo ? 1 : 0,
    ...SOURCE_FEATURES.map((source) => (lead.source === source ? 1 : 0)),
  ];
}

function sigmoid(value: number): number {
  return 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, value))));
}

interface Fit {
  weights: number[];
  bias: number;
  mean: number[];
  std: number[];
}

function fit(rows: number[][], labels: number[]): Fit {
  const n = rows.length;
  const d = rows[0].length;
  const mean = Array.from({ length: d }, (_, j) => rows.reduce((sum, row) => sum + row[j], 0) / n);
  const std = Array.from({ length: d }, (_, j) => {
    const variance = rows.reduce((sum, row) => sum + (row[j] - mean[j]) ** 2, 0) / n;
    return Math.sqrt(variance) || 1;
  });
  const x = rows.map((row) => row.map((value, j) => (value - mean[j]) / std[j]));

  const weights = new Array<number>(d).fill(0);
  let bias = 0;
  const learningRate = 0.4;
  const lambda = 1; // L2 strength: keeps a tiny dataset from producing extreme weights

  for (let iteration = 0; iteration < 300; iteration += 1) {
    const grad = new Array<number>(d).fill(0);
    let gradBias = 0;
    for (let i = 0; i < n; i += 1) {
      const error = sigmoid(bias + x[i].reduce((sum, value, j) => sum + value * weights[j], 0)) - labels[i];
      for (let j = 0; j < d; j += 1) grad[j] += error * x[i][j];
      gradBias += error;
    }
    for (let j = 0; j < d; j += 1) weights[j] -= learningRate * (grad[j] / n + (lambda / n) * weights[j]);
    bias -= learningRate * (gradBias / n);
  }
  return { weights, bias, mean, std };
}

/** A lead far outside anything the model has seen should not produce an extreme answer, so standardised features are capped. */
const MAX_Z = 2.5;

function probability(model: Fit, row: number[]): number {
  return sigmoid(
    model.bias + row.reduce((sum, value, j) => sum + Math.max(-MAX_Z, Math.min(MAX_Z, (value - model.mean[j]) / model.std[j])) * model.weights[j], 0),
  );
}

function crossValidatedAccuracy(rows: number[][], labels: number[]): number {
  const n = rows.length;
  const folds = n <= 60 ? n : 5;
  let correct = 0;
  for (let fold = 0; fold < folds; fold += 1) {
    const trainRows: number[][] = [];
    const trainLabels: number[] = [];
    const testIndexes: number[] = [];
    for (let i = 0; i < n; i += 1) {
      if (i % folds === fold) testIndexes.push(i);
      else {
        trainRows.push(rows[i]);
        trainLabels.push(labels[i]);
      }
    }
    // A fold that removes a whole class cannot be trained, so count it as a coin flip.
    if (trainLabels.every((label) => label === trainLabels[0])) {
      correct += testIndexes.length / 2;
      continue;
    }
    const model = fit(trainRows, trainLabels);
    for (const i of testIndexes) if ((probability(model, rows[i]) >= 0.5 ? 1 : 0) === labels[i]) correct += 1;
  }
  return correct / n;
}

export function trainWinModel(leads: Lead[], context: ModelContext): WinModelResult {
  const byLead = new Map<string, { opens: number; clicks: number; activity: number }>();
  const entry = (id: string) => {
    let stats = byLead.get(id);
    if (!stats) {
      stats = { opens: 0, clicks: 0, activity: 0 };
      byLead.set(id, stats);
    }
    return stats;
  };
  for (const email of context.emails) {
    if (!email.leadId) continue;
    const stats = entry(email.leadId);
    stats.opens += email.openedCount;
    stats.clicks += email.clickCount;
  }
  // Automation and AI notes are not contact, and stage changes would leak the outcome.
  for (const activity of context.activities) {
    if (activity.type === "automation" || activity.type === "ai_insight" || activity.type === "stage_change") continue;
    entry(activity.leadId).activity += 1;
  }

  const closed = leads.filter((lead) => lead.stage === "Won" || lead.stage === "Lost");
  const won = closed.filter((lead) => lead.stage === "Won").length;
  const lost = closed.length - won;

  if (closed.length < MIN_CLOSED_DEALS) {
    return { model: null, reason: `Needs at least ${MIN_CLOSED_DEALS} closed deals to learn from. This workspace has ${closed.length}.` };
  }
  if (won < MIN_PER_CLASS || lost < MIN_PER_CLASS) {
    return { model: null, reason: `Needs at least ${MIN_PER_CLASS} won and ${MIN_PER_CLASS} lost deals. This workspace has ${won} won and ${lost} lost.` };
  }

  const rows = closed.map((lead) => featuresFor(lead, byLead));
  const labels = closed.map((lead) => (lead.stage === "Won" ? 1 : 0));
  const trained = fit(rows, labels);
  const accuracy = crossValidatedAccuracy(rows, labels);

  if (accuracy < MIN_ACCURACY) {
    return {
      model: null,
      reason: `Your ${closed.length} closed deals do not show a clear pattern yet (it predicted only ${Math.round(accuracy * 100)}% correctly when tested). It will try again as more deals close.`,
    };
  }

  // Trust the model only as far as it tested: at a coin flip the answer is just the base win rate,
  // and at perfect accuracy it is the model's own estimate.
  const baseRate = won / closed.length;
  const confidence = Math.min(1, Math.max(0, (accuracy - 0.5) * 2));

  const largest = Math.max(...trained.weights.map(Math.abs)) || 1;
  const factors: WinFactor[] = trained.weights
    .map((weight, index) => ({ label: FEATURE_LABELS[index], weight }))
    .filter((item) => Math.abs(item.weight) >= 0.05)
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight))
    .slice(0, 4)
    .map((item) => ({ label: item.label, effect: item.weight > 0 ? "raises" : "lowers", strength: Math.abs(item.weight) / largest }));

  return {
    reason: null,
    model: {
      trainedOn: closed.length,
      won,
      lost,
      accuracy,
      factors,
      predict: (lead) => baseRate + (probability(trained, featuresFor(lead, byLead)) - baseRate) * confidence,
    },
  };
}

/** The win chance for an open lead as a whole percent, or null when the model is unavailable or the deal is closed. */
export function winChancePercent(model: WinModel | null, lead: Lead): number | null {
  if (!model || !isOpenStage(lead.stage)) return null;
  // Never claim certainty from a small sample.
  return Math.min(99, Math.max(1, Math.round(model.predict(lead) * 100)));
}
