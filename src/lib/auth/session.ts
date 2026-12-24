import { cookies } from "next/headers";

import { GUEST_COOKIE, WORKSPACE_COOKIE } from "@/lib/auth/constants";
import { getSupabaseConfig } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";
import type { WorkspaceRole, WorkspaceSummary } from "@/types/crm";

export type AppSession =
  | {
      mode: "user";
      id: string;
      email: string;
      name: string;
      workspaces: WorkspaceSummary[];
      workspaceId: string;
      role: WorkspaceRole;
    }
  | { mode: "guest"; name: string };

interface MembershipRow {
  role: WorkspaceRole;
  workspace: { id: string; name: string } | { id: string; name: string }[] | null;
}

function toSummaries(rows: MembershipRow[]): WorkspaceSummary[] {
  return rows.flatMap((row) => {
    const workspace = Array.isArray(row.workspace) ? row.workspace[0] : row.workspace;
    return workspace ? [{ id: workspace.id, name: workspace.name, role: row.role }] : [];
  });
}

/** Resolves who is using the app: a signed-in user, a guest visitor, or nobody. */
export async function getSession(): Promise<AppSession | null> {
  if (getSupabaseConfig()) {
    try {
      const supabase = await createClient();
      const { data } = await supabase.auth.getUser();
      const user = data.user;
      if (user) {
        const loadWorkspaces = async () => {
          const { data: rows } = await supabase
            .from("workspace_members")
            .select("role, workspace:workspaces(id, name)")
            .eq("user_id", user.id)
            .order("created_at");
          return toSummaries((rows ?? []) as unknown as MembershipRow[]);
        };

        let workspaces = await loadWorkspaces();
        if (workspaces.length === 0) {
          // Older accounts, or a database where the sign-up trigger could not be installed.
          await supabase.rpc("ensure_personal_workspace");
          workspaces = await loadWorkspaces();
        }

        if (workspaces.length > 0) {
          const remembered = (await cookies()).get(WORKSPACE_COOKIE)?.value;
          const active = workspaces.find((workspace) => workspace.id === remembered) ?? workspaces[0];
          const metadataName = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name.trim() : "";
          const email = user.email ?? "";
          return {
            mode: "user",
            id: user.id,
            email,
            name: metadataName || email.split("@")[0] || "there",
            workspaces,
            workspaceId: active.id,
            role: active.role,
          };
        }
        // A signed-in account never falls back to the guest demo and its sample data.
        return null;
      }
    } catch {
      // Treat an unreachable auth service as signed out.
    }
  }

  const cookieStore = await cookies();
  if (cookieStore.get(GUEST_COOKIE)?.value === "1") return { mode: "guest", name: "Guest visitor" };
  return null;
}
