// ═══════════════════════════════════════════════════════════════
// NexusAI CRM — realistic B2B demo dataset
// All timestamps are anchored to a fixed reference date so server and
// client render identical output (no hydration mismatches).
// ═══════════════════════════════════════════════════════════════

import type {
  Activity,
  Member,
  AiActivityItem,
  AutomationRule,
  DashboardKpis,
  Lead,
  LeadSource,
  LeadSourceStat,
  RevenuePoint,
  Task,
} from "@/types/crm";
import { LEAD_SOURCES, isOpenStage } from "@/types/crm";

/** Fixed "now" for the demo workspace. */
export const DEMO_NOW = new Date("2026-11-27T09:00:00Z");

const DAY_MS = 24 * 60 * 60 * 1000;

/** ISO timestamp for N days (optionally + hours) before DEMO_NOW. */
function ago(days: number, hours = 0): string {
  return new Date(DEMO_NOW.getTime() - days * DAY_MS - hours * 60 * 60 * 1000).toISOString();
}

/** ISO timestamp for N days after DEMO_NOW (negative for the past). */
function ahead(days: number, hours = 0): string {
  return new Date(DEMO_NOW.getTime() + days * DAY_MS + hours * 60 * 60 * 1000).toISOString();
}

/** Whole days between an ISO timestamp and DEMO_NOW. */
export function daysSince(iso: string, now: Date = DEMO_NOW): number {
  return Math.max(0, Math.floor((now.getTime() - new Date(iso).getTime()) / DAY_MS));
}

export function formatCurrency(value: number, compact = false): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
    notation: compact ? "compact" : "standard",
  }).format(value);
}

// ─── Demo team (guest mode) ─────────────────────────────────────
export const GUEST_USER_ID = "member-alex";

export const demoMembers: Member[] = [
  { userId: "member-alex", name: "Alex Morgan", email: "alex@demo.nexusai.dev", role: "owner", joinedAt: ago(90) },
  { userId: "member-jordan", name: "Jordan Lee", email: "jordan@demo.nexusai.dev", role: "admin", joinedAt: ago(80) },
  { userId: "member-taylor", name: "Taylor Brooks", email: "taylor@demo.nexusai.dev", role: "sales", joinedAt: ago(60) },
  { userId: "member-riya", name: "Riya Das", email: "riya@demo.nexusai.dev", role: "viewer", joinedAt: ago(20) },
];

