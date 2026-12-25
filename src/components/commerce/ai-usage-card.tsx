"use client";

import { useEffect, useState } from "react";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getBrowserClient } from "@/lib/supabase/client";

interface Usage { requests: number; failed: number; input_tokens: number; output_tokens: number; average_ms: number }

export function AiUsageCard({ workspaceId }: { workspaceId: string }) {
  const [usage, setUsage] = useState<Usage | null>(null);

  useEffect(() => {
    void getBrowserClient()?.rpc("ai_usage_summary", { p_ws: workspaceId }).then(({ data }) => setUsage(data as Usage | null));
  }, [workspaceId]);

  if (!usage) return null;
  // Prices differ by model, so the estimate only appears when you set them.
  const inputPrice = Number(process.env.NEXT_PUBLIC_AI_INPUT_USD_PER_MTOK);
  const outputPrice = Number(process.env.NEXT_PUBLIC_AI_OUTPUT_USD_PER_MTOK);
  const cost = inputPrice > 0 && outputPrice > 0 ? (usage.input_tokens * inputPrice + usage.output_tokens * outputPrice) / 1_000_000 : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>AI usage</CardTitle>
        <CardDescription>Last 30 days. Check your AI provider’s billing page for the actual charges.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-5">
          {[["Requests", usage.requests], ["Failed", usage.failed], ["Input tokens", usage.input_tokens], ["Output tokens", usage.output_tokens], ["Average ms", usage.average_ms]].map(([label, value]) => (
            <div key={label}>
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="text-lg font-semibold">{Number(value).toLocaleString()}</dd>
            </div>
          ))}
        </dl>
        {cost !== null && <p className="mt-3 text-sm">Estimated cost: <span className="font-semibold">USD {cost.toFixed(4)}</span></p>}
      </CardContent>
    </Card>
  );
}
