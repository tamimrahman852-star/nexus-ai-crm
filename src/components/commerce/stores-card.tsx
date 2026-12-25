"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { RESOURCES } from "@/lib/commerce/resources";
import { getBrowserClient } from "@/lib/supabase/client";

interface Store { id: string; name: string; status: string; last_synced_at: string | null; last_error: string | null }

async function call(payload: object) {
  const response = await fetch("/api/stores/woocommerce", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "Something went wrong.");
  return data;
}

export function StoresCard({ workspaceId }: { workspaceId: string }) {
  const [stores, setStores] = useState<Store[]>([]);
  const [logs, setLogs] = useState<{ id: string; ok: boolean; message: string; created_at: string }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [hook, setHook] = useState<{ id: string; url: string; secret: string } | null>(null);

  const load = useCallback(async () => {
    const { data } = (await getBrowserClient()?.from("stores").select("id, name, status, last_synced_at, last_error").eq("workspace_id", workspaceId).eq("platform", "woocommerce").order("created_at")) ?? {};
    setStores(data ?? []);
    const entries = await getBrowserClient()?.from("sync_logs").select("id, ok, message, created_at").eq("workspace_id", workspaceId).order("created_at", { ascending: false }).limit(5);
    setLogs(entries?.data ?? []);
  }, [workspaceId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function run(label: string, task: () => Promise<void>) {
    setBusy(label);
    try {
      await task();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Something went wrong.");
    } finally {
      setBusy(null);
      await load();
    }
  }

  async function sync(storeId: string) {
    let total = 0;
    for (const resource of RESOURCES) {
      for (let page = 1, done = false; !done; page += 1) {
        setBusy(`Syncing ${resource}, page ${page}…`);
        const result = await call({ action: "sync", storeId, resource, page });
        total += result.count;
        done = result.done;
      }
    }
    toast.success(`Synced ${total} records`);
  }

  function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const values = Object.fromEntries(new FormData(element));
    void run("Connecting…", async () => {
      const { storeId } = await call({ action: "connect", ...values });
      element.reset();
      await sync(storeId);
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>WooCommerce</CardTitle>
        <CardDescription>Import products, customers, orders, reviews and coupons. Create a Read key in WooCommerce → Settings → Advanced → REST API.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {stores.map((store) => (
          <div key={store.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3 text-sm">
            <div className="min-w-0">
              <p className="font-medium">{store.name}</p>
              <p className="text-muted-foreground">{store.status}{store.last_synced_at && ` · last sync ${new Date(store.last_synced_at).toLocaleString()}`}</p>
              {store.last_error && <p className="text-destructive">{store.last_error}</p>}
            </div>
            {store.status !== "disconnected" && (
              <div className="flex gap-2">
                <Button variant="outline" disabled={!!busy} onClick={() => void run("Syncing…", () => sync(store.id))}>Sync now</Button>
                <Button variant="ghost" disabled={!!busy} onClick={() => void run("Loading…", async () => setHook({ id: store.id, ...(await call({ action: "webhook", storeId: store.id })) }))}>Webhook</Button>
                <Button variant="ghost" disabled={!!busy} onClick={() => void run("Disconnecting…", async () => { await call({ action: "disconnect", storeId: store.id }); })}>Disconnect</Button>
              </div>
            )}
          </div>
        ))}
        {hook && (
          <div className="space-y-1 rounded-md border p-3 text-sm">
            <p>In WooCommerce → Settings → Advanced → Webhooks, add one webhook per topic (order, product and customer: created, updated, deleted). For instant reviews also add one with topic Action and action event comment_post:</p>
            <p className="break-all">Delivery URL: <code>{hook.url}</code></p>
            <p className="break-all">Secret: <code>{hook.secret}</code></p>
          </div>
        )}
        {logs.length > 0 && (
          <ul className="space-y-1 text-sm">
            {logs.map((entry) => (
              <li key={entry.id} className={entry.ok ? "text-muted-foreground" : "text-destructive"}>{new Date(entry.created_at).toLocaleString()} · {entry.message}</li>
            ))}
          </ul>
        )}
        <form onSubmit={connect} className="grid gap-2">
          <Input name="url" type="url" required placeholder="https://yourstore.com" aria-label="Store address" />
          <Input name="key" required placeholder="Consumer key (ck_…)" aria-label="Consumer key" autoComplete="off" />
          <Input name="secret" type="password" required placeholder="Consumer secret (cs_…)" aria-label="Consumer secret" autoComplete="off" />
          <Button type="submit" disabled={!!busy}>Connect store</Button>
        </form>
        {busy && <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" aria-hidden />{busy}</p>}
      </CardContent>
    </Card>
  );
}