// ─── Leads (20 companies) ───────────────────────────────────────
export const demoLeads: Lead[] = [
  {
    id: "lead-001",
    company: "Northwind Logistics",
    contactName: "Sarah Chen",
    contactRole: "VP of Operations",
    email: "sarah.chen@northwindlogistics.com",
    phone: "+1 (415) 555-0142",
    website: "northwindlogistics.com",
    industry: "Logistics",
    employees: 850,
    dealValue: 48000,
    stage: "Qualified",
    priority: "High",
    source: "Referral",
    aiScore: 91,
    intentSignals: [
      "Visited pricing page 6 times this week",
      "Requested an enterprise security questionnaire",
      "Champion looped in their Head of IT",
    ],
    owner: "Alex Morgan",
    assignedTo: null,
    createdBy: null,
    notes: "Replacing a legacy CRM that cannot handle multi-warehouse routing. Budget approved for Q1.",
    lastActivityAt: ago(1, 3),
    createdAt: ago(34),
  },
  {
    id: "lead-002",
    company: "Helix Biotech",
    contactName: "Marcus Webb",
    contactRole: "Head of Sales Operations",
    email: "marcus.webb@helixbiotech.io",
    phone: "+1 (617) 555-0178",
    website: "helixbiotech.io",
    industry: "Biotechnology",
    employees: 320,
    dealValue: 72000,
    stage: "Proposal Sent",
    priority: "High",
    source: "LinkedIn",
    aiScore: 88,
    intentSignals: [
      "Opened the proposal 4 times in 48 hours",
      "Asked about SSO and audit logging",
      "Forwarded the deck to their CFO",
    ],
    owner: "Jordan Lee",
    assignedTo: null,
    createdBy: null,
    notes: "Compliance-heavy buyer. Needs a SOC 2 summary before legal review.",
    lastActivityAt: ago(2),
    createdAt: ago(47),
  },
  {
    id: "lead-003",
    company: "Lumen Analytics",
    contactName: "Priya Nair",
    contactRole: "Chief Revenue Officer",
    email: "priya.nair@lumenanalytics.ai",
    phone: "+1 (512) 555-0163",
    website: "lumenanalytics.ai",
    industry: "Data & Analytics",
    employees: 140,
    dealValue: 36500,
    stage: "Qualified",
    priority: "High",
    source: "Webinar",
    aiScore: 84,
    intentSignals: [
      "Attended the full pipeline-automation webinar",
      "Booked a second demo for her RevOps team",
      "Compared plans three times",
    ],
    owner: "Taylor Brooks",
    assignedTo: null,
    createdBy: null,
    notes: "Fast-growing team. Wants forecasting accuracy and rep-level coaching insights.",
    lastActivityAt: ago(1),
    createdAt: ago(21),
  },
  {
    id: "lead-004",
    company: "Vertex Cloudworks",
    contactName: "Daniel Ortiz",
    contactRole: "Chief Technology Officer",
    email: "daniel.ortiz@vertexcloudworks.com",
    phone: "+1 (206) 555-0119",
    website: "vertexcloudworks.com",
    industry: "Cloud Infrastructure",
    employees: 210,
    dealValue: 64000,
    stage: "Contacted",
    priority: "Medium",
    source: "Website",
    aiScore: 67,
    intentSignals: [
      "Downloaded the API documentation",
      "Opened two outreach emails",
    ],
    owner: "Alex Morgan",
    assignedTo: null,
    createdBy: null,
    notes: "Technical evaluator. Interested in webhooks and a custom data model.",
    lastActivityAt: ago(3),
    createdAt: ago(12),
  },
  {
    id: "lead-005",
    company: "Orbit Financial",
    contactName: "Elena Rossi",
    contactRole: "Director of Revenue",
    email: "elena.rossi@orbitfinancial.com",
    phone: "+1 (212) 555-0191",
    website: "orbitfinancial.com",
    industry: "Fintech",
    employees: 560,
    dealValue: 95000,
    stage: "Proposal Sent",
    priority: "High",
    source: "Partner",
    aiScore: 93,
    intentSignals: [
      "Procurement requested a redlined MSA",
      "Executive sponsor joined the last call",
      "Asked for a 12-month rollout plan",
    ],
    owner: "Jordan Lee",
    assignedTo: null,
    createdBy: null,
    notes: "Partner-sourced. Decision expected before the end of the fiscal quarter.",
    lastActivityAt: ago(0, 5),
    createdAt: ago(58),
  },
  {
    id: "lead-006",
    company: "Fernhill Health",
    contactName: "Dr. James Okafor",
    contactRole: "Chief Operating Officer",
    email: "james.okafor@fernhillhealth.org",
    phone: "+1 (303) 555-0127",
    website: "fernhillhealth.org",
    industry: "Healthcare",
    employees: 1200,
    dealValue: 120000,
    stage: "Contacted",
    priority: "Medium",
    source: "Cold Outreach",
    aiScore: 58,
    intentSignals: [
      "Replied once asking for case studies",
      "No activity since the intro call",
    ],
    owner: "Taylor Brooks",
    assignedTo: null,
    createdBy: null,
    notes: "Large upside but slow-moving. Needs a healthcare-specific reference customer.",
    lastActivityAt: ago(6),
    createdAt: ago(19),
  },
  {
    id: "lead-007",
    company: "Bluepeak Retail",
    contactName: "Amara Singh",
    contactRole: "VP of Growth",
    email: "amara.singh@bluepeakretail.com",
    phone: "+1 (646) 555-0104",
    website: "bluepeakretail.com",
    industry: "Retail & E-commerce",
    employees: 430,
    dealValue: 22000,
    stage: "New",
    priority: "Low",
    source: "Website",
    aiScore: 41,
    intentSignals: ["Signed up for the newsletter", "Viewed one blog post"],
    owner: "Alex Morgan",
    assignedTo: null,
    createdBy: null,
    notes: "Inbound form fill. Needs qualification on team size and current tooling.",
    lastActivityAt: ago(5),
    createdAt: ago(5),
  },
  {
    id: "lead-008",
    company: "Quanta Robotics",
    contactName: "Liam Fischer",
    contactRole: "Head of Business Development",
    email: "liam.fischer@quantarobotics.com",
    phone: "+1 (408) 555-0185",
    website: "quantarobotics.com",
    industry: "Robotics",
    employees: 95,
    dealValue: 18500,
    stage: "New",
    priority: "Medium",
    source: "LinkedIn",
    aiScore: 55,
    intentSignals: ["Accepted LinkedIn connection", "Viewed the integrations page"],
    owner: "Jordan Lee",
    assignedTo: null,
    createdBy: null,
    notes: "Early-stage team scaling its first outbound motion.",
    lastActivityAt: ago(2, 6),
    createdAt: ago(3),
  },
  {
    id: "lead-009",
    company: "Stratus Energy",
    contactName: "Hannah Kowalski",
    contactRole: "Director of Procurement",
    email: "hannah.kowalski@stratusenergy.com",
    phone: "+1 (713) 555-0156",
    website: "stratusenergy.com",
    industry: "Energy",
    employees: 2300,
    dealValue: 150000,
    stage: "Qualified",
    priority: "High",
    source: "Referral",
    aiScore: 86,
    intentSignals: [
      "Procurement scheduled a vendor review",
      "Two stakeholders joined the technical deep-dive",
      "Requested multi-region data residency details",
    ],
    owner: "Taylor Brooks",
    assignedTo: null,
    createdBy: null,
    notes: "Enterprise deal. Requires security review and a pilot with 40 seats.",
    lastActivityAt: ago(1, 8),
    createdAt: ago(39),
  },
  {
    id: "lead-010",
    company: "Meridian Legal Tech",
    contactName: "Oliver Grant",
    contactRole: "Managing Partner",
    email: "oliver.grant@meridianlegal.tech",
    phone: "+1 (312) 555-0133",
    website: "meridianlegal.tech",
    industry: "Legal Tech",
    employees: 60,
    dealValue: 9800,
    stage: "Contacted",
    priority: "Low",
    source: "Cold Outreach",
    aiScore: 38,
    intentSignals: ["Opened one email, no reply", "No site visits in 10 days"],
    owner: "Alex Morgan",
    assignedTo: null,
    createdBy: null,
    notes: "Small firm, price-sensitive. Candidate for the nurture sequence.",
    lastActivityAt: ago(9),
    createdAt: ago(16),
  },
  {
    id: "lead-011",
    company: "Pixelforge Studios",
    contactName: "Zoe Martin",
    contactRole: "Chief Operating Officer",
    email: "zoe.martin@pixelforge.gg",
    phone: "+1 (310) 555-0172",
    website: "pixelforge.gg",
    industry: "Gaming & Media",
    employees: 180,
    dealValue: 14200,
    stage: "New",
    priority: "Medium",
    source: "Website",
    aiScore: 47,
    intentSignals: ["Started a free trial", "Invited one teammate"],
    owner: "Jordan Lee",
    assignedTo: null,
    createdBy: null,
    notes: "Trial user exploring contact management. No sales conversation yet.",
    lastActivityAt: ago(1, 12),
    createdAt: ago(2),
  },
  {
    id: "lead-012",
    company: "Atlas Freight Co.",
    contactName: "Mateo Alvarez",
    contactRole: "Director of Sales",
    email: "mateo.alvarez@atlasfreight.com",
    phone: "+1 (305) 555-0149",
    website: "atlasfreight.com",
    industry: "Freight & Shipping",
    employees: 640,
    dealValue: 41000,
    stage: "Contacted",
    priority: "Medium",
    source: "Partner",
    aiScore: 62,
    intentSignals: ["Asked for a competitor comparison", "Went quiet after the pricing call"],
    owner: "Taylor Brooks",
    assignedTo: null,
    createdBy: null,
    notes: "Evaluating two other vendors. Needs a differentiated follow-up.",
    lastActivityAt: ago(7),
    createdAt: ago(26),
  },
  {
    id: "lead-013",
    company: "Silverline Insurance",
    contactName: "Grace Liu",
    contactRole: "SVP of Distribution",
    email: "grace.liu@silverlineins.com",
    phone: "+1 (860) 555-0168",
    website: "silverlineins.com",
    industry: "Insurance",
    employees: 1800,
    dealValue: 110000,
    stage: "Proposal Sent",
    priority: "High",
    source: "Webinar",
    aiScore: 81,
    intentSignals: [
      "Requested references from similar insurers",
      "Legal reviewing the order form",
      "Asked about migration from Salesforce",
    ],
    owner: "Jordan Lee",
    assignedTo: null,
    createdBy: null,
    notes: "Migration risk is the main objection. Offer a phased import plan.",
    lastActivityAt: ago(2, 4),
    createdAt: ago(52),
  },
  {
    id: "lead-014",
    company: "Cobalt Manufacturing",
    contactName: "Ahmed Hassan",
    contactRole: "VP of Commercial",
    email: "ahmed.hassan@cobaltmfg.com",
    phone: "+1 (313) 555-0121",
    website: "cobaltmfg.com",
    industry: "Manufacturing",
    employees: 970,
    dealValue: 58000,
    stage: "Won",
    priority: "Medium",
    source: "Referral",
    aiScore: 96,
    intentSignals: ["Signed annual contract", "Onboarding kickoff scheduled"],
    owner: "Alex Morgan",
    assignedTo: null,
    createdBy: null,
    notes: "Closed in 29 days. Strong expansion potential into two more plants.",
    lastActivityAt: ago(4),
    createdAt: ago(41),
  },
  {
    id: "lead-015",
    company: "Aurora Education",
    contactName: "Sofia Petrova",
    contactRole: "Chief Executive Officer",
    email: "sofia.petrova@auroraedu.com",
    phone: "+1 (919) 555-0137",
    website: "auroraedu.com",
    industry: "EdTech",
    employees: 75,
    dealValue: 12000,
    stage: "Won",
    priority: "Low",
    source: "Website",
    aiScore: 90,
    intentSignals: ["Self-serve upgrade to annual plan", "Referred a peer company"],
    owner: "Jordan Lee",
    assignedTo: null,
    createdBy: null,
    notes: "Product-led conversion. Happy advocate.",
    lastActivityAt: ago(11),
    createdAt: ago(30),
  },
  {
    id: "lead-016",
    company: "Kestrel Aerospace",
    contactName: "Noah Bennett",
    contactRole: "Chief Revenue Officer",
    email: "noah.bennett@kestrelaero.com",
    phone: "+1 (480) 555-0198",
    website: "kestrelaero.com",
    industry: "Aerospace",
    employees: 3100,
    dealValue: 185000,
    stage: "Won",
    priority: "High",
    source: "LinkedIn",
    aiScore: 97,
    intentSignals: ["Three-year agreement signed", "Executive sponsor confirmed"],
    owner: "Taylor Brooks",
    assignedTo: null,
    createdBy: null,
    notes: "Largest deal of the quarter. Rolling out to 120 reps in two phases.",
    lastActivityAt: ago(8),
    createdAt: ago(74),
  },
  {
    id: "lead-017",
    company: "Tidewater Marine",
    contactName: "Isabella Costa",
    contactRole: "Head of Partnerships",
    email: "isabella.costa@tidewatermarine.com",
    phone: "+1 (757) 555-0114",
    website: "tidewatermarine.com",
    industry: "Maritime",
    employees: 260,
    dealValue: 27500,
    stage: "Won",
    priority: "Medium",
    source: "Partner",
    aiScore: 94,
    intentSignals: ["Contract signed", "Requested a partner-portal add-on"],
    owner: "Alex Morgan",
    assignedTo: null,
    createdBy: null,
    notes: "Partner-led close. Interested in co-marketing.",
    lastActivityAt: ago(14),
    createdAt: ago(45),
  },
  {
    id: "lead-018",
    company: "Evergreen Foods",
    contactName: "Lucas Meyer",
    contactRole: "Sales Director",
    email: "lucas.meyer@evergreenfoods.com",
    phone: "+1 (503) 555-0183",
    website: "evergreenfoods.com",
    industry: "Food & Beverage",
    employees: 520,
    dealValue: 33000,
    stage: "Won",
    priority: "Medium",
    source: "Cold Outreach",
    aiScore: 92,
    intentSignals: ["Signed after a two-week pilot", "Asked about adding a second region"],
    owner: "Taylor Brooks",
    assignedTo: null,
    createdBy: null,
    notes: "Cold outreach success. Pilot results drove the decision.",
    lastActivityAt: ago(18),
    createdAt: ago(55),
  },
  {
    id: "lead-019",
    company: "Granite Capital",
    contactName: "Mark Ellison",
    contactRole: "Managing Director",
    email: "mark.ellison@granitecapital.com",
    phone: "+1 (203) 555-0176",
    website: "granitecapital.com",
    industry: "Financial Services",
    employees: 410,
    dealValue: 52000,
    stage: "Lost",
    priority: "Medium",
    source: "Cold Outreach",
    aiScore: 22,
    intentSignals: ["Chose a competitor after the pricing review"],
    owner: "Jordan Lee",
    assignedTo: null,
    createdBy: null,
    notes: "Lost on price. Revisit if their contract with the incumbent is not renewed.",
    lastActivityAt: ago(20),
    createdAt: ago(70),
  },
  {
    id: "lead-020",
    company: "Willow Hospitality",
    contactName: "Nadia Rahman",
    contactRole: "Head of Operations",
    email: "nadia.rahman@willowhospitality.com",
    phone: "+1 (404) 555-0162",
    website: "willowhospitality.com",
    industry: "Hospitality",
    employees: 300,
    dealValue: 24000,
    stage: "Lost",
    priority: "Low",
    source: "Website",
    aiScore: 18,
    intentSignals: ["Budget frozen for the rest of the year"],
    owner: "Alex Morgan",
    assignedTo: null,
    createdBy: null,
    notes: "Interested, but the budget was frozen. Check back next quarter.",
    lastActivityAt: ago(16),
    createdAt: ago(48),
  },
];

