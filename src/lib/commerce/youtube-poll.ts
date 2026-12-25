import "server-only";

import { handleIncoming } from "@/lib/commerce/social";
import { channelToken, youtube } from "@/lib/commerce/youtube";
import type { createAdminClient } from "@/lib/supabase/admin";

interface Threads { items?: { snippet: { topLevelComment: { id: string; snippet: { textOriginal: string; publishedAt: string; authorChannelId?: { value: string } } } } }[] }

/** YouTube sends no webhooks, so new comments are looked up on the schedule. At most 3 are handled per channel per run. */
export async function pollYouTube(db: NonNullable<ReturnType<typeof createAdminClient>>) {
  const { data: channels } = await db.from("social_pages").select("page_id, workspace_id, since").eq("platform", "youtube").limit(10);
  for (const channel of channels ?? []) {
    try {
      const token = await channelToken(db, channel.workspace_id, channel.page_id);
      const data = await youtube<Threads>(token, `commentThreads?part=snippet&order=time&maxResults=20&allThreadsRelatedToChannelId=${encodeURIComponent(channel.page_id)}`);
      let handled = 0;
      for (const thread of data.items ?? []) {
        const { id, snippet } = thread.snippet.topLevelComment;
        if (handled >= 3 || snippet.authorChannelId?.value === channel.page_id || Date.parse(snippet.publishedAt) < Date.parse(channel.since)) continue;
        const result = await handleIncoming(db, channel.workspace_id, { id, kind: "yt_comment", pageId: channel.page_id, target: id, message: snippet.textOriginal });
        if (result.action !== "ignored") handled += 1;
      }
    } catch {
      // One broken channel must not stop the others; it is retried on the next run.
    }
  }
}
