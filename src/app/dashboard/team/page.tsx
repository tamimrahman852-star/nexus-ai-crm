"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, Copy, Loader2, LogOut, Plus, RefreshCw, Trash2 } from "lucide-react";

import { useCrm } from "@/components/crm/crm-provider";
import { DataGate } from "@/components/crm/data-gate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { WORKSPACE_COOKIE, WORKSPACE_COOKIE_MAX_AGE_SECONDS } from "@/lib/auth/constants";
import { timeAgo } from "@/lib/demo-data";
import { getBrowserClient } from "@/lib/supabase/client";
import type { AssignableRole, AuditEntry, Invite, Member, WorkspaceRole, WorkspaceSummary } from "@/types/crm";

const ROLE_LABEL: Record<WorkspaceRole, string> = { owner: "Owner", admin: "Admin", sales: "Sales", viewer: "Viewer" };
const ROLE_HELP: Record<WorkspaceRole, string> = {
  owner: "Full control, including deleting the workspace",
  admin: "Manage members, rules, and invites; see the audit log",
  sales: "Create and edit leads, tasks, and notes; run automations",
  viewer: "Read-only access",
};

function setWorkspaceCookie(id: string) {
  document.cookie = `${WORKSPACE_COOKIE}=${id}; Max-Age=${WORKSPACE_COOKIE_MAX_AGE_SECONDS}; Path=/; SameSite=Lax`;
}

export default function TeamPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Team</h1>
        <p className="text-sm text-muted-foreground">Invite teammates, choose what each person can do, and review what changed.</p>
      </div>
      <DataGate>
        <TeamContent />
      </DataGate>
    </div>
  );
}

