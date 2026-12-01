import { redirect } from "next/navigation";

import { CrmProvider } from "@/components/crm/crm-provider";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { getSession } from "@/lib/auth/session";
import { GUEST_USER_ID } from "@/lib/demo-data";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");

  if (session.mode === "guest") {
    return (
      <CrmProvider mode="guest" ownerName={session.name} userId={GUEST_USER_ID} workspaceId="guest" role="owner">
        <DashboardShell mode="guest" userName={session.name} userEmail="" workspaces={[]} workspaceId="guest">
          {children}
        </DashboardShell>
      </CrmProvider>
    );
  }

  return (
    // The key resets all client state when the person switches workspace.
    <CrmProvider key={session.workspaceId} mode="user" ownerName={session.name} userId={session.id} workspaceId={session.workspaceId} role={session.role}>
      <DashboardShell mode="user" userName={session.name} userEmail={session.email} workspaces={session.workspaces} workspaceId={session.workspaceId}>
        {children}
      </DashboardShell>
    </CrmProvider>
  );
}
