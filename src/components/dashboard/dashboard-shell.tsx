"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bell,
  Bot,
  CheckSquare,
  LogOut,
  UserPlus,
  Users,
  Check,
  ChevronsUpDown,
  Columns3,
  Download,
  LayoutDashboard,
  Menu,
  Plug,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sparkles,
  Workflow,
  type LucideIcon,
} from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { CommandPalette } from "@/components/dashboard/command-palette";
import { LanguageToggle } from "@/components/i18n/language-toggle";
import { useI18n } from "@/components/i18n/i18n-provider";
import { useInstallPrompt } from "@/components/pwa/use-install";
import type { MessageKey } from "@/lib/i18n/messages";
import { useCrm } from "@/components/crm/crm-provider";
import { timeAgo } from "@/lib/demo-data";
import { ThemeToggle } from "@/components/theme-toggle";
import { GUEST_COOKIE, WORKSPACE_COOKIE, WORKSPACE_COOKIE_MAX_AGE_SECONDS } from "@/lib/auth/constants";
import type { WorkspaceRole, WorkspaceSummary } from "@/types/crm";
import { getBrowserClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  labelKey: MessageKey;
  icon: LucideIcon;
  exact?: boolean;
}

const MOBILE_NAV_HREFS = ["/dashboard", "/dashboard/pipeline", "/dashboard/tasks", "/dashboard/assistant"];

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", labelKey: "nav.overview", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/assistant", labelKey: "nav.assistant", icon: Bot },
  { href: "/dashboard/pipeline", labelKey: "nav.pipeline", icon: Columns3 },
  { href: "/dashboard/tasks", labelKey: "nav.tasks", icon: CheckSquare },
  { href: "/dashboard/team", labelKey: "nav.team", icon: Users },
  { href: "/dashboard/integrations", labelKey: "nav.integrations", icon: Plug },
  { href: "/dashboard/automations", labelKey: "nav.automations", icon: Workflow },
];

const MOBILE_NAV = MOBILE_NAV_HREFS.map((href) => NAV_ITEMS.find((item) => item.href === href)).filter((item): item is NavItem => item !== undefined);

interface Workspace {
  id: string;
  name: string;
  plan: string;
}

const GUEST_WORKSPACES: Workspace[] = [
  { id: "ws-acme", name: "Acme Revenue Team", plan: "Growth plan" },
  { id: "ws-emea", name: "EMEA Enterprise", plan: "Scale plan" },
  { id: "ws-partners", name: "Partner Channel", plan: "Starter plan" },
];

const ROLE_LABEL: Record<WorkspaceRole, string> = { owner: "Owner", admin: "Admin", sales: "Sales", viewer: "Viewer" };

function workspacesFor(mode: "guest" | "user", summaries: WorkspaceSummary[]): Workspace[] {
  if (mode === "guest") return GUEST_WORKSPACES;
  return summaries.map((item) => ({ id: item.id, name: item.name, plan: ROLE_LABEL[item.role] }));
}

function isActive(pathname: string, item: NavItem): boolean {
  return item.exact ? pathname === item.href : pathname.startsWith(item.href);
}

interface SidebarContentProps {
  collapsed: boolean;
  pathname: string;
  workspace: Workspace;
  workspaces: Workspace[];
  /** Small count pills keyed by nav href, such as overdue tasks. */
  badges: Record<string, number>;
  onWorkspaceChange: (workspace: Workspace) => void;
  onNavigate?: () => void;
}

