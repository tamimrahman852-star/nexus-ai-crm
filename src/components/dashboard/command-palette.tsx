"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Bot, CheckSquare, Columns3, CornerDownLeft, FileText, LayoutDashboard, Moon, Play, Plug, Plus, Search, Sparkles, UserRound, Users, Workflow } from "lucide-react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n/i18n-provider";
import { useCrm } from "@/components/crm/crm-provider";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatCurrency } from "@/lib/demo-data";
import { cn } from "@/lib/utils";

interface Command {
  id: string;
  group: "Actions" | "Go to" | "Leads";
  label: string;
  hint?: string;
  keywords?: string;
  icon: ReactNode;
  run: () => void;
}

/** Every word typed must appear somewhere in the text. Earlier matches rank higher. Returns -1 for no match. */
export function matchScore(text: string, query: string): number {
  const haystack = text.toLowerCase();
  let total = 0;
  for (const token of query.toLowerCase().split(/\s+/).filter(Boolean)) {
    const index = haystack.indexOf(token);
    if (index === -1) return -1;
    total += index;
  }
  return total;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-[18%] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl [&>button]:hidden">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <DialogDescription className="sr-only">Search for a lead, jump to a page, or run an action.</DialogDescription>
        {/* Mounted only while open, so every opening starts with an empty search. */}
        <PaletteBody close={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

function PaletteBody({ close }: { close: () => void }) {
  const router = useRouter();
  const { t } = useI18n();
  const { setTheme, resolvedTheme } = useTheme();
  const { leads, canWrite, runAutomationsNow } = useCrm();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

  const go = (path: string) => () => {
    close();
    router.push(path);
  };

  const commands = useMemo<Command[]>(() => {
    const q = query.trim();
    const actions: Command[] = [];

    // A real question (three or more words, or ending in "?") goes first. A short search such as "north" lists matches first
    // and keeps the assistant as the last choice, so Enter opens what the person was most likely looking for.
    const looksLikeQuestion = q.split(/\s+/).filter(Boolean).length >= 3 || q.endsWith("?");
    const ask: Command | null =
      q.length > 1
        ? { id: "ask", group: "Actions", label: t("palette.ask", { q }), hint: "AI", keywords: "", icon: <Sparkles className="size-4" aria-hidden />, run: go(`/dashboard/assistant?q=${encodeURIComponent(q)}`) }
        : null;
    if (ask && looksLikeQuestion) actions.push(ask);

    if (canWrite) {
      actions.push(
        { id: "new-lead", group: "Actions", label: t("palette.newLead"), keywords: "add create lead company", icon: <Plus className="size-4" aria-hidden />, run: go("/dashboard/pipeline?new=1") },
        { id: "new-task", group: "Actions", label: t("palette.newTask"), keywords: "add create task todo reminder", icon: <CheckSquare className="size-4" aria-hidden />, run: go("/dashboard/tasks") },
        {
          id: "run-rules",
          group: "Actions",
          label: t("palette.runRules"),
          keywords: "automations workflows execute",
          icon: <Play className="size-4" aria-hidden />,
          run: () => {
            close();
            runAutomationsNow()
              .then((fired) => toast.success(fired === 0 ? "Nothing new to do. Every matching lead was already handled." : `Ran ${fired} ${fired === 1 ? "action" : "actions"}.`))
              .catch((cause: unknown) => toast.error(cause instanceof Error ? cause.message : "The rules could not be run."));
          },
        },
      );
    }
    actions.push({
      id: "theme",
      group: "Actions",
      label: resolvedTheme === "dark" ? t("palette.light") : t("palette.dark"),
      keywords: "theme dark light appearance",
      icon: <Moon className="size-4" aria-hidden />,
      run: () => {
        setTheme(resolvedTheme === "dark" ? "light" : "dark");
        close();
      },
    });

    const pages: Command[] = [
      { id: "p-overview", group: "Go to", label: t("nav.overview"), keywords: "dashboard home kpi", icon: <LayoutDashboard className="size-4" aria-hidden />, run: go("/dashboard") },
      { id: "p-assistant", group: "Go to", label: t("nav.assistant"), keywords: "ai ask chat", icon: <Bot className="size-4" aria-hidden />, run: go("/dashboard/assistant") },
      { id: "p-pipeline", group: "Go to", label: t("nav.pipeline"), keywords: "leads deals board kanban table", icon: <Columns3 className="size-4" aria-hidden />, run: go("/dashboard/pipeline") },
      { id: "p-tasks", group: "Go to", label: t("nav.tasks"), keywords: "todo follow ups reminders", icon: <CheckSquare className="size-4" aria-hidden />, run: go("/dashboard/tasks") },
      { id: "p-team", group: "Go to", label: t("nav.team"), keywords: "members invite roles audit", icon: <Users className="size-4" aria-hidden />, run: go("/dashboard/team") },
      { id: "p-integrations", group: "Go to", label: t("nav.integrations"), keywords: "email forms capture webhook resend", icon: <Plug className="size-4" aria-hidden />, run: go("/dashboard/integrations") },
      { id: "p-automations", group: "Go to", label: t("nav.automations"), keywords: "rules workflows", icon: <Workflow className="size-4" aria-hidden />, run: go("/dashboard/automations") },
    ];

    const leadMatches: Command[] = (q
      ? leads
          .map((lead) => ({ lead, score: matchScore(`${lead.company} ${lead.contactName} ${lead.email} ${lead.industry}`, q) }))
          .filter((item) => item.score >= 0)
          .sort((a, b) => a.score - b.score)
      : [...leads].sort((a, b) => new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime()).map((lead) => ({ lead, score: 0 }))
    )
      .slice(0, q ? 8 : 5)
      .map(({ lead }) => ({
        id: `lead-${lead.id}`,
        group: "Leads" as const,
        label: lead.company,
        hint: `${lead.contactName} · ${lead.stage} · ${formatCurrency(lead.dealValue, true)}`,
        icon: <UserRound className="size-4" aria-hidden />,
        run: go(`/dashboard/leads/${lead.id}`),
      }));

    const filtered = (items: Command[]) => (q ? items.filter((item) => item.id === "ask" || matchScore(`${item.label} ${item.keywords ?? ""}`, q) >= 0) : items);
    return [...filtered(actions), ...leadMatches, ...filtered(pages), ...(ask && !looksLikeQuestion ? [ask] : [])];
    // `go` only closes over stable values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, leads, canWrite, resolvedTheme, t]);

  const clamped = Math.min(active, Math.max(0, commands.length - 1));

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${clamped}"]`)?.scrollIntoView({ block: "nearest" });
  }, [clamped]);

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive((clamped + 1) % Math.max(1, commands.length));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((clamped - 1 + commands.length) % Math.max(1, commands.length));
    } else if (event.key === "Home") {
      event.preventDefault();
      setActive(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActive(Math.max(0, commands.length - 1));
    } else if (event.key === "Enter") {
      event.preventDefault();
      commands[clamped]?.run();
    }
  }

  let lastGroup = "";
  return (
    <div>
      <div className="flex items-center gap-2 border-b px-3">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden />
        <input
          autoFocus
          role="combobox"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={commands[clamped] ? `palette-option-${commands[clamped].id}` : undefined}
          aria-label="Search leads, pages, and actions"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={handleKeyDown}
          placeholder={t("palette.placeholder")}
          className="h-12 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        <kbd className="hidden rounded border bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground sm:block">Esc</kbd>
      </div>

      <ul id="palette-list" ref={listRef} role="listbox" aria-label="Results" className="max-h-80 overflow-y-auto p-1.5">
        {commands.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted-foreground">{t("palette.empty")}</li>}
        {commands.map((command, index) => {
          const header = command.group !== lastGroup ? command.group : null;
          lastGroup = command.group;
          return (
            <li key={command.id} role="presentation">
              {header && <p className="px-2.5 pb-1 pt-2 text-xs font-medium text-muted-foreground">{header === "Actions" ? t("palette.actions") : header === "Go to" ? t("palette.goTo") : t("palette.leads")}</p>}
              <div
                id={`palette-option-${command.id}`}
                role="option"
                aria-selected={index === clamped}
                data-index={index}
                onMouseMove={() => setActive(index)}
                onClick={() => command.run()}
                className={cn("flex cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-sm", index === clamped ? "bg-accent text-accent-foreground" : "text-foreground")}
              >
                <span className="text-muted-foreground">{command.icon}</span>
                <span className="min-w-0 flex-1 truncate">{command.label}</span>
                {command.hint && <span className="hidden shrink-0 truncate text-xs text-muted-foreground sm:block sm:max-w-56">{command.hint}</span>}
                {index === clamped && <CornerDownLeft className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />}
              </div>
            </li>
          );
        })}
      </ul>

      <p className="flex items-center gap-1.5 border-t px-3 py-2 text-xs text-muted-foreground">
        <FileText className="size-3.5" aria-hidden />
        {t("palette.hint")}
      </p>
    </div>
  );
}
