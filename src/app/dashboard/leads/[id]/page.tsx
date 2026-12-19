"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { LeadDetail, type LeadSection } from "@/components/ai/LeadCopilotDrawer";
import { ConfirmDeleteDialog } from "@/components/crm/confirm-delete-dialog";
import { useCrm } from "@/components/crm/crm-provider";
import { DataGate } from "@/components/crm/data-gate";
import { LeadFormDialog } from "@/components/crm/lead-form-dialog";
import { useDeleteWithUndo } from "@/components/crm/use-delete-lead";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCurrency, getLeadActivities, timeAgo } from "@/lib/demo-data";
import type { Lead, LeadInput } from "@/types/crm";

type TabId = "overview" | "activity" | "email" | "tasks" | "tools";

const TAB_SECTIONS: Record<TabId, LeadSection[]> = {
  overview: ["score"],
  activity: ["timeline"],
  email: ["email"],
  tasks: ["tasks"],
  tools: ["meeting", "lookup"],
};

const TAB_LABEL: Record<TabId, string> = { overview: "Overview", activity: "Activity", email: "Email", tasks: "Tasks", tools: "Notes and lookup" };

export default function LeadPage() {
  return (
    <DataGate>
      <LeadPageContent />
    </DataGate>
  );
}

function externalUrl(website: string): string | null {
  const value = website.trim();
  if (!value) return null;
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function LeadPageContent() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { leads, activities, now, canWrite, isAdmin, userId, updateLead, addNote } = useCrm();
  const deleteWithUndo = useDeleteWithUndo();

  const [tab, setTab] = useState<TabId>("overview");
  const [formOpen, setFormOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const lead = leads.find((item) => item.id === params.id);

  if (!lead) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <h1 className="text-xl font-semibold">Lead not found</h1>
        <p className="mt-2 text-sm text-muted-foreground">It may have been deleted, or you may not have access to it.</p>
        <Link href="/dashboard/pipeline" className={`${buttonVariants({ variant: "outline" })} mt-5`}>
          <ArrowLeft className="size-4" aria-hidden />
          Back to the pipeline
        </Link>
      </div>
    );
  }

  const canDelete = isAdmin || (canWrite && lead.createdBy === userId);
  const site = externalUrl(lead.website);

  async function handleSubmit(input: LeadInput) {
    await updateLead(lead!.id, input);
    toast.success(`${input.company} updated`);
    setFormOpen(false);
  }

  async function handleDelete() {
    await deleteWithUndo([lead!.id]);
    setConfirmOpen(false);
    router.push("/dashboard/pipeline");
  }

  const rows: [string, React.ReactNode][] = [
    ["Contact", `${lead.contactName}${lead.contactRole ? `, ${lead.contactRole}` : ""}`],
    ["Email", lead.email ? <a key="e" href={`mailto:${lead.email}`} className="text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400">{lead.email}</a> : "None"],
    ["Phone", lead.phone || "None"],
    ["Website", site ? <a key="w" href={site} target="_blank" rel="noopener noreferrer nofollow" className="text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400">{lead.website}</a> : "None"],
    ["Industry", lead.industry || "None"],
    ["Employees", lead.employees ? lead.employees.toLocaleString("en-US") : "Unknown"],
    ["Source", lead.source],
    ["Owner", lead.owner || "Unassigned"],
    ["Last contact", timeAgo(lead.lastActivityAt, now)],
    ["Added", timeAgo(lead.createdAt, now)],
  ];

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <Link href="/dashboard/pipeline" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeft className="size-4" aria-hidden />
          Pipeline
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-semibold tracking-tight">{lead.company}</h1>
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <Badge variant="secondary">{lead.stage}</Badge>
              <Badge variant="outline">{lead.priority} priority</Badge>
              <span className="text-sm font-semibold tabular-nums">{formatCurrency(lead.dealValue)}</span>
            </div>
          </div>
          <div className="flex gap-2">
            {canWrite && (
              <Button variant="outline" size="sm" onClick={() => setFormOpen(true)}>
                <Pencil className="size-4" aria-hidden />
                Edit
              </Button>
            )}
            {canDelete && (
              <Button variant="outline" size="sm" onClick={() => setConfirmOpen(true)} className="text-destructive hover:text-destructive">
                <Trash2 className="size-4" aria-hidden />
                Delete
              </Button>
            )}
          </div>
        </div>
      </div>

      <Tabs value={tab} onValueChange={(value) => setTab(value as TabId)}>
        <TabsList className="h-auto w-full flex-wrap justify-start sm:w-fit">
          {(Object.keys(TAB_LABEL) as TabId[]).map((id) => (
            <TabsTrigger key={id} value={id}>
              {TAB_LABEL[id]}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      {tab === "overview" && (
        <div className="grid gap-5 lg:grid-cols-[1fr_1.1fr]">
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <dl className="grid grid-cols-[7rem_1fr] gap-x-3 gap-y-2 text-sm">
                {rows.map(([label, value]) => (
                  <div key={label} className="contents">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="min-w-0 break-words">{value}</dd>
                  </div>
                ))}
              </dl>
              {lead.intentSignals.length > 0 && (
                <div>
                  <p className="mb-1 text-sm font-medium">Buying signals</p>
                  <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground">
                    {lead.intentSignals.map((signal) => (
                      <li key={signal}>{signal}</li>
                    ))}
                  </ul>
                </div>
              )}
              {lead.notes && (
                <div>
                  <p className="mb-1 text-sm font-medium">Notes</p>
                  <p className="whitespace-pre-wrap text-sm text-muted-foreground">{lead.notes}</p>
                </div>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardContent className="pt-1">
              <LeadDetail lead={lead} activities={getLeadActivities(lead.id, activities)} now={now} active onAddNote={canWrite ? addNote : undefined} sections={TAB_SECTIONS.overview} />
            </CardContent>
          </Card>
        </div>
      )}

      {tab !== "overview" && (
        <Card>
          <CardContent>
            <LeadDetail lead={lead} activities={getLeadActivities(lead.id, activities)} now={now} active onAddNote={canWrite ? addNote : undefined} sections={TAB_SECTIONS[tab]} />
          </CardContent>
        </Card>
      )}

      <LeadFormDialog open={formOpen} onOpenChange={setFormOpen} lead={lead as Lead} onSubmit={handleSubmit} />
      <ConfirmDeleteDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete ${lead.company}?`}
        description="This removes the lead and its activity history. You can undo for a few seconds, but undo does not bring the history back."
        onConfirm={handleDelete}
      />
    </div>
  );
}
