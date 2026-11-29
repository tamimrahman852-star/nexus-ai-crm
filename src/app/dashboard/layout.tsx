import { redirect } from "next/navigation";

import { CrmProvider } from "@/components/crm/crm-provider";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { getSession } from "@/lib/auth/session";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  if (!session) redirect("/login");

  return (
    <CrmProvider mode={session.mode} ownerName={session.name}>
      <DashboardShell
        mode={session.mode}
        userName={session.name}
        userEmail={session.mode === "user" ? session.email : ""}
      >
        {children}
      </DashboardShell>
    </CrmProvider>
  );
}
