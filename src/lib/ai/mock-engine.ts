import { daysSince, formatCurrency } from "@/lib/demo-data";
import { possessive } from "@/lib/utils";
import { isOpenStage, type Activity, type AiEmailResult, type AiScoreResult, type EmailTone, type Lead, type LeadStage } from "@/types/crm";

function labelFor(score: number): AiScoreResult["label"] {
  if (score >= 80) return "Hot";
  if (score >= 60) return "Warm";
  return "Cold";
}

const NEXT_STEP: Record<LeadStage, string> = {
  New: "Send a short introduction and ask one qualifying question about their current process.",
  Contacted: "Share a relevant case study and propose a 20-minute discovery call this week.",
  Qualified: "Confirm the decision-maker and timeline, then send a tailored proposal.",
  "Proposal Sent": "Check in on open questions and offer a call with their finance or legal reviewer.",
  Won: "Schedule the onboarding kickoff and ask about expanding to other teams.",
  Lost: "Record why the deal was lost and set a reminder to re-engage in about 90 days.",
};

/** Deterministic, offline analysis so the live demo works without any API key. */
export function mockScore(lead: Lead, activities: Activity[]): AiScoreResult {
  const score = Math.round(Math.min(100, Math.max(0, lead.aiScore)));
  const idle = daysSince(lead.lastActivityAt);

  const first =
    lead.intentSignals[0] ??
    (activities[0] ? `Latest activity: ${activities[0].title.toLowerCase()}.` : "Limited engagement data so far.");

  const second = `${formatCurrency(lead.dealValue)} opportunity at the ${lead.stage} stage with a ${lead.contactRole || "primary contact"} at ${lead.company}.`;

  let third: string;
  if (lead.stage === "Won") {
    third = "Deal closed. Expansion is the main upside to track.";
  } else if (lead.stage === "Lost") {
    third = "Deal lost. Capture the reason so the team can learn from it and revisit later.";
  } else if (idle > 3) {
    third = `No activity for ${idle} days. Engagement may be cooling, so a timely follow-up matters.`;
  } else if (lead.intentSignals.length >= 3) {
    third = `${lead.intentSignals.length} buying signals recorded recently, which points to active evaluation.`;
  } else {
    third = "Recent contact is fresh, so the conversation is still warm.";
  }

  const idleNote = isOpenStage(lead.stage) && idle > 3 ? " Prioritize this today because the lead is going quiet." : "";

  return {
    score,
    label: labelFor(score),
    insights: [first, second, third],
    recommendedNextStep: NEXT_STEP[lead.stage] + idleNote,
  };
}

export function mockEmail(lead: Lead, tone: EmailTone): AiEmailResult {
  const first = lead.contactName.replace(/^Dr\.\s*/, "").split(" ")[0];
  const sender = lead.owner || "Alex Morgan";
  const signal = (lead.intentSignals[0] ?? "your recent conversations with our team").replace(/\.$/, "");
  const signalLower = signal.charAt(0).toLowerCase() + signal.slice(1);

  if (tone === "Concise") {
    return {
      tone,
      subject: `Quick next step for ${lead.company}`,
      body: `Hi ${first},\n\nOne thing stood out from your recent activity: ${signalLower}. Do you have 15 minutes this week to map NexusAI CRM to ${possessive(lead.company)} ${lead.stage === "Proposal Sent" ? "open questions" : "goals"}?\n\nBest,\n${sender}`,
    };
  }

  if (tone === "Consultative") {
    return {
      tone,
      subject: `Idea for ${lead.company}'s ${lead.industry.toLowerCase()} sales process`,
      body: `Hi ${first},\n\nTeams in ${lead.industry.toLowerCase()} often tell us the hard part is deciding which accounts deserve attention first. One thing stood out from your recent activity: ${signalLower}. I'd like to understand what you are trying to improve at ${lead.company} before suggesting anything.\n\nA few questions I'd love to explore together:\n- What does your team's follow-up process look like today?\n- Where do promising deals tend to stall?\n- What would a successful next quarter look like?\n\nWould a 20-minute conversation work this week?\n\nWarm regards,\n${sender}`,
    };
  }

  return {
    tone,
    subject: `Following up on ${lead.company} and NexusAI CRM`,
    body: `Hi ${first},\n\nThank you for your time so far. Given what stood out in your recent activity (${signalLower}), I wanted to propose a short working session to outline how NexusAI CRM can support ${possessive(lead.company)} priorities this quarter.\n\nI can walk through the pipeline, lead scoring, and automation setup, and answer any questions from your team. Please let me know a time that suits you.\n\nBest regards,\n${sender}`,
  };
}
