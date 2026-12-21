"use client";

import { Suspense, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { useSearchParams } from "next/navigation";
import { Bot, Loader2, RotateCcw, Send, Sparkles } from "lucide-react";

import { RichText } from "@/components/assistant/rich-text";
import { useCrm } from "@/components/crm/crm-provider";
import { DataGate } from "@/components/crm/data-gate";
import { useI18n } from "@/components/i18n/i18n-provider";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { SUPPORTED_QUESTIONS } from "@/lib/assistant/mock";
import type { MessageKey } from "@/lib/i18n/messages";
import { cn } from "@/lib/utils";

interface Message {
  role: "user" | "assistant";
  content: string;
  provider?: "gemini" | "openai" | "mock";
  toolsUsed?: string[];
  note?: string;
  error?: boolean;
}

const PROVIDER_LABEL = { gemini: "Gemini", openai: "OpenAI", mock: "Built-in assistant" } as const;
const TOOL_LABEL: Record<string, string> = {
  pipeline_summary: "pipeline totals",
  search_leads: "lead search",
  get_lead: "lead details",
  list_tasks: "tasks",
  at_risk_deals: "risk check",
  team_workload: "team workload",
};

export default function AssistantPage() {
  const { t } = useI18n();
  return (
    <div className="mx-auto flex h-[calc(100dvh-9.5rem)] max-w-3xl flex-col gap-4 md:h-[calc(100dvh-10.5rem)]">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("assistant.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("assistant.subtitle")}</p>
      </div>
      <DataGate>
        <Suspense>
          <Chat />
        </Suspense>
      </DataGate>
    </div>
  );
}

function Chat() {
  const { t, locale } = useI18n();
  const { mode, leads, activities, tasks, members } = useCrm();
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const startedWith = useRef<string | null>(null);
  const initialQuestion = useSearchParams().get("q");

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, busy]);

  async function ask(question: string) {
    const trimmed = question.trim();
    if (!trimmed || busy) return;

    const next: Message[] = [...messages, { role: "user", content: trimmed }];
    setMessages(next);
    setInput("");
    setBusy(true);

    try {
      const response = await fetch("/api/ai/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: next.filter((message) => !message.error).slice(-10).map(({ role, content }) => ({ role, content })),
          // The guest demo lives in this browser, so it sends what the assistant needs to read.
          ...(mode === "guest" ? { snapshot: { leads, activities: activities.slice(0, 300), tasks, members } } : {}),
        }),
      });
      const data = (await response.json().catch(() => null)) as { text?: string; provider?: Message["provider"]; toolsUsed?: string[]; note?: string; error?: string } | null;
      if (!response.ok || !data?.text) throw new Error(data?.error ?? "The assistant could not answer. Try again.");
      setMessages([...next, { role: "assistant", content: data.text, provider: data.provider, toolsUsed: data.toolsUsed, note: data.note }]);
    } catch (cause) {
      setMessages([...next, { role: "assistant", content: cause instanceof Error ? cause.message : "The assistant could not answer. Try again.", error: true }]);
    } finally {
      setBusy(false);
    }
  }

  // A question typed into the command palette arrives as ?q= and is asked once.
  useEffect(() => {
    if (initialQuestion && startedWith.current !== initialQuestion) {
      startedWith.current = initialQuestion;
      void ask(initialQuestion);
    }
    // ask is recreated each render; the ref guard makes this run once per question.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialQuestion]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void ask(input);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void ask(input);
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-xl border bg-card">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4" role="log" aria-live="polite" aria-label="Conversation">
        {messages.length === 0 && (
          <div className="flex h-full flex-col items-center justify-center gap-4 py-6 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400">
              <Sparkles className="size-6" aria-hidden />
            </span>
            <div>
              <p className="font-medium">{t("assistant.empty")}</p>
              <p className="mt-1 max-w-md text-sm text-muted-foreground">{t("assistant.emptyHint")}</p>
            </div>
            <div className="flex max-w-xl flex-wrap justify-center gap-2">
              {SUPPORTED_QUESTIONS.map((question, index) => (
                <button
                  key={question}
                  type="button"
                  onClick={() => void ask(question)}
                  className="rounded-full border px-3 py-1.5 text-sm transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-indigo-500"
                >
                  {t(`assistant.q${index + 1}` as MessageKey)}
                </button>
              ))}
            </div>
            {locale === "bn" && <p className="max-w-md text-xs text-muted-foreground">{t("assistant.langNote")}</p>}
          </div>
        )}

        {messages.map((message, index) => (
          <div key={index} className={cn("flex gap-3", message.role === "user" && "justify-end")}>
            {message.role === "assistant" && (
              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-full bg-indigo-600 text-white" aria-hidden>
                <Bot className="size-4" />
              </span>
            )}
            <div className={cn("max-w-[85%] rounded-xl px-3.5 py-2.5", message.role === "user" ? "bg-indigo-600 text-white" : message.error ? "border border-destructive/30 bg-destructive/10" : "bg-muted")}>
              {message.role === "user" ? <p className="whitespace-pre-wrap text-sm">{message.content}</p> : <RichText text={message.content} />}
              {message.role === "assistant" && !message.error && (
                <p className="mt-2 text-xs text-muted-foreground">
                  {message.provider ? PROVIDER_LABEL[message.provider] : ""}
                  {message.toolsUsed && message.toolsUsed.length > 0 ? ` · looked at ${message.toolsUsed.map((tool) => TOOL_LABEL[tool] ?? tool).join(", ")}` : ""}
                  {message.note ? ` · ${message.note}` : ""}
                </p>
              )}
            </div>
          </div>
        ))}

        {busy && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Looking through your pipeline…
          </div>
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={handleSubmit} className="border-t p-3">
        <div className="flex items-end gap-2">
          <label htmlFor="assistant-input" className="sr-only">
            Ask a question
          </label>
          <Textarea
            id="assistant-input"
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={t("assistant.placeholder")}
            maxLength={2000}
            rows={1}
            className="max-h-32 min-h-10 resize-none"
            disabled={busy}
          />
          <Button type="submit" disabled={busy || input.trim() === ""} className="bg-indigo-600 text-white hover:bg-indigo-500" aria-label="Send question">
            <Send className="size-4" aria-hidden />
          </Button>
          {messages.length > 0 && (
            <Button type="button" variant="outline" onClick={() => setMessages([])} disabled={busy} aria-label="Start a new conversation">
              <RotateCcw className="size-4" aria-hidden />
            </Button>
          )}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          Answers come from your own data. When an AI provider is connected, your question and the lead details needed to answer it are sent to that provider. Check important numbers before acting on them.
        </p>
      </form>
    </div>
  );
}
