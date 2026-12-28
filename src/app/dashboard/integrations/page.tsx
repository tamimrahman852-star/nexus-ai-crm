"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Check, CircleAlert, Copy, Loader2, Plus, Send, Trash2 } from "lucide-react";

import { AiUsageCard } from "@/components/commerce/ai-usage-card";
import { EmailInboxCard } from "@/components/commerce/email-inbox-card";
import { ChatWidgetCard } from "@/components/commerce/chat-widget-card";
import { CsvImportCard } from "@/components/commerce/csv-import-card";
import { ShopifyCard } from "@/components/commerce/shopify-card";
import { StoresCard } from "@/components/commerce/stores-card";
import { useCrm } from "@/components/crm/crm-provider";
import { DataGate } from "@/components/crm/data-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { LEAD_PRIORITIES, LEAD_SOURCES, type CaptureForm, type LeadPriority, type LeadSource } from "@/types/crm";

interface EmailStatus {
  sendingConfigured: boolean;
  fromAddress: string | null;
  trackingEnabled: boolean;
  siteUrl: string | null;
  webhookConfigured: boolean;
  captureEnabled: boolean;
  dailyLimit: number;
}

const UNASSIGNED = "unassigned";

export default function IntegrationsPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Integrations</h1>
        <p className="text-sm text-muted-foreground">Send email from the CRM, and bring in leads from your website or other tools.</p>
      </div>
      <DataGate>
        <IntegrationsContent />
      </DataGate>
    </div>
  );
}

function StatusRow({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full", ok ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400" : "bg-amber-500/15 text-amber-600 dark:text-amber-400")}>
        {ok ? <Check className="size-3.5" aria-hidden /> : <CircleAlert className="size-3.5" aria-hidden />}
      </span>
      <span className="min-w-0 text-sm">
        <span className="font-medium">{label}</span>
        <span className="block text-muted-foreground">{detail}</span>
      </span>
    </li>
  );
}

