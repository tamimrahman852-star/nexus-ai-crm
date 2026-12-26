"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { getBrowserClient } from "@/lib/supabase/client";

export function ChatWidgetCard({ workspaceId }: { workspaceId: string }) {
  const [widget, setWidget] = useState<{ public_id: string; enabled: boolean } | null>(null);

  const load = useCallback(async () => {
    const result = await getBrowserClient()?.from("chat_widgets").select("public_id, enabled").eq("workspace_id", workspaceId).maybeSingle();
    setWidget(result?.data ?? null);
  }, [workspaceId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function save(enabled: boolean) {
    const { error } = (await getBrowserClient()?.from("chat_widgets").upsert({ workspace_id: workspaceId, enabled })) ?? {};
    if (error) toast.error("Not saved.");
    await load();
  }

  const code = widget && `<script src="${window.location.origin}/chat-widget.js" data-chat="${widget.public_id}" defer></script>`;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Website live chat</CardTitle>
        <CardDescription>Paste the code into your website. Messages appear in the Inbox; AI answers when Autopilot and replies are on.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {!widget && <Button onClick={() => void save(true)}>Create chat box</Button>}
        {widget && (
          <>
            <label className="flex items-center gap-2"><Switch checked={widget.enabled} onCheckedChange={(v) => void save(v)} />Chat is on</label>
            <pre className="overflow-x-auto rounded-md border p-2 text-xs">{code}</pre>
            <Button size="sm" variant="outline" onClick={() => void navigator.clipboard.writeText(code ?? "").then(() => toast.success("Copied"))}>Copy code</Button>
          </>
        )}
      </CardContent>
    </Card>
  );
}
