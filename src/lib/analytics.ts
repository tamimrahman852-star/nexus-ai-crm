import { isOpenStage, type Lead, type RevenuePoint } from "@/types/crm";

/**
 * Builds the revenue chart from real leads:
 * - actual: value of deals marked Won, bucketed by the month of their last activity
 * - forecast: for the current and next months, the open pipeline weighted by AI score, spread over three months
 */
export function buildRevenueSeries(leads: Lead[], now: Date, probabilityOf?: (lead: Lead) => number | null): RevenuePoint[] {
  const open = leads.filter((lead) => isOpenStage(lead.stage));
  // A learned win chance is better than the AI score when this workspace has enough closed deals to learn from.
  const weightedPerMonth = open.reduce((sum, lead) => sum + lead.dealValue * (probabilityOf?.(lead) ?? lead.aiScore / 100), 0) / 3;

  const points: RevenuePoint[] = [];
  for (let offset = -5; offset <= 3; offset += 1) {
    const start = new Date(now.getFullYear(), now.getMonth() + offset, 1);
    const end = new Date(now.getFullYear(), now.getMonth() + offset + 1, 1);

    const won = leads
      .filter((lead) => {
        if (lead.stage !== "Won") return false;
        const time = new Date(lead.lastActivityAt).getTime();
        return time >= start.getTime() && time < end.getTime();
      })
      .reduce((sum, lead) => sum + lead.dealValue, 0);

    const month = start.toLocaleString("en-US", { month: "short" });
    if (offset < 0) points.push({ month, actual: won, forecast: won });
    else if (offset === 0) points.push({ month, actual: won, forecast: Math.round(won + weightedPerMonth) });
    else points.push({ month, actual: null, forecast: Math.round(weightedPerMonth) });
  }
  return points;
}