function IntegrationsContent() {
  const { mode, workspaceId, isAdmin, members, loadAdminData, createForm, updateForm, deleteForm } = useCrm();
  const isGuest = mode === "guest";

  const [status, setStatus] = useState<EmailStatus | null>(null);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [forms, setForms] = useState<CaptureForm[]>([]);
  const [copied, setCopied] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [message, setMessage] = useState("Thanks! We will be in touch shortly.");
  const [source, setSource] = useState<LeadSource>("Website");
  const [priority, setPriority] = useState<LeadPriority>("Medium");
  const [assignTo, setAssignTo] = useState<string>(UNASSIGNED);
  const [creating, setCreating] = useState(false);

  const origin = typeof window === "undefined" ? "" : window.location.origin;

  useEffect(() => {
    if (isGuest) return;
    let cancelled = false;
    fetch("/api/email/status")
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not read the email settings.");
        return (await response.json()) as EmailStatus;
      })
      .then((data) => {
        if (!cancelled) setStatus(data);
      })
      .catch((cause: unknown) => {
        if (!cancelled) setStatusError(cause instanceof Error ? cause.message : "Could not read the email settings.");
      });
    return () => {
      cancelled = true;
    };
  }, [isGuest]);

  useEffect(() => {
    if (isGuest || !isAdmin) return;
    let cancelled = false;
    loadAdminData()
      .then((data) => {
        if (!cancelled) setForms(data.forms);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isGuest, isAdmin, loadAdminData]);

  const copy = useCallback(async (id: string, text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(id);
      toast.success(`${what} copied`);
      window.setTimeout(() => setCopied(null), 1800);
    } catch {
      toast.error("Copy failed. Select the text and copy it manually.");
    }
  }, []);

  async function handleTest() {
    setTesting(true);
    try {
      const response = await fetch("/api/email/test", { method: "POST" });
      const data = (await response.json().catch(() => null)) as { error?: string; sentTo?: string } | null;
      if (!response.ok) throw new Error(data?.error ?? "The test email failed.");
      toast.success(`Test email sent to ${data?.sentTo}. Check your inbox.`);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The test email failed.");
    } finally {
      setTesting(false);
    }
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error("Give the form a name, such as Website contact.");
      return;
    }
    setCreating(true);
    try {
      const form = await createForm({ name: trimmed.slice(0, 80), successMessage: message.trim().slice(0, 300) || "Thanks! We will be in touch shortly.", source, defaultPriority: priority, assignTo: assignTo === UNASSIGNED ? null : assignTo });
      setForms((current) => [form, ...current]);
      setName("");
      toast.success("Form created");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The form could not be created.");
    } finally {
      setCreating(false);
    }
  }

  async function handleToggle(form: CaptureForm, isActive: boolean) {
    setForms((current) => current.map((item) => (item.id === form.id ? { ...item, isActive } : item)));
    try {
      await updateForm(form.id, { isActive });
    } catch (cause) {
      setForms((current) => current.map((item) => (item.id === form.id ? form : item)));
      toast.error(cause instanceof Error ? cause.message : "The form could not be updated.");
    }
  }

  async function handleDelete(form: CaptureForm) {
    if (!window.confirm(`Delete "${form.name}"? Its public link and any embeds will stop working. Leads it already captured are kept.`)) return;
    try {
      await deleteForm(form.id);
      setForms((current) => current.filter((item) => item.id !== form.id));
      toast.success("Form deleted");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The form could not be deleted.");
    }
  }

  if (isGuest) {
    return (
      <p role="status" className="rounded-md border border-indigo-500/30 bg-indigo-500/10 p-4 text-sm">
        Email sending and lead forms need a real account, because they use your own email provider and your own database.{" "}
        <a href="/signup" className="font-medium underline underline-offset-2">
          Create a free account
        </a>{" "}
        to set them up.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      {isAdmin && <StoresCard workspaceId={workspaceId} />}
      {isAdmin && mode === "user" && <ShopifyCard workspaceId={workspaceId} />}
      {isAdmin && mode === "user" && <CsvImportCard workspaceId={workspaceId} />}
      {isAdmin && mode === "user" && <ChatWidgetCard workspaceId={workspaceId} />}
      {isAdmin && mode === "user" && <EmailInboxCard workspaceId={workspaceId} />}
      {mode === "user" && <AiUsageCard workspaceId={workspaceId} />}
      <Card>
        <CardHeader>
          <CardTitle>Email</CardTitle>
          <CardDescription>Send emails to leads from their drawer, with delivery status and open and click tracking.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {statusError && <p role="alert" className="text-sm text-destructive">{statusError}</p>}
          {!status && !statusError && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden /> Checking your settings…
            </p>
          )}
          {status && (
            <>
              <ul className="divide-y">
                <StatusRow
                  ok={status.sendingConfigured}
                  label="Sending"
                  detail={status.sendingConfigured ? `Emails go out from ${status.fromAddress}, up to ${status.dailyLimit} a day per workspace.` : "Set RESEND_API_KEY and EMAIL_FROM in the environment, then redeploy."}
                />
                <StatusRow
                  ok={status.trackingEnabled}
                  label="Open and click tracking"
                  detail={status.trackingEnabled ? "On. Opens and link clicks are recorded on each lead." : "Off. It needs a public https NEXT_PUBLIC_SITE_URL and SUPABASE_SERVICE_ROLE_KEY. Emails still send without it."}
                />
                <StatusRow
                  ok={status.webhookConfigured}
                  label="Delivery reports"
                  detail={status.webhookConfigured ? "On. Delivered, bounced, and spam-complaint events update each email." : "Off. Set RESEND_WEBHOOK_SECRET and add the webhook below in Resend so bounces are caught."}
                />
              </ul>

              <div>
                <p className="mb-1.5 text-sm font-medium">Resend webhook address</p>
                <div className="flex gap-2">
                  <Input readOnly value={`${origin}/api/webhooks/resend`} aria-label="Resend webhook address" className="font-mono text-xs" />
                  <Button variant="outline" onClick={() => void copy("webhook", `${origin}/api/webhooks/resend`, "Webhook address")}>
                    {copied === "webhook" ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                    Copy
                  </Button>
                </div>
                <p className="mt-1.5 text-xs text-muted-foreground">In Resend, add this under Webhooks and select the events email.delivered, email.bounced, email.complained, and email.failed.</p>
              </div>

              {isAdmin && (
                <Button variant="outline" onClick={() => void handleTest()} disabled={testing || !status.sendingConfigured}>
                  {testing ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Send className="size-4" aria-hidden />}
                  Send a test email to me
                </Button>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Lead capture</CardTitle>
          <CardDescription>
            Each form has a public page, an embeddable version, and a web address that accepts leads from other tools such as Zapier, Make, or your own site.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {status && !status.captureEnabled && (
            <p role="alert" className="rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm">
              Lead capture is off because SUPABASE_SERVICE_ROLE_KEY is not set on the server. Add it, then redeploy.
            </p>
          )}

          {!isAdmin ? (
            <p className="text-sm text-muted-foreground">Only owners and admins can manage lead forms.</p>
          ) : (
            <>
              <form onSubmit={handleCreate} className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="form-name" className="mb-1.5 block text-sm font-medium">
                    Form name
                  </label>
                  <Input id="form-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Website contact" />
                </div>
                <div>
                  <label htmlFor="form-message" className="mb-1.5 block text-sm font-medium">
                    Thank-you message
                  </label>
                  <Input id="form-message" value={message} onChange={(event) => setMessage(event.target.value)} maxLength={300} />
                </div>
                <div>
                  <label htmlFor="form-source" className="mb-1.5 block text-sm font-medium">
                    Lead source
                  </label>
                  <Select value={source} onValueChange={(value) => setSource(value as LeadSource)}>
                    <SelectTrigger id="form-source" className="w-full">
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
                </div>
                <div>
                  <label htmlFor="form-priority" className="mb-1.5 block text-sm font-medium">
                    Priority
                  </label>
                  <Select value={priority} onValueChange={(value) => setPriority(value as LeadPriority)}>
                    <SelectTrigger id="form-priority" className="w-full">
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
                </div>
                <div className="sm:col-span-2">
                  <label htmlFor="form-assign" className="mb-1.5 block text-sm font-medium">
                    Assign new leads to
                  </label>
                  <Select value={assignTo} onValueChange={setAssignTo}>
                    <SelectTrigger id="form-assign" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value={UNASSIGNED}>Nobody (an automation rule can assign them)</SelectItem>
                      {members
                        .filter((member) => member.role !== "viewer")
                        .map((member) => (
                          <SelectItem key={member.userId} value={member.userId}>
                            {member.name}
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit" disabled={creating} className="bg-indigo-600 text-white hover:bg-indigo-500">
                    {creating ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />}
                    Create form
                  </Button>
                </div>
              </form>

              {forms.length > 0 && (
                <ul className="space-y-4">
                  {forms.map((form) => {
                    const link = `${origin}/f/${form.publicKey}`;
                    const embed = `<iframe src="${link}" width="100%" height="620" style="border:0;max-width:520px" title="${form.name.replace(/"/g, "&quot;")}"></iframe>`;
                    const endpoint = `${origin}/api/capture/${form.publicKey}`;
                    const curl = `curl -X POST ${endpoint} \\\n  -H "Content-Type: application/json" \\\n  -d '{"name":"Ada Lovelace","email":"ada@example.com","company":"Analytical Engines","message":"I would like a demo"}'`;
                    return (
                      <li key={form.id} className="rounded-lg border p-4">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{form.name}</span>
                            <span className="block text-xs text-muted-foreground">
                              {form.submissions} {form.submissions === 1 ? "submission" : "submissions"} · source {form.source} · {form.defaultPriority} priority
                            </span>
                          </span>
                          <Badge variant={form.isActive ? "default" : "secondary"}>{form.isActive ? "Live" : "Paused"}</Badge>
                          <Switch checked={form.isActive} onCheckedChange={(checked) => void handleToggle(form, checked)} aria-label={`${form.isActive ? "Pause" : "Turn on"} ${form.name}`} />
                          <Button variant="ghost" size="icon" onClick={() => void handleDelete(form)} aria-label={`Delete ${form.name}`}>
                            <Trash2 className="size-4" aria-hidden />
                          </Button>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <Button variant="outline" size="sm" onClick={() => void copy(`${form.id}-link`, link, "Form link")}>
                            {copied === `${form.id}-link` ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                            Copy page link
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => void copy(`${form.id}-embed`, embed, "Embed code")}>
                            {copied === `${form.id}-embed` ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                            Copy embed code
                          </Button>
                          <Button variant="outline" size="sm" onClick={() => void copy(`${form.id}-curl`, curl, "Webhook example")}>
                            {copied === `${form.id}-curl` ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                            Copy webhook example
                          </Button>
                        </div>
                        <p className="mt-2 break-all font-mono text-xs text-muted-foreground">{endpoint}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
              <p className="text-xs text-muted-foreground">
                The long code in each address is a secret. Anyone who has it can submit leads to that form, so share it only where you want leads to come from. Delete a form to disable its address for good.
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
