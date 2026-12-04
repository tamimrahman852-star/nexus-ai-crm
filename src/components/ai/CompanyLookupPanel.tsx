"use client";

import { useState } from "react";
import { Globe, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";
import { Button } from "@/components/ui/button";
import { leadToInput } from "@/lib/lead-form";
import type { Lead } from "@/types/crm";

interface Lookup {
  website: string;
  title: string;
  description: string;
  summary: string;
  industry: string;
  language: string;
  socials: Record<string, string>;
  emails: string[];
  phones: string[];
  provider: "gemini" | "openai" | "mock";
}

/** Reads the lead's public website and offers to fill in what is missing. Nothing is overwritten without a click. */
export function CompanyLookupPanel({ lead }: { lead: Lead }) {
  const { updateLead } = useCrm();
  const [busy, setBusy] = useState(false);
  const [applying, setApplying] = useState(false);
  const [found, setFound] = useState<Lookup | null>(null);

  async function handleLookup() {
    setBusy(true);
    setFound(null);
    try {
      const response = await fetch("/api/enrich", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ leadId: lead.id }) });
      const data = (await response.json().catch(() => null)) as (Lookup & { error?: string }) | null;
      if (!response.ok || !data) throw new Error(data?.error ?? "The website could not be read.");
      setFound(data);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The website could not be read.");
    } finally {
      setBusy(false);
    }
  }

  async function handleApply() {
    if (!found) return;
    setApplying(true);
    try {
      const input = leadToInput(lead);
      const about = found.summary ? `About: ${found.summary}` : "";
      await updateLead(lead.id, {
        ...input,
        industry: input.industry || found.industry,
        phone: input.phone || found.phones[0] || "",
        email: input.email || found.emails[0] || "",
        notes: about && !input.notes.includes(about) ? `${input.notes ? `${input.notes}\n\n` : ""}${about}`.slice(0, 2000) : input.notes,
      });
      toast.success("Lead updated with what was found");
      setFound(null);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The lead could not be updated.");
    } finally {
      setApplying(false);
    }
  }

  const willFill = found ? [!lead.industry && found.industry && "industry", !lead.phone && found.phones[0] && "phone", !lead.email && found.emails[0] && "email", found.summary && "a short description in the notes"].filter(Boolean) : [];

  return (
    <section aria-labelledby="copilot-lookup" className="space-y-3">
      <h3 id="copilot-lookup" className="text-sm font-semibold">
        Company website
      </h3>
      <Button variant="outline" onClick={() => void handleLookup()} disabled={busy || !lead.website}>
        {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Globe className="size-4" aria-hidden />}
        Look up {lead.website || "website"}
      </Button>
      {!lead.website && <p className="text-xs text-muted-foreground">Add this lead&apos;s website to look the company up.</p>}

      {found && (
        <div className="space-y-2 rounded-md border p-3 text-sm">
          <p className="font-medium">{found.title || found.website}</p>
          {found.summary && <p className="text-muted-foreground">{found.summary}</p>}
          <dl className="grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-1 text-xs">
            {found.industry && (<><dt className="text-muted-foreground">Industry</dt><dd>{found.industry}</dd></>)}
            {found.emails.length > 0 && (<><dt className="text-muted-foreground">Email</dt><dd className="break-all">{found.emails.join(", ")}</dd></>)}
            {found.phones.length > 0 && (<><dt className="text-muted-foreground">Phone</dt><dd>{found.phones.join(", ")}</dd></>)}
            {Object.entries(found.socials).map(([name, url]) => (
              <div key={name} className="contents">
                <dt className="capitalize text-muted-foreground">{name}</dt>
                <dd className="break-all">
                  <a href={url} target="_blank" rel="noopener noreferrer nofollow" className="text-indigo-600 underline-offset-2 hover:underline dark:text-indigo-400">
                    {url.replace(/^https:\/\//, "")}
                  </a>
                </dd>
              </div>
            ))}
          </dl>
          {willFill.length > 0 ? (
            <p className="text-xs text-muted-foreground">Applying fills only what is empty: {willFill.join(", ")}.</p>
          ) : (
            <p className="text-xs text-muted-foreground">Nothing new to add. The lead already has these details.</p>
          )}
          <Button size="sm" onClick={() => void handleApply()} disabled={applying || willFill.length === 0} className="bg-indigo-600 text-white hover:bg-indigo-500">
            {applying && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Apply to lead
          </Button>
        </div>
      )}
    </section>
  );
}
