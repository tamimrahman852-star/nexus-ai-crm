"use client";

import { useState } from "react";
import { toast } from "sonner";

import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { formatCurrency } from "@/lib/demo-data";
import { cn } from "@/lib/utils";

/** Stops a click or key press inside an editable cell from also opening the row's drawer. */
const containEvents = { onClick: (event: { stopPropagation: () => void }) => event.stopPropagation(), onKeyDown: (event: { stopPropagation: () => void }) => event.stopPropagation() };

interface InlineSelectProps<T extends string> {
  value: T;
  options: readonly { value: T; label: string }[];
  label: string;
  onChange: (value: T) => Promise<void>;
  className?: string;
}

/** A compact dropdown that saves as soon as a new choice is made. */
export function InlineSelect<T extends string>({ value, options, label, onChange, className }: InlineSelectProps<T>) {
  const [busy, setBusy] = useState(false);

  return (
    <span {...containEvents}>
      <Select
        value={value}
        disabled={busy}
        onValueChange={(next) => {
          setBusy(true);
          onChange(next as T)
            .catch((cause: unknown) => toast.error(cause instanceof Error ? cause.message : "The change could not be saved."))
            .finally(() => setBusy(false));
        }}
      >
        <SelectTrigger aria-label={label} className={cn("h-8 w-full min-w-28 border-transparent bg-transparent px-2 shadow-none hover:border-input", className)}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </span>
  );
}

interface InlineMoneyProps {
  value: number;
  label: string;
  onSave: (value: number) => Promise<void>;
}

/** A deal value that turns into a number field when clicked. Enter saves, Escape cancels. */
export function InlineMoney({ value, label, onSave }: InlineMoneyProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  async function commit() {
    const parsed = Number(draft);
    if (draft.trim() === "" || !Number.isFinite(parsed) || parsed < 0 || parsed > 1_000_000_000) {
      toast.error("Enter a deal value of 0 or more.");
      return;
    }
    setEditing(false);
    if (parsed === value) return;
    setBusy(true);
    try {
      await onSave(parsed);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The value could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  if (editing) {
    return (
      <span {...containEvents}>
        <Input
          autoFocus
          type="number"
          min={0}
          step="any"
          inputMode="decimal"
          aria-label={label}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          // Start with the old value selected, so typing replaces it instead of adding to it.
          onFocus={(event) => event.currentTarget.select()}
          onBlur={() => void commit()}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (event.key === "Enter") void commit();
            if (event.key === "Escape") setEditing(false);
          }}
          className="h-8 w-28 text-right"
        />
      </span>
    );
  }

  return (
    <span {...containEvents}>
      <button
        type="button"
        disabled={busy}
        aria-label={`${label}: ${formatCurrency(value)}. Edit`}
        onClick={() => {
          setDraft(String(value));
          setEditing(true);
        }}
        className="rounded px-1.5 py-1 font-medium tabular-nums outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50"
      >
        {formatCurrency(value)}
      </button>
    </span>
  );
}
