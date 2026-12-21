"use client";

import { useState, type FormEvent } from "react";
import { Bookmark, Check, Plus, X } from "lucide-react";
import { toast } from "sonner";

import { useI18n } from "@/components/i18n/i18n-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { BUILT_IN_VIEWS, loadSavedViews, storeSavedViews, type SavedView } from "@/lib/pipeline-filters";

interface ViewsMenuProps {
  workspaceId: string;
  /** The current filters as a query string, so the active view can be marked and saved. */
  currentParams: string;
  onApply: (params: string) => void;
}

/** Built-in and personal saved views of the pipeline. */
export function ViewsMenu({ workspaceId, currentParams, onApply }: ViewsMenuProps) {
  const { t } = useI18n();
  const [saved, setSaved] = useState<SavedView[]>(() => loadSavedViews(workspaceId));
  const [dialogOpen, setDialogOpen] = useState(false);
  const [name, setName] = useState("");

  const sameParams = (a: string, b: string) => [...new URLSearchParams(a)].sort().join("&") === [...new URLSearchParams(b)].sort().join("&");

  function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    const next = [...saved, { id: `view-${Date.now().toString(36)}`, name: trimmed.slice(0, 60), params: currentParams }];
    if (!storeSavedViews(workspaceId, next)) {
      toast.error("This browser would not let the view be saved. Check that storage is not blocked.");
      return;
    }
    setSaved(next);
    setName("");
    setDialogOpen(false);
    toast.success(`Saved the view "${trimmed}"`);
  }

  function handleRemove(view: SavedView) {
    const next = saved.filter((item) => item.id !== view.id);
    storeSavedViews(workspaceId, next);
    setSaved(next);
    toast.success(`Removed "${view.name}"`);
  }

  const renderItem = (view: SavedView, removable: boolean) => (
    <DropdownMenuItem key={view.id} onSelect={() => onApply(view.params)} className="justify-between gap-3">
      <span className="flex min-w-0 items-center gap-2">
        {sameParams(view.params, currentParams) ? <Check className="size-4 shrink-0" aria-hidden /> : <span className="size-4 shrink-0" />}
        <span className="truncate">{view.name}</span>
      </span>
      {removable && (
        <button
          type="button"
          aria-label={`Remove the view ${view.name}`}
          onClick={(event) => {
            event.stopPropagation();
            handleRemove(view);
          }}
          className="rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
        >
          <X className="size-3.5" aria-hidden />
        </button>
      )}
    </DropdownMenuItem>
  );

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="outline" size="sm">
            <Bookmark className="size-4" aria-hidden />
            {t("pipeline.views")}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72">
          <DropdownMenuLabel>Quick views</DropdownMenuLabel>
          {BUILT_IN_VIEWS.map((view) => renderItem(view, false))}
          {saved.length > 0 && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Your views</DropdownMenuLabel>
              {saved.map((view) => renderItem(view, true))}
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => setDialogOpen(true)}>
            <Plus className="size-4" aria-hidden />
            Save the current view…
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Save this view</DialogTitle>
            <DialogDescription>It keeps your current filters and layout. Saved views stay in this browser.</DialogDescription>
          </DialogHeader>
          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label htmlFor="view-name" className="mb-1.5 block text-sm font-medium">
                Name
              </label>
              <Input id="view-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={60} placeholder="Referral deals over $20k" autoFocus />
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={!name.trim()} className="bg-indigo-600 text-white hover:bg-indigo-500">
                Save view
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}