function TeamContent() {
  const router = useRouter();
  const { mode, userId, workspaceId, role, isAdmin, members, now, loadAdminData, createInvite, revokeInvite, setMemberRole, removeMember, renameWorkspace } = useCrm();
  const isGuest = mode === "guest";

  const [workspaces, setWorkspaces] = useState<WorkspaceSummary[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);

  const [renameValue, setRenameValue] = useState<string | null>(null);
  const [newWorkspace, setNewWorkspace] = useState("");
  const [creatingWorkspace, setCreatingWorkspace] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<AssignableRole>("sales");
  const [inviting, setInviting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // The workspaces this person belongs to, for the switcher and the rename field.
  useEffect(() => {
    if (isGuest) return;
    const client = getBrowserClient();
    if (!client) return;
    let cancelled = false;
    client
      .from("workspace_members")
      .select("role, workspace:workspaces(id, name)")
      .eq("user_id", userId)
      .order("created_at")
      .then(({ data }) => {
        if (cancelled || !data) return;
        const list = (data as unknown as { role: WorkspaceRole; workspace: { id: string; name: string } | { id: string; name: string }[] | null }[]).flatMap((row) => {
          const workspace = Array.isArray(row.workspace) ? row.workspace[0] : row.workspace;
          return workspace ? [{ id: workspace.id, name: workspace.name, role: row.role }] : [];
        });
        setWorkspaces(list);
      });
    return () => {
      cancelled = true;
    };
  }, [isGuest, userId]);

  const refreshAdminData = useCallback(async () => {
    setAdminLoading(true);
    try {
      const data = await loadAdminData();
      setInvites(data.invites);
      setAudit(data.audit);
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Could not load invites and the audit log.");
    } finally {
      setAdminLoading(false);
    }
  }, [loadAdminData]);

  useEffect(() => {
    if (isGuest || !isAdmin) return;
    let cancelled = false;
    loadAdminData()
      .then((data) => {
        if (cancelled) return;
        setInvites(data.invites);
        setAudit(data.audit);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isGuest, isAdmin, loadAdminData]);

  const currentWorkspace = workspaces.find((item) => item.id === workspaceId);
  const nameShown = renameValue ?? currentWorkspace?.name ?? "";

  // What each role may do to another member. The database enforces the same rules.
  function rolesICanGive(): AssignableRole[] {
    if (role === "owner") return ["admin", "sales", "viewer"];
    if (role === "admin") return ["sales", "viewer"];
    return [];
  }
  const canChangeRoleOf = (member: Member) =>
    !isGuest && member.role !== "owner" && member.userId !== userId && (role === "owner" || (role === "admin" && member.role !== "admin"));
  const canRemove = (member: Member) =>
    !isGuest && member.role !== "owner" && (member.userId === userId || role === "owner" || (role === "admin" && member.role !== "admin"));

  async function handleRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (renameValue === null) return;
    try {
      await renameWorkspace(renameValue);
      toast.success("Workspace renamed");
      setRenameValue(null);
      setWorkspaces((current) => current.map((item) => (item.id === workspaceId ? { ...item, name: renameValue.trim() } : item)));
      router.refresh();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The workspace could not be renamed.");
    }
  }

  async function handleCreateWorkspace(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const client = getBrowserClient();
    const name = newWorkspace.trim();
    if (!client || !name) return;
    setCreatingWorkspace(true);
    try {
      const { data, error } = await client.rpc("create_workspace", { p_name: name });
      if (error || typeof data !== "string") throw new Error(error?.message ?? "The workspace could not be created.");
      setWorkspaceCookie(data);
      toast.success(`Created ${name}`);
      setNewWorkspace("");
      router.push("/dashboard");
      router.refresh();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The workspace could not be created.");
    } finally {
      setCreatingWorkspace(false);
    }
  }

  function switchTo(id: string) {
    setWorkspaceCookie(id);
    router.push("/dashboard");
    router.refresh();
  }

  async function handleRoleChange(member: Member, next: AssignableRole) {
    try {
      await setMemberRole(member.userId, next);
      toast.success(`${member.name} is now ${ROLE_LABEL[next]}`);
      void refreshAdminData();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The role could not be changed.");
    }
  }

  async function handleRemove(member: Member) {
    const leaving = member.userId === userId;
    if (!window.confirm(leaving ? "Leave this workspace? You will lose access to its data." : `Remove ${member.name} from this workspace?`)) return;
    try {
      await removeMember(member.userId);
      if (leaving) {
        toast.success("You left the workspace");
        document.cookie = `${WORKSPACE_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
        router.push("/dashboard");
        router.refresh();
        return;
      }
      toast.success(`${member.name} was removed`);
      void refreshAdminData();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The member could not be removed.");
    }
  }

  async function handleInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const email = inviteEmail.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      toast.error("Enter a valid email address.");
      return;
    }
    setInviting(true);
    try {
      const invite = await createInvite(email, inviteRole);
      setInviteEmail("");
      setInvites((current) => [invite, ...current]);
      await copyLink(invite);
      void refreshAdminData();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The invite could not be created.");
    } finally {
      setInviting(false);
    }
  }

  async function copyLink(invite: Invite) {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/invite/${invite.token}`);
      setCopiedId(invite.id);
      toast.success("Invite link copied. Send it to " + invite.email);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      toast.error("Copy failed. Select the link and copy it manually.");
    }
  }

  async function handleRevoke(invite: Invite) {
    try {
      await revokeInvite(invite.id);
      setInvites((current) => current.filter((item) => item.id !== invite.id));
      toast.success("Invite revoked");
      void refreshAdminData();
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "The invite could not be revoked.");
    }
  }

  return (
    <div className="space-y-6">
      {isGuest && (
        <p role="status" className="rounded-md border border-indigo-500/30 bg-indigo-500/10 p-3 text-sm">
          This is a sample team. <a href="/signup" className="font-medium underline underline-offset-2">Create a free account</a> to invite real teammates, set roles, and see an audit log.
        </p>
      )}

      {!isGuest && (
        <Card>
          <CardHeader>
            <CardTitle>Workspace</CardTitle>
            <CardDescription>You are {role === "admin" ? "an" : "a"} {ROLE_LABEL[role].toLowerCase()} here. {ROLE_HELP[role]}.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <form onSubmit={handleRename} className="flex max-w-md gap-2">
              <div className="flex-1">
                <label htmlFor="ws-name" className="sr-only">
                  Workspace name
                </label>
                <Input id="ws-name" value={nameShown} onChange={(event) => setRenameValue(event.target.value)} maxLength={80} disabled={!isAdmin} />
              </div>
              {isAdmin && (
                <Button type="submit" variant="outline" disabled={renameValue === null || renameValue.trim() === "" || renameValue.trim() === currentWorkspace?.name}>
                  Rename
                </Button>
              )}
            </form>

            {workspaces.length > 1 && (
              <div>
                <p className="mb-2 text-sm font-medium">Your workspaces</p>
                <ul className="divide-y rounded-md border">
                  {workspaces.map((item) => (
                    <li key={item.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                      <span className="min-w-0 truncate">
                        {item.name} <span className="text-muted-foreground">({ROLE_LABEL[item.role]})</span>
                      </span>
                      {item.id === workspaceId ? (
                        <Badge variant="secondary">Current</Badge>
                      ) : (
                        <Button variant="outline" size="sm" onClick={() => switchTo(item.id)}>
                          Switch
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <form onSubmit={handleCreateWorkspace} className="flex max-w-md gap-2">
              <div className="flex-1">
                <label htmlFor="new-ws" className="sr-only">
                  New workspace name
                </label>
                <Input id="new-ws" value={newWorkspace} onChange={(event) => setNewWorkspace(event.target.value)} maxLength={80} placeholder="Create another workspace, such as a client name" />
              </div>
              <Button type="submit" variant="outline" disabled={creatingWorkspace || newWorkspace.trim() === ""}>
                {creatingWorkspace ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Plus className="size-4" aria-hidden />}
                Create
              </Button>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Members ({members.length})</CardTitle>
          <CardDescription>Everyone in this workspace sees the same leads, tasks, and pipeline.</CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="divide-y">
            {members.map((member) => {
              const you = member.userId === userId;
              return (
                <li key={member.userId} className="flex flex-wrap items-center gap-3 py-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-indigo-600 text-xs font-medium text-white" aria-hidden>
                    {member.name
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((part) => part.charAt(0).toUpperCase())
                      .join("")}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {member.name}
                      {you && <span className="font-normal text-muted-foreground"> (you)</span>}
                    </p>
                    <p className="truncate text-xs text-muted-foreground">{member.email}</p>
                  </div>
                  {canChangeRoleOf(member) ? (
                    <Select value={member.role} onValueChange={(value) => void handleRoleChange(member, value as AssignableRole)}>
                      <SelectTrigger className="h-8 w-32" aria-label={`Role for ${member.name}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {rolesICanGive().map((option) => (
                          <SelectItem key={option} value={option}>
                            {ROLE_LABEL[option]}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : (
                    <Badge variant="secondary">{ROLE_LABEL[member.role]}</Badge>
                  )}
                  {canRemove(member) && (
                    <Button variant="ghost" size="sm" onClick={() => void handleRemove(member)} aria-label={you ? "Leave workspace" : `Remove ${member.name}`}>
                      {you ? <LogOut className="size-4" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
                      {you ? "Leave" : "Remove"}
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      {!isGuest && isAdmin && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Invite teammates</CardTitle>
              <CardDescription>
                Email delivery is not set up yet, so copy the link and send it yourself. Each link works once, only for the invited email address, and expires after 7 days.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <form onSubmit={handleInvite} className="grid gap-3 sm:grid-cols-[1fr_9rem_auto] sm:items-end">
                <div>
                  <label htmlFor="invite-email" className="mb-1.5 block text-sm font-medium">
                    Email
                  </label>
                  <Input id="invite-email" type="email" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="teammate@company.com" />
                </div>
                <div>
                  <label htmlFor="invite-role" className="mb-1.5 block text-sm font-medium">
                    Role
                  </label>
                  <Select value={inviteRole} onValueChange={(value) => setInviteRole(value as AssignableRole)}>
                    <SelectTrigger id="invite-role" className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {rolesICanGive().map((option) => (
                        <SelectItem key={option} value={option}>
                          {ROLE_LABEL[option]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <Button type="submit" disabled={inviting} className="bg-indigo-600 text-white hover:bg-indigo-500">
                  {inviting && <Loader2 className="size-4 animate-spin" aria-hidden />}
                  Create invite link
                </Button>
              </form>
              <p className="text-xs text-muted-foreground">{ROLE_HELP[inviteRole]}.</p>

              {invites.length > 0 && (
                <ul className="divide-y rounded-md border">
                  {invites.map((invite) => (
                    <li key={invite.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium">{invite.email}</span>
                        <span className="block text-xs text-muted-foreground">
                          {ROLE_LABEL[invite.role]} · expires in {Math.max(0, Math.ceil((new Date(invite.expiresAt).getTime() - now.getTime()) / 86_400_000))} days
                        </span>
                      </span>
                      <Button variant="outline" size="sm" onClick={() => void copyLink(invite)}>
                        {copiedId === invite.id ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
                        Copy link
                      </Button>
                      <Button variant="ghost" size="sm" onClick={() => void handleRevoke(invite)}>
                        Revoke
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex-row items-start justify-between gap-3">
              <div className="space-y-1.5">
                <CardTitle>Audit log</CardTitle>
                <CardDescription>Who changed what, newest first. Visible to owners and admins only.</CardDescription>
              </div>
              <Button variant="outline" size="sm" onClick={() => void refreshAdminData()} disabled={adminLoading}>
                <RefreshCw className={adminLoading ? "size-4 animate-spin" : "size-4"} aria-hidden />
                Refresh
              </Button>
            </CardHeader>
            <CardContent>
              {audit.length === 0 ? (
                <p className="text-sm text-muted-foreground">Nothing recorded yet. Creating or moving a lead, changing a rule, or inviting someone shows up here.</p>
              ) : (
                <ul className="divide-y">
                  {audit.map((entry) => (
                    <li key={entry.id} className="flex items-start justify-between gap-3 py-2.5 text-sm">
                      <span className="min-w-0">
                        <span className="font-medium">{entry.actorName}</span>
                        <span className="text-muted-foreground"> · {entry.summary}</span>
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(entry.createdAt, now)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