function SidebarContent({ collapsed, pathname, workspace, workspaces, badges, onWorkspaceChange, onNavigate }: SidebarContentProps) {
  const { t } = useI18n();
  return (
    <div className="flex h-full flex-col">
      <div className={cn("flex h-14 items-center border-b px-3", collapsed ? "justify-center" : "gap-2")}>
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight" title="NexusAI CRM home">
          <span className="grid size-7 shrink-0 place-items-center rounded-md bg-indigo-600 text-sm font-bold text-white">N</span>
          {!collapsed && <span>NexusAI CRM</span>}
        </Link>
      </div>

      <div className="border-b p-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              title={collapsed ? workspace.name : undefined}
              className={cn(
                "flex w-full items-center rounded-md p-2 text-left text-sm transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-indigo-500",
                collapsed ? "justify-center" : "gap-2",
              )}
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-md bg-muted text-xs font-semibold">
                {workspace.name.charAt(0)}
              </span>
              {!collapsed && (
                <>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{workspace.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">{workspace.plan}</span>
                  </span>
                  <ChevronsUpDown className="size-4 shrink-0 text-muted-foreground" />
                </>
              )}
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuLabel>Switch workspace</DropdownMenuLabel>
            {workspaces.map((item) => (
              <DropdownMenuItem key={item.id} onClick={() => onWorkspaceChange(item)}>
                <span className="grid size-6 place-items-center rounded bg-muted text-xs font-semibold">{item.name.charAt(0)}</span>
                <span className="flex-1 truncate">{item.name}</span>
                {item.id === workspace.id && <Check className="size-4 text-muted-foreground" />}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/dashboard/team" onClick={onNavigate}>
                <Users className="size-4" />
                Team and workspaces
              </Link>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <nav className="flex-1 space-y-1 p-2" aria-label="Dashboard">
        {NAV_ITEMS.map((item) => {
          const active = isActive(pathname, item);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              title={collapsed ? t(item.labelKey) : undefined}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex items-center rounded-md px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500",
                collapsed ? "justify-center" : "gap-3",
                active
                  ? "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <item.icon className="size-4 shrink-0" aria-hidden />
              {!collapsed && <span>{t(item.labelKey)}</span>}
              {collapsed && <span className="sr-only">{t(item.labelKey)}</span>}
              {(badges[item.href] ?? 0) > 0 &&
                (collapsed ? (
                  <span className="absolute right-1.5 top-1.5 size-2 rounded-full bg-red-500" aria-hidden />
                ) : (
                  <span className="ml-auto rounded-full bg-red-500/15 px-1.5 text-xs font-medium text-red-600 dark:text-red-400">
                    {badges[item.href]}
                    <span className="sr-only"> overdue</span>
                  </span>
                ))}
            </Link>
          );
        })}
      </nav>

      <div className="border-t p-2">
        <Link
          href="/"
          onClick={onNavigate}
          title={collapsed ? t("nav.backHome") : undefined}
          className={cn(
            "flex items-center rounded-md px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
            collapsed ? "justify-center" : "gap-3",
          )}
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden />
          {!collapsed ? <span>{t("nav.backHome")}</span> : <span className="sr-only">{t("nav.backHome")}</span>}
        </Link>
      </div>
    </div>
  );
}

interface DashboardShellProps {
  children: ReactNode;
  mode: "guest" | "user";
  userName: string;
  userEmail: string;
  /** The workspaces the signed-in user belongs to (empty for guests). */
  workspaces: WorkspaceSummary[];
  workspaceId: string;
}

export function DashboardShell({ children, mode, userName, userEmail, workspaces: workspaceSummaries, workspaceId }: DashboardShellProps) {
  const { t } = useI18n();
  const pathname = usePathname();
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { canInstall, install } = useInstallPrompt();
  const { tasks, now } = useCrm();
  const overdueTasks = tasks.filter((task) => !task.isDone && task.dueAt !== null && new Date(task.dueAt).getTime() < now.getTime()).length;
  const badges: Record<string, number> = { "/dashboard/tasks": overdueTasks };

  const workspaces = workspacesFor(mode, workspaceSummaries);
  const [guestWorkspaceId, setGuestWorkspaceId] = useState<string>(workspaces[0]?.id ?? "");
  const activeWorkspaceId = mode === "guest" ? guestWorkspaceId : workspaceId;
  const workspace = workspaces.find((item) => item.id === activeWorkspaceId) ?? workspaces[0];

  function handleWorkspaceChange(item: Workspace) {
    if (mode === "guest") {
      setGuestWorkspaceId(item.id);
      return;
    }
    if (item.id === workspaceId) return;
    document.cookie = `${WORKSPACE_COOKIE}=${item.id}; Max-Age=${WORKSPACE_COOKIE_MAX_AGE_SECONDS}; Path=/; SameSite=Lax`;
    router.push("/dashboard");
    router.refresh();
  }
  const initials =
    userName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((part) => part.charAt(0).toUpperCase())
      .join("") || "G";
  const [query, setQuery] = useState("");

  const currentNav = NAV_ITEMS.find((item) => isActive(pathname, item));
  const currentTitle = currentNav ? t(currentNav.labelKey) : "Dashboard";

  // Cmd/Ctrl+K opens the command palette; "/" focuses the search field.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable === true;

      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setPaletteOpen((value) => !value);
      } else if (event.key === "/" && !typing) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  async function handleSignOut() {
    if (mode === "user") {
      await getBrowserClient()?.auth.signOut();
    } else {
      document.cookie = `${GUEST_COOKIE}=; Max-Age=0; Path=/; SameSite=Lax`;
    }
    // A full navigation (not a client transition) makes the server drop the old session.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = "/";
  }

  function handleSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = query.trim();
    router.push(trimmed ? `/dashboard/pipeline?q=${encodeURIComponent(trimmed)}` : "/dashboard/pipeline");
  }

  return (
    <div className="flex h-dvh overflow-hidden bg-background">
      {/* Desktop sidebar */}
      <aside
        className={cn(
          "hidden shrink-0 border-r bg-card transition-[width] duration-200 md:block",
          collapsed ? "w-16" : "w-64",
        )}
      >
        <SidebarContent
          collapsed={collapsed}
          pathname={pathname}
          workspace={workspace}
          workspaces={workspaces}
          badges={badges}
          onWorkspaceChange={handleWorkspaceChange}
        />
      </aside>

      {/* Mobile sidebar */}
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-64 p-0">
          <SheetHeader className="sr-only">
            <SheetTitle>Navigation</SheetTitle>
            <SheetDescription>Move between dashboard pages</SheetDescription>
          </SheetHeader>
          <SidebarContent
            collapsed={false}
            pathname={pathname}
            workspace={workspace}
            workspaces={workspaces}
            badges={badges}
            onWorkspaceChange={handleWorkspaceChange}
            onNavigate={() => setMobileOpen(false)}
          />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b bg-background px-3 sm:px-4">
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
          >
            <Menu className="size-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            className="hidden md:inline-flex"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
          >
            {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
          </Button>

          <p className="hidden text-sm font-semibold sm:block">{currentTitle}</p>

          <form onSubmit={handleSearch} role="search" className="relative mx-auto w-full max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              ref={searchRef}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("shell.search")}
              aria-label={t("shell.search")}
              className="h-9 pl-9 pr-10"
            />
            <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border bg-muted px-1.5 text-[11px] text-muted-foreground sm:block">
              /
            </kbd>
          </form>

          <div className="flex items-center gap-1">
            <Button variant="ghost" size="sm" className="hidden gap-2 text-muted-foreground md:inline-flex" onClick={() => setPaletteOpen(true)} aria-label="Open the command palette">
              <Search className="size-4" aria-hidden />
              <kbd className="rounded border bg-muted px-1.5 py-0.5 text-[10px]">Ctrl K</kbd>
            </Button>
            <LanguageToggle className="hidden sm:inline-flex" />
            <NotificationBell />
            <ThemeToggle />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Account menu"
                  className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
                >
                  <Avatar className="size-8">
                    <AvatarFallback className="bg-indigo-600 text-xs font-medium text-white">{initials}</AvatarFallback>
                  </Avatar>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <span className="block truncate text-sm font-medium">{userName}</span>
                  <span className="block truncate text-xs font-normal text-muted-foreground">
                    {mode === "guest" ? t("shell.guestSubtitle") : userEmail}
                  </span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                {mode === "guest" && (
                  <DropdownMenuItem asChild>
                    <Link href="/signup">
                      <UserPlus className="size-4" />
                      {t("shell.createAccount")}
                    </Link>
                  </DropdownMenuItem>
                )}
                {canInstall && (
                  <DropdownMenuItem onSelect={() => void install()}>
                    <Download className="size-4" />
                    {t("shell.install")}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onSelect={() => void handleSignOut()}>
                  <LogOut className="size-4" />
                  {mode === "guest" ? t("shell.exitDemo") : t("shell.signOut")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        {mode === "guest" && (
          <div className="flex shrink-0 flex-wrap items-center justify-center gap-x-2 border-b bg-indigo-500/10 px-3 py-1.5 text-xs text-indigo-800 dark:text-indigo-200">
            <Sparkles className="size-3.5 shrink-0" aria-hidden />
            <span>{t("shell.guestBanner")}</span>
            <Link href="/signup" className="font-medium underline underline-offset-2">
              {t("shell.guestCta")}
            </Link>
          </div>
        )}

        <main className="flex-1 overflow-y-auto p-4 pb-24 md:p-6 md:pb-6">{children}</main>

        {/* Thumb-reach navigation on phones. The full menu stays one tap away under "More". */}
        <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
          {MOBILE_NAV.map((item) => {
            const activeItem = isActive(pathname, item);
            const badge = badges[item.href] ?? 0;
            return (
              <Link key={item.href} href={item.href} aria-current={activeItem ? "page" : undefined} className={cn("relative flex flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-medium outline-none focus-visible:bg-muted", activeItem ? "text-indigo-600 dark:text-indigo-400" : "text-muted-foreground")}>
                <item.icon className="size-5" aria-hidden />
                {t(item.labelKey)}
                {badge > 0 && <span className="absolute right-1/4 top-1 size-2 rounded-full bg-red-500" aria-hidden />}
              </Link>
            );
          })}
          <button type="button" onClick={() => setMobileOpen(true)} className="flex flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-medium text-muted-foreground outline-none focus-visible:bg-muted">
            <Menu className="size-5" aria-hidden />
            {t("nav.more")}
          </button>
        </nav>
        <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />
      </div>
    </div>
  );
}

function NotificationBell() {
  const router = useRouter();
  const { t } = useI18n();
  const { notifications, leads, now, markNotificationRead, markAllNotificationsRead } = useCrm();
  const unread = notifications.filter((item) => !item.isRead).length;
  const latest = notifications.slice(0, 8);

  function openNotification(id: string, leadId: string | null, wasRead: boolean) {
    if (!wasRead) void markNotificationRead(id).catch(() => undefined);
    const company = leadId ? leads.find((lead) => lead.id === leadId)?.company : undefined;
    router.push(company ? `/dashboard/pipeline?q=${encodeURIComponent(company)}` : "/dashboard/pipeline");
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="relative" aria-label={unread > 0 ? `${t("notif.title")}, ${unread}` : t("notif.title")}>
          <Bell className="size-4" />
          {unread > 0 && (
            <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-4 text-white">
              {unread > 9 ? "9+" : unread}
            </span>
          )}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <div className="flex items-center justify-between px-2 py-1.5">
          <span className="text-sm font-medium">{t("notif.title")}</span>
          {unread > 0 && (
            <button type="button" onClick={() => void markAllNotificationsRead().catch(() => undefined)} className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-400">
              {t("notif.markAll")}
            </button>
          )}
        </div>
        <DropdownMenuSeparator />
        {latest.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">
            {t("notif.empty")}
          </p>
        ) : (
          latest.map((item) => (
            <DropdownMenuItem key={item.id} onSelect={() => openNotification(item.id, item.leadId, item.isRead)} className="items-start">
              <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", item.isRead ? "bg-transparent" : "bg-indigo-500")} aria-hidden />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium">{item.title}</span>
                <span className="block text-xs text-muted-foreground">{item.body}</span>
                <span className="block text-xs text-muted-foreground">{timeAgo(item.createdAt, now)}</span>
              </span>
            </DropdownMenuItem>
          ))
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