// ─── Activities ─────────────────────────────────────────────────
type ActivitySeed = [
  leadId: string,
  type: Activity["type"],
  title: string,
  description: string,
  daysAgo: number,
  hoursAgo?: number,
];

const activitySeeds: ActivitySeed[] = [
  // Northwind Logistics
  ["lead-001", "ai_insight", "High buying intent detected", "Six pricing-page visits and a security questionnaire request in 7 days.", 1, 3],
  ["lead-001", "meeting", "Technical deep-dive with IT", "Walked through the API, SSO, and warehouse data model with Sarah and her Head of IT.", 3],
  ["lead-001", "email", "Sent security documentation", "Shared SOC 2 summary and data-processing agreement.", 4],
  ["lead-001", "stage_change", "Moved to Qualified", "Budget and timeline confirmed on the discovery call.", 9],
  ["lead-001", "call", "Discovery call", "Pain points: manual lead routing, no forecasting. Budget approved for Q1.", 10],

  // Helix Biotech
  ["lead-002", "ai_insight", "Proposal engagement spike", "Proposal opened 4 times in 48 hours and forwarded internally.", 2],
  ["lead-002", "email", "Proposal sent", "Sent the $72K annual proposal with a 12-month rollout plan.", 5],
  ["lead-002", "stage_change", "Moved to Proposal Sent", "Verbal alignment from Marcus after the pricing review.", 5],
  ["lead-002", "meeting", "Compliance workshop", "Reviewed SSO, audit logging, and data retention requirements.", 12],

  // Lumen Analytics
  ["lead-003", "meeting", "Second demo for RevOps", "Showed forecasting and rep-coaching views to Priya's team of five.", 1],
  ["lead-003", "ai_insight", "Strong champion identified", "Priya brought two new stakeholders to the second demo.", 1, 2],
  ["lead-003", "stage_change", "Moved to Qualified", "Confirmed budget owner and a January go-live target.", 6],
  ["lead-003", "note", "Webinar attendee", "Stayed for the full session and asked three questions in chat.", 20],

  // Vertex Cloudworks
  ["lead-004", "email", "Sent API documentation", "Shared webhook and custom-object references requested by Daniel.", 3],
  ["lead-004", "call", "Intro call", "Evaluating build vs. buy. Wants a sandbox environment.", 8],

  // Orbit Financial
  ["lead-005", "ai_insight", "Decision-maker engaged", "Executive sponsor joined the last call and asked about rollout dates.", 0, 5],
  ["lead-005", "email", "Redlined MSA received", "Procurement returned the MSA with minor edits on liability terms.", 2],
  ["lead-005", "stage_change", "Moved to Proposal Sent", "Delivered the $95K proposal including a premium support tier.", 14],
  ["lead-005", "meeting", "Executive alignment call", "Presented ROI model to the Director of Revenue and the CFO.", 18],

  // Fernhill Health
  ["lead-006", "automation", "Idle lead alert", "No activity for 6 days. Follow-up draft prepared for review.", 0, 6],
  ["lead-006", "email", "Case studies shared", "Sent two healthcare case studies at the COO's request.", 6],
  ["lead-006", "call", "Intro call", "Interested but wants a healthcare reference customer first.", 13],

  // Bluepeak Retail
  ["lead-007", "note", "Inbound form submission", "Requested a demo via the website. Team size and tooling unknown.", 5],

  // Quanta Robotics
  ["lead-008", "ai_insight", "Early-stage fit", "Small team scaling outbound; likely to expand within 6 months.", 2, 6],
  ["lead-008", "note", "LinkedIn connection accepted", "Liam accepted the request and viewed the integrations page.", 3],

  // Stratus Energy
  ["lead-009", "meeting", "Vendor review scheduled", "Procurement booked a formal vendor review for next week.", 1, 8],
  ["lead-009", "ai_insight", "Multi-stakeholder engagement", "Two additional stakeholders joined the technical deep-dive.", 2],
  ["lead-009", "stage_change", "Moved to Qualified", "Pilot scope agreed at 40 seats.", 11],
  ["lead-009", "call", "Discovery call", "Data residency and security are the key requirements.", 24],

  // Meridian Legal Tech
  ["lead-010", "automation", "Nurture sequence triggered", "Lead idle for 9 days; entered the low-touch nurture workflow.", 2],
  ["lead-010", "email", "Intro email sent", "Opened once, no reply.", 9],

  // Pixelforge Studios
  ["lead-011", "ai_insight", "Trial engagement", "Invited a teammate and imported 120 contacts on day one.", 1, 12],
  ["lead-011", "note", "Free trial started", "Signed up via the pricing page.", 2],

  // Atlas Freight Co.
  ["lead-012", "call", "Pricing call", "Asked for a competitor comparison and went quiet afterwards.", 7],
  ["lead-012", "automation", "Idle lead alert", "No reply in 7 days. Follow-up draft prepared.", 0, 3],

  // Silverline Insurance
  ["lead-013", "email", "Sent references", "Shared two insurance-sector customer references.", 2, 4],
  ["lead-013", "ai_insight", "Migration risk flagged", "Objections center on Salesforce migration. Recommend a phased import plan.", 3],
  ["lead-013", "stage_change", "Moved to Proposal Sent", "Delivered the $110K proposal with a migration appendix.", 10],

  // Won deals
  ["lead-014", "stage_change", "Closed won", "Annual contract signed for $58K.", 4],
  ["lead-014", "meeting", "Onboarding kickoff", "Implementation plan agreed for the first plant.", 3],
  ["lead-015", "stage_change", "Closed won", "Upgraded to the annual plan through self-serve checkout.", 11],
  ["lead-016", "stage_change", "Closed won", "Three-year agreement signed for $185K.", 8],
  ["lead-016", "note", "Rollout planning", "Phase one covers 60 reps; phase two in Q2.", 7],
  ["lead-017", "stage_change", "Closed won", "Partner-led close with co-marketing commitment.", 14],
  ["lead-018", "stage_change", "Closed won", "Converted after a successful two-week pilot.", 18],
  ["lead-019", "stage_change", "Closed lost", "Chose a competitor after the pricing review.", 20],
  ["lead-020", "stage_change", "Closed lost", "Budget frozen for the rest of the year.", 16],
];

