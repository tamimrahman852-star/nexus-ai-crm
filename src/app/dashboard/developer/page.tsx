"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { API_RESOURCES } from "@/lib/commerce/api-resources";

interface Data {
  keys: { id: string; name: string; prefix: string; last_used_at: string | null }[];
  webhooks: { id: string; url: string }[];
  deliveries: { id: string; event: string; attempts: number; delivered_at: string | null; last_error: string | null }[];
}

export default function DeveloperPage() {
  const { mode, isAdmin } = useCrm();
  const [data, setData] = useState<Data | null>(null);
  const [secret, setSecret] = useState("");
  const allowed = mode === "user" && isAdmin;

  const load = useCallback(async () => {
    if (!allowed) return;
    const response = await fetch("/api/developer").catch(() => null);
    const body = await response?.json().catch(() => null);
    if (response?.ok) setData(body);
    else toast.error(body?.error ?? "Could not be loaded.");
  }, [allowed]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function send(body: object) {
    const response = await fetch("/api/developer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const result = await response?.json().catch(() => null);
    if (!response?.ok) return void toast.error(result?.error ?? "Something went wrong.");
    setSecret(result.secret ?? "");
    await load();
  }

  function submit(event: FormEvent<HTMLFormElement>, action: string) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    event.currentTarget.reset();
    void send({ action, ...values });
  }

  if (!allowed) return <p className="text-sm text-muted-foreground">API keys are for owners and admins of a real account.</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">API and webhooks</h1>
      {secret && <p role="alert" className="break-all rounded-md border p-3 text-sm">Copy this now, it is shown only once: <code>{secret}</code></p>}

      <Card>
        <CardHeader><CardTitle>API keys (read only)</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <form className="flex gap-2" onSubmit={(e) => submit(e, "createKey")}>
            <Input name="name" required maxLength={60} placeholder="Key name" />
            <Button type="submit">Create</Button>
          </form>
          {data?.keys.map((k) => (
            <div key={k.id} className="flex items-center justify-between gap-2 rounded-md border p-2">
              <span className="min-w-0">{k.name} · <code>{k.prefix}…</code><span className="block text-muted-foreground">{k.last_used_at ? `Last used ${new Date(k.last_used_at).toLocaleString()}` : "Never used"}</span></span>
              <Button size="sm" variant="ghost" onClick={() => void send({ action: "revokeKey", id: k.id })}>Revoke</Button>
            </div>
          ))}
          <p className="break-words">Call <code>GET /api/v1/&#123;resource&#125;?limit=50&amp;offset=0</code> with <code>Authorization: Bearer &lt;key&gt;</code>. Resources: {Object.keys(API_RESOURCES).join(", ")}. Up to 100 rows per call and 60 calls a minute. Errors: 401 bad key, 404 unknown resource, 429 too many calls.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Webhooks</CardTitle></CardHeader>
        <CardContent className="space-y-3 text-sm">
          <form className="flex gap-2" onSubmit={(e) => submit(e, "createWebhook")}>
            <Input name="url" type="url" required placeholder="https://yoursite.com/hook" />
            <Button type="submit">Add</Button>
          </form>
          {data?.webhooks.map((w) => (
            <div key={w.id} className="flex items-center justify-between gap-2 rounded-md border p-2">
              <span className="min-w-0 break-all">{w.url}</span>
              <Button size="sm" variant="ghost" onClick={() => void send({ action: "deleteWebhook", id: w.id })}>Delete</Button>
            </div>
          ))}
          <p>Events: order.created, review.created, ticket.created. Check the <code>X-Nexus-Signature</code> header: HMAC-SHA256 of the body with your secret.</p>
          {data?.deliveries.map((d) => <p key={d.id} className="text-muted-foreground">{d.event}: {d.delivered_at ? "delivered" : d.last_error ? `failed (${d.attempts}/5) ${d.last_error}` : "waiting"}</p>)}
        </CardContent>
      </Card>
    </div>
  );
}
