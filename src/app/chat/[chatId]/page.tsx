"use client";

import { use, useCallback, useEffect, useState, type FormEvent } from "react";

interface Message { id: string; message: string; reply: string | null }

/** Kept in the visitor's browser so the conversation survives a reload. */
function visitorId() {
  try {
    const saved = localStorage.getItem("nexus-chat-visitor");
    if (saved) return saved;
    const made = crypto.randomUUID();
    localStorage.setItem("nexus-chat-visitor", made);
    return made;
  } catch {
    return crypto.randomUUID();
  }
}

export default function ChatPage({ params }: { params: Promise<{ chatId: string }> }) {
  const { chatId } = use(params);
  const [visitor, setVisitor] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setVisitor(visitorId());
  }, []);

  const load = useCallback(async () => {
    if (!visitor) return;
    const response = await fetch(`/api/chat/${chatId}?visitor=${visitor}`).catch(() => null);
    const data = await response?.json().catch(() => null);
    if (response?.ok) setMessages(data.messages);
    else setError(data?.error ?? "Chat is not available.");
  }, [chatId, visitor]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
    const timer = setInterval(() => { if (!document.hidden) void load(); }, 6000);
    return () => clearInterval(timer);
  }, [load]);

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const message = String(new FormData(element).get("message"));
    setBusy(true);
    setError("");
    const response = await fetch(`/api/chat/${chatId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ visitor, message }) }).catch(() => null);
    if (response?.ok) element.reset();
    else setError((await response?.json().catch(() => null))?.error ?? "The message was not sent.");
    await load();
    setBusy(false);
  }

  return (
    <main className="flex h-dvh flex-col gap-2 bg-background p-3 text-sm">
      <p className="text-muted-foreground">Ask us anything. Replies may be written by AI. Please do not share passwords or card numbers.</p>
      <div className="flex-1 space-y-2 overflow-y-auto" aria-live="polite">
        {messages.map((m) => (
          <div key={m.id} className="space-y-1">
            <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-indigo-600 px-3 py-2 text-white">{m.message}</p>
            <p className="w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-lg bg-muted px-3 py-2">{m.reply ?? "Our team will reply here."}</p>
          </div>
        ))}
      </div>
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <form onSubmit={send} className="flex gap-2">
        <input name="message" required maxLength={1000} autoComplete="off" placeholder="Your message" aria-label="Your message" className="min-w-0 flex-1 rounded-md border bg-background px-3 py-2" />
        <button type="submit" disabled={busy || !visitor} className="rounded-md bg-indigo-600 px-4 py-2 font-medium text-white disabled:opacity-50">{busy ? "…" : "Send"}</button>
      </form>
    </main>
  );
}