export const demoActivities: Activity[] = activitySeeds.map(
  ([leadId, type, title, description, daysAgo, hoursAgo], index) => ({
    id: `act-${String(index + 1).padStart(3, "0")}`,
    leadId,
    type,
    title,
    description,
    createdAt: ago(daysAgo, hoursAgo ?? 0),
  }),
);

// ─── Automation rules ───────────────────────────────────────────
export const demoAutomationRules: AutomationRule[] = [
  {
    id: "rule-001",
    name: "Auto-draft follow-up for idle leads",
    description: "When a lead has no activity for more than 3 days, draft a personalized follow-up email.",
    triggerType: "idle_days",
    triggerValue: 3,
    actionType: "draft_followup",
    isActive: true,
    runsCount: 0,
    lastRunAt: null,
    createdAt: ago(60),
  },
  {
    id: "rule-002",
    name: "Flag high-value deals as High Priority",
    description: "Automatically mark any deal above $10,000 as High Priority.",
    triggerType: "deal_value_over",
    triggerValue: 10000,
    actionType: "flag_high_priority",
    isActive: true,
    runsCount: 0,
    lastRunAt: null,
    createdAt: ago(60),
  },
  {
    id: "rule-003",
    name: "Notify owner on hot AI score",
    description: "Alert the deal owner when a lead's AI score rises above 85.",
    triggerType: "score_over",
    triggerValue: 85,
    actionType: "notify_owner",
    isActive: true,
    runsCount: 0,
    lastRunAt: null,
    createdAt: ago(60),
  },
  {
    id: "rule-004",
    name: "Create a task for every new lead",
    description: "When a new lead is added, create a follow-up task due the next day.",
    triggerType: "new_lead",
    triggerValue: null,
    actionType: "create_task",
    isActive: true,
    runsCount: 0,
    lastRunAt: null,
    createdAt: ago(60),
  },
  {
    id: "rule-006",
    name: "Assign new leads to the next rep",
    description: "Give each unassigned new lead to the team member with the fewest open leads.",
    triggerType: "new_lead",
    triggerValue: null,
    actionType: "assign_owner",
    isActive: true,
    runsCount: 0,
    lastRunAt: null,
    createdAt: ago(60),
  },
  {
    id: "rule-005",
    name: "Draft proposal follow-up",
    description: "When a lead enters Proposal Sent, draft a check-in email.",
    triggerType: "stage_entered",
    triggerValue: null,
    actionType: "draft_followup",
    isActive: false,
    runsCount: 0,
    lastRunAt: null,
    createdAt: ago(60),
  },
];

