"use client";

import { useCallback } from "react";
import { toast } from "sonner";

import { useCrm } from "@/components/crm/crm-provider";

/**
 * Deletes leads and offers a ten-second Undo. Undo puts the leads back, but not their activity history,
 * and the toast says so. Throws when nothing could be deleted, so a confirmation dialog can show why.
 */
export function useDeleteWithUndo() {
  const { bulkDelete, restoreLeads } = useCrm();

  return useCallback(
    async (ids: string[]) => {
      const result = await bulkDelete(ids);
      if (result.done === 0 && result.failed > 0) {
        throw new Error(result.firstError ?? "The lead could not be deleted.");
      }

      if (result.done > 0) {
        const label = result.done === 1 ? `${result.removed[0].company} deleted` : `${result.done} leads deleted`;
        toast(label, {
          duration: 10_000,
          action: {
            label: "Undo",
            onClick: () => {
              restoreLeads(result.removed)
                .then((count) => toast.success(`Restored ${count} ${count === 1 ? "lead" : "leads"}. Activity history is not restored.`))
                .catch((cause: unknown) => toast.error(cause instanceof Error ? cause.message : "The leads could not be restored."));
            },
          },
        });
      }
      if (result.failed > 0) toast.error(`${result.failed} could not be deleted. ${result.firstError ?? ""}`.trim());
      return result;
    },
    [bulkDelete, restoreLeads],
  );
}
