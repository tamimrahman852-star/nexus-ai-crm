"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useCrm } from "@/components/crm/crm-provider";
import { EMPTY_LEAD_INPUT, leadInputSchema, leadToInput } from "@/lib/lead-form";
import { LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STAGES, type Lead, type LeadInput, type LeadPriority, type LeadSource, type LeadStage } from "@/types/crm";

const UNASSIGNED = "unassigned";

interface LeadFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The lead being edited, or null to create a new one. */
  lead: Lead | null;
  onSubmit: (input: LeadInput) => Promise<void>;
}

export function LeadFormDialog({ open, onOpenChange, lead, onSubmit }: LeadFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{lead ? `Edit ${lead.company}` : "New lead"}</DialogTitle>
          <DialogDescription>
            {lead ? "Changes are saved to your workspace when you select Save." : "Add a company and contact to start tracking the deal."}
          </DialogDescription>
        </DialogHeader>
        {/* Mounted only while the dialog is open, so every open starts from fresh form state. */}
        <LeadForm initial={lead ? leadToInput(lead) : EMPTY_LEAD_INPUT} isEdit={lead !== null} onSubmit={onSubmit} onCancel={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

interface FieldProps {
  label: string;
  htmlFor: string;
  error?: string;
  className?: string;
  children: ReactNode;
}

function Field({ label, htmlFor, error, className, children }: FieldProps) {
  return (
    <div className={className}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm font-medium">
        {label}
      </label>
      {children}
      {error && (
        <p id={`${htmlFor}-error`} className="mt-1 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

interface LeadFormProps {
  initial: LeadInput;
  isEdit: boolean;
  onSubmit: (input: LeadInput) => Promise<void>;
  onCancel: () => void;
}

function LeadForm({ initial, isEdit, onSubmit, onCancel }: LeadFormProps) {
  const uid = useId();
  const { members } = useCrm();
  const id = (name: string) => `${uid}-${name}`;

  const [company, setCompany] = useState(initial.company);
  const [contactName, setContactName] = useState(initial.contactName);
  const [contactRole, setContactRole] = useState(initial.contactRole);
  const [email, setEmail] = useState(initial.email);
  const [phone, setPhone] = useState(initial.phone);
  const [website, setWebsite] = useState(initial.website);
  const [industry, setIndustry] = useState(initial.industry);
  const [employees, setEmployees] = useState(initial.employees ? String(initial.employees) : "");
  const [dealValue, setDealValue] = useState(initial.dealValue ? String(initial.dealValue) : "");
  const [stage, setStage] = useState<LeadStage>(initial.stage);
  const [priority, setPriority] = useState<LeadPriority>(initial.priority);
  const [source, setSource] = useState<LeadSource>(initial.source);
  const [assignedTo, setAssignedTo] = useState<string>(initial.assignedTo ?? UNASSIGNED);
  const [signals, setSignals] = useState(initial.intentSignals.join("\n"));
  const [notes, setNotes] = useState(initial.notes);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitError(null);

    const candidate = {
      company,
      contactName,
      contactRole,
      email,
      phone,
      website,
      industry,
      employees: employees.trim() === "" ? 0 : Number(employees),
      dealValue: dealValue.trim() === "" ? 0 : Number(dealValue),
      stage,
      priority,
      source,
      intentSignals: signals.split("\n").map((line) => line.trim()).filter(Boolean),
      owner: initial.owner,
      assignedTo: assignedTo === UNASSIGNED ? null : assignedTo,
      notes,
    };

    const parsed = leadInputSchema.safeParse(candidate);
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }

    setErrors({});
    setSaving(true);
    try {
      await onSubmit(parsed.data);
    } catch (cause) {
      setSubmitError(cause instanceof Error ? cause.message : "The lead could not be saved. Try again.");
      setSaving(false);
    }
  }

  const invalid = (key: string) => (errors[key] ? true : undefined);
  const describedBy = (key: string) => (errors[key] ? `${id(key)}-error` : undefined);

  return (
    <form onSubmit={handleSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
      <Field label="Company" htmlFor={id("company")} error={errors.company}>
        <Input id={id("company")} value={company} onChange={(e) => setCompany(e.target.value)} aria-invalid={invalid("company")} aria-describedby={describedBy("company")} autoFocus required />
      </Field>
      <Field label="Contact name" htmlFor={id("contactName")} error={errors.contactName}>
        <Input id={id("contactName")} value={contactName} onChange={(e) => setContactName(e.target.value)} aria-invalid={invalid("contactName")} aria-describedby={describedBy("contactName")} required />
      </Field>
      <Field label="Contact role" htmlFor={id("contactRole")} error={errors.contactRole}>
        <Input id={id("contactRole")} value={contactRole} onChange={(e) => setContactRole(e.target.value)} placeholder="VP of Sales" />
      </Field>
      <Field label="Email" htmlFor={id("email")} error={errors.email}>
        <Input id={id("email")} type="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={invalid("email")} aria-describedby={describedBy("email")} />
      </Field>
      <Field label="Phone" htmlFor={id("phone")} error={errors.phone}>
        <Input id={id("phone")} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>
      <Field label="Website" htmlFor={id("website")} error={errors.website}>
        <Input id={id("website")} value={website} onChange={(e) => setWebsite(e.target.value)} placeholder="example.com" />
      </Field>
      <Field label="Industry" htmlFor={id("industry")} error={errors.industry}>
        <Input id={id("industry")} value={industry} onChange={(e) => setIndustry(e.target.value)} />
      </Field>
      <Field label="Employees" htmlFor={id("employees")} error={errors.employees}>
        <Input id={id("employees")} type="number" min={0} inputMode="numeric" value={employees} onChange={(e) => setEmployees(e.target.value)} aria-invalid={invalid("employees")} aria-describedby={describedBy("employees")} />
      </Field>
      <Field label="Deal value (USD)" htmlFor={id("dealValue")} error={errors.dealValue}>
        <Input id={id("dealValue")} type="number" min={0} step="any" inputMode="decimal" value={dealValue} onChange={(e) => setDealValue(e.target.value)} aria-invalid={invalid("dealValue")} aria-describedby={describedBy("dealValue")} />
      </Field>
      <Field label="Stage" htmlFor={id("stage")}>
        <Select value={stage} onValueChange={(value) => setStage(value as LeadStage)}>
          <SelectTrigger id={id("stage")} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LEAD_STAGES.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Priority" htmlFor={id("priority")}>
        <Select value={priority} onValueChange={(value) => setPriority(value as LeadPriority)}>
          <SelectTrigger id={id("priority")} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LEAD_PRIORITIES.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Source" htmlFor={id("source")}>
        <Select value={source} onValueChange={(value) => setSource(value as LeadSource)}>
          <SelectTrigger id={id("source")} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LEAD_SOURCES.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Assigned to" htmlFor={id("assignedTo")} className="sm:col-span-2">
        <Select value={assignedTo} onValueChange={setAssignedTo}>
          <SelectTrigger id={id("assignedTo")} className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNASSIGNED}>Unassigned</SelectItem>
            {members
              .filter((member) => member.role !== "viewer" || member.userId === initial.assignedTo)
              .map((member) => (
                <SelectItem key={member.userId} value={member.userId}>
                  {member.name}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
      </Field>
      <Field label="Buying signals (one per line)" htmlFor={id("signals")} error={errors.intentSignals} className="sm:col-span-2">
        <Textarea id={id("signals")} value={signals} onChange={(e) => setSignals(e.target.value)} placeholder={"Visited the pricing page twice\nAsked about SSO"} className="min-h-20" />
      </Field>
      <Field label="Notes" htmlFor={id("notes")} error={errors.notes} className="sm:col-span-2">
        <Textarea id={id("notes")} value={notes} onChange={(e) => setNotes(e.target.value)} className="min-h-20" />
      </Field>

      {submitError && (
        <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm sm:col-span-2">
          {submitError}
        </p>
      )}

      <DialogFooter className="sm:col-span-2">
        <Button type="button" variant="outline" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button type="submit" disabled={saving} className="bg-indigo-600 text-white hover:bg-indigo-500">
          {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
          {isEdit ? "Save changes" : "Create lead"}
        </Button>
      </DialogFooter>
    </form>
  );
}