// ─── Tasks ──────────────────────────────────────────────────────
export const demoTasks: Task[] = [
  {
    id: "task-001",
    leadId: "lead-001",
    title: "Send the security questionnaire to Northwind",
    notes: "Their IT lead asked for the SOC 2 summary and the DPA.",
    dueAt: ahead(1),
    priority: "High",
    isDone: false,
    doneAt: null,
    createdAt: ago(2),
    createdByRule: null,
  },
  {
    id: "task-002",
    leadId: "lead-005",
    title: "Prepare the ROI model for Orbit Financial",
    notes: "",
    dueAt: ahead(2),
    priority: "High",
    isDone: false,
    doneAt: null,
    createdAt: ago(3),
    createdByRule: null,
  },
  {
    id: "task-003",
    leadId: "lead-006",
    title: "Check in with the Fernhill Health COO",
    notes: "No reply since the case studies.",
    dueAt: ahead(-1),
    priority: "Medium",
    isDone: false,
    doneAt: null,
    createdAt: ago(6),
    createdByRule: null,
  },
  {
    id: "task-004",
    leadId: null,
    title: "Update the pricing sheet for next quarter",
    notes: "",
    dueAt: ahead(5),
    priority: "Low",
    isDone: false,
    doneAt: null,
    createdAt: ago(4),
    createdByRule: null,
  },
  {
    id: "task-005",
    leadId: "lead-014",
    title: "Book the onboarding kickoff with Cobalt",
    notes: "",
    dueAt: ahead(-3),
    priority: "Medium",
    isDone: true,
    doneAt: ago(3),
    createdAt: ago(8),
    createdByRule: null,
  },
];

