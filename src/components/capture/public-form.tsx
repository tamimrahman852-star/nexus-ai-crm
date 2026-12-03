"use client";

import { useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

interface PublicFormProps {
  formKey: string;
  title: string;
  /** Shown after a successful submission made without JavaScript (the page reloads with ?sent=1). */
  startSent: boolean;
  initialError: string | null;
}

export function PublicForm({ formKey, title, startSent, initialError }: PublicFormProps) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [company, setCompany] = useState("");
  const [message, setMessage] = useState("");
  const [trap, setTrap] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(initialError);
  const [doneMessage, setDoneMessage] = useState<string | null>(startSent ? "Thanks! We will be in touch shortly." : null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!name.trim() && !email.trim()) {
      setError("Please enter your name or email address.");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(`/api/capture/${formKey}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, phone, company, message, _gotcha: trap }),
      });
      const data = (await response.json().catch(() => null)) as { ok?: boolean; message?: string } | null;
      if (response.ok && data?.ok) {
        setDoneMessage(data.message ?? "Thanks! We will be in touch shortly.");
      } else {
        setError(data?.message ?? "Something went wrong. Please try again.");
      }
    } catch {
      setError("We could not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  if (doneMessage) {
    return (
      <div role="status" className="rounded-xl border bg-card p-8 text-center">
        <h1 className="text-xl font-semibold tracking-tight">Thank you</h1>
        <p className="mt-2 text-sm text-muted-foreground">{doneMessage}</p>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} action={`/api/capture/${formKey}`} method="post" className="space-y-4 rounded-xl border bg-card p-6 sm:p-8">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>

      <div>
        <label htmlFor="pf-name" className="mb-1.5 block text-sm font-medium">
          Name
        </label>
        <Input id="pf-name" name="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={200} />
      </div>
      <div>
        <label htmlFor="pf-email" className="mb-1.5 block text-sm font-medium">
          Email
        </label>
        <Input id="pf-email" name="email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={320} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="pf-phone" className="mb-1.5 block text-sm font-medium">
            Phone <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <Input id="pf-phone" name="phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" maxLength={60} />
        </div>
        <div>
          <label htmlFor="pf-company" className="mb-1.5 block text-sm font-medium">
            Company <span className="font-normal text-muted-foreground">(optional)</span>
          </label>
          <Input id="pf-company" name="company" value={company} onChange={(e) => setCompany(e.target.value)} autoComplete="organization" maxLength={200} />
        </div>
      </div>
      <div>
        <label htmlFor="pf-message" className="mb-1.5 block text-sm font-medium">
          How can we help? <span className="font-normal text-muted-foreground">(optional)</span>
        </label>
        <Textarea id="pf-message" name="message" value={message} onChange={(e) => setMessage(e.target.value)} maxLength={2000} className="min-h-24" />
      </div>

      {/* Real visitors never see this field. Bots fill it in and are ignored. */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label htmlFor="pf-trap">Leave this field empty</label>
        <input id="pf-trap" name="_gotcha" value={trap} onChange={(e) => setTrap(e.target.value)} tabIndex={-1} autoComplete="off" />
      </div>

      {error && (
        <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm">
          {error}
        </p>
      )}

      <Button type="submit" disabled={busy} className="w-full bg-indigo-600 text-white hover:bg-indigo-500">
        {busy && <Loader2 className="size-4 animate-spin" aria-hidden />}
        Send
      </Button>
    </form>
  );
}
