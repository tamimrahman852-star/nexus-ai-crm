"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getBrowserClient } from "@/lib/supabase/client";

export function EmailInboxCard({ workspaceId }: { workspaceId: string }) {
  const [local, setLocal] = useState<string | null>(null);
  const domain = process.env.NEXT_PUBLIC_INBOUND_EMAIL_DOMAIN;

  const load = useCallback(async () => {
    const result = await getBrowserClient()?.from("email_inboxes").select("local").eq("workspace_id", workspaceId).maybeSingle();
    setLocal(result?.data?.local ?? null);
  }, [workspaceId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function create() {
    const { error } = (await getBrowserClient()?.from("email_inboxes").insert({ workspace_id: workspaceId })) ?? {};
    if (error) toast.error("The address was not created.");
    await load();
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Email inbox</CardTitle>
        <CardDescription>Forward your support email to this address. Messages appear in the Inbox, and a reply is sent only after you approve it.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        {!domain && <p className="text-muted-foreground">Receiving email is not set up on this site yet.</p>}
        {domain && !local && <Button onClick={() => void create()}>Create my address</Button>}
        {domain && local && <p className="break-all"><code>{local}@{domain}</code></p>}
      </CardContent>
    </Card>
  );
}