// ─── Analytics datasets ─────────────────────────────────────────
/** Monthly revenue. `actual` is null for future months (forecast only). */
export const demoRevenueForecast: RevenuePoint[] = [
  { month: "Jun", actual: 82000, forecast: 80000 },
  { month: "Jul", actual: 96000, forecast: 92000 },
  { month: "Aug", actual: 104000, forecast: 101000 },
  { month: "Sep", actual: 121000, forecast: 115000 },
  { month: "Oct", actual: 138000, forecast: 130000 },
  { month: "Nov", actual: 149000, forecast: 146000 },
  { month: "Dec", actual: null, forecast: 168000 },
  { month: "Jan", actual: null, forecast: 187000 },
  { month: "Feb", actual: null, forecast: 204000 },
];

export function getDashboardKpis(leads: Lead[] = demoLeads): DashboardKpis {
  const active = leads.filter((lead) => isOpenStage(lead.stage));
  const wonCount = leads.filter((lead) => lead.stage === "Won").length;
  const lostCount = leads.filter((lead) => lead.stage === "Lost").length;
  const closed = wonCount + lostCount;

  return {
    totalPipelineValue: active.reduce((sum, lead) => sum + lead.dealValue, 0),
    winRate: closed === 0 ? 0 : Math.round((wonCount / closed) * 100),
    wonCount,
    lostCount,
    activeLeads: active.length,
    highIntentLeads: active.filter((lead) => lead.aiScore >= 80).length,
  };
}

