import { z } from "zod";

import { EMAIL_TONES, LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STAGES } from "@/types/crm";

const text = (max: number) => z.string().max(max);

export const leadSchema = z.object({
  id: text(100),
  company: text(200),
  contactName: text(200),
  contactRole: text(200),
  email: text(320),
  phone: text(60),
  website: text(300),
  industry: text(200),
  employees: z.number().int().min(0).max(10_000_000),
  dealValue: z.number().min(0).max(1_000_000_000),
  stage: z.enum(LEAD_STAGES),
  priority: z.enum(LEAD_PRIORITIES),
  source: z.enum(LEAD_SOURCES),
  aiScore: z.number().min(0).max(100),
  intentSignals: z.array(text(300)).max(20),
  owner: text(200),
  assignedTo: text(100).nullable(),
  createdBy: text(100).nullable(),
  notes: text(2000),
  lastActivityAt: text(40),
  createdAt: text(40),
});

export const activitySchema = z.object({
  id: text(100),
  leadId: text(100),
  type: z.enum(["email", "call", "meeting", "note", "stage_change", "ai_insight", "automation"]),
  title: text(300),
  description: text(1000),
  createdAt: text(40),
});

export const analyzeRequestSchema = z.object({
  mode: z.enum(["score", "email"]),
  lead: leadSchema,
  activities: z.array(activitySchema).max(30),
  tone: z.enum(EMAIL_TONES).optional(),
});

/** Shape the AI model must return for mode = "score". */
export const scoreResultSchema = z.object({
  score: z.number().min(0).max(100),
  label: z.enum(["Cold", "Warm", "Hot"]),
  insights: z.tuple([text(300), text(300), text(300)]),
  recommendedNextStep: text(400),
});

/** Shape the AI model must return for mode = "email". */
export const emailResultSchema = z.object({
  subject: text(200),
  body: text(4000),
});
