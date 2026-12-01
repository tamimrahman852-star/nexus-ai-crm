import { z } from "zod";

import { LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STAGES, type Lead, type LeadInput } from "@/types/crm";

export const leadInputSchema = z.object({
  company: z.string().trim().min(1, "Enter a company name").max(200, "Keep the company name under 200 characters"),
  contactName: z.string().trim().min(1, "Enter a contact name").max(200, "Keep the name under 200 characters"),
  contactRole: z.string().trim().max(200, "Keep the role under 200 characters"),
  email: z
    .string()
    .trim()
    .max(320, "That email address is too long")
    .refine((value) => value === "" || z.email().safeParse(value).success, "Enter a valid email address"),
  phone: z.string().trim().max(60, "Keep the phone number under 60 characters"),
  website: z.string().trim().max(300, "Keep the website under 300 characters"),
  industry: z.string().trim().max(200, "Keep the industry under 200 characters"),
  employees: z.number("Enter a number of employees").int("Use a whole number").min(0, "Use 0 or more").max(10_000_000, "That number is too large"),
  dealValue: z.number("Enter a deal value").min(0, "Use 0 or more").max(1_000_000_000, "That value is too large"),
  stage: z.enum(LEAD_STAGES),
  priority: z.enum(LEAD_PRIORITIES),
  source: z.enum(LEAD_SOURCES),
  intentSignals: z.array(z.string().trim().min(1).max(300, "Keep each signal under 300 characters")).max(20, "Use at most 20 signals"),
  owner: z.string().trim().max(200),
  assignedTo: z.string().max(100).nullable(),
  notes: z.string().max(2000, "Keep notes under 2000 characters"),
});

export const EMPTY_LEAD_INPUT: LeadInput = {
  company: "",
  contactName: "",
  contactRole: "",
  email: "",
  phone: "",
  website: "",
  industry: "",
  employees: 0,
  dealValue: 0,
  stage: "New",
  priority: "Medium",
  source: "Website",
  intentSignals: [],
  owner: "",
  assignedTo: null,
  notes: "",
};

export function leadToInput(lead: Lead): LeadInput {
  return {
    company: lead.company,
    contactName: lead.contactName,
    contactRole: lead.contactRole,
    email: lead.email,
    phone: lead.phone,
    website: lead.website,
    industry: lead.industry,
    employees: lead.employees,
    dealValue: lead.dealValue,
    stage: lead.stage,
    priority: lead.priority,
    source: lead.source,
    intentSignals: lead.intentSignals,
    owner: lead.owner,
    assignedTo: lead.assignedTo,
    notes: lead.notes,
  };
}