export function getLeadSourceStats(leads: Lead[] = demoLeads): LeadSourceStat[] {
  return LEAD_SOURCES.map((source: LeadSource) => {
    const forSource = leads.filter((lead) => lead.source === source);
    return {
      source,
      leads: forSource.length,
      won: forSource.filter((lead) => lead.stage === "Won").length,
    };
  });
}

export function getLeadActivities(leadId: string, activities: Activity[] = demoActivities): Activity[] {
  return activities
    .filter((activity) => activity.leadId === leadId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
}

export function getRecentAiActivities(
  limit = 6,
  leads: Lead[] = demoLeads,
  activities: Activity[] = demoActivities,
): AiActivityItem[] {
  const companyById = new Map(leads.map((lead) => [lead.id, lead.company]));

  return activities
    .filter((activity) => activity.type === "ai_insight" || activity.type === "automation")
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, limit)
    .map((activity) => ({
      id: activity.id,
      leadId: activity.leadId,
      company: companyById.get(activity.leadId) ?? "Unknown company",
      title: activity.title,
      description: activity.description,
      createdAt: activity.createdAt,
      type: activity.type,
    }));
}

/** Short relative time such as "5h ago" or "3d ago", measured from DEMO_NOW. */
export function timeAgo(iso: string, now: Date = DEMO_NOW): string {
  const hours = Math.floor((now.getTime() - new Date(iso).getTime()) / (60 * 60 * 1000));
  if (hours < 1) return "Just now";
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}
