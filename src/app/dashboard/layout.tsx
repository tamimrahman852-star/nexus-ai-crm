"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ChevronsUpDown,
  Columns3,
  LayoutDashboard,
  Menu,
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
import { ThemeToggle } from "@/components/theme-toggle";
import { cn } from "@/lib/utils";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  exact?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/pipeline", label: "Pipeline", icon: Columns3 },
  { href: "/dashboard/automations", label: "Automations", icon: Workflow },
];

interface Workspace {
  id: string;
  name: string;
  plan: string;
}

const WORKSPACES: Workspace[] = [
  { id: "ws-acme", name: "Acme Revenue Team", plan: "Growth plan" },
  { id: "ws-emea", name: "EMEA Enterprise", plan: "Scale plan" },
  { id: "ws-partners", name: "Partner Channel", plan: "Starter plan" },
];

function isActive(pathname: string, item: NavItem): boolean {
  return item.exact ? pathname === item.href : pathname.startsWith(item.href);
}

interface SidebarContentProps {
  collapsed: boolean;
  pathname: string;
  workspace: Workspace;
  onWorkspaceChange: (workspace: Workspace) => void;
  onNavigate?: () => void;
}

function SidebarContent({ collapsed, pathname, workspace, onWorkspaceChange, onNavigate }: SidebarContentProps) {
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
            {WORKSPACES.map((item) => (
              <DropdownMenuItem key={item.id} onClick={() => onWorkspaceChange(item)}>
                <span className="grid size-6 place-items-center rounded bg-muted text-xs font-semibold">{item.name.charAt(0)}</span>
                <span className="flex-1 truncate">{item.name}</span>
                {item.id === workspace.id && <Check className="size-4 text-muted-foreground" />}
              </DropdownMenuItem>
            ))}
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
              title={collapsed ? item.label : undefined}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex items-center rounded-md px-2.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-indigo-500",
                collapsed ? "justify-center" : "gap-3",
                active
                  ? "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              <item.icon className="size-4 shrink-0" aria-hidden />
              {!collapsed && <span>{item.label}</span>}
              {collapsed && <span className="sr-only">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      <div className="border-t p-2">
        <Link
          href="/"
          onClick={onNavigate}
          title={collapsed ? "Back to landing page" : undefined}
          className={cn(
            "flex items-center rounded-md px-2.5 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
            collapsed ? "justify-center" : "gap-3",
          )}
        >
          <ArrowLeft className="size-4 shrink-0" aria-hidden />
          {!collapsed ? <span>Back to landing page</span> : <span className="sr-only">Back to landing page</span>}
        </Link>
      </div>
    </div>
  );
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [workspace, setWorkspace] = useState<Workspace>(WORKSPACES[0]);
  const [query, setQuery] = useState("");

  const currentTitle = NAV_ITEMS.find((item) => isActive(pathname, item))?.label ?? "Dashboard";

  // "/" or Cmd/Ctrl+K focuses the search field.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target?.isContentEditable === true;

      if ((event.key === "k" && (event.metaKey || event.ctrlKey)) || (event.key === "/" && !typing)) {
        event.preventDefault();
        searchRef.current?.focus();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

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
          onWorkspaceChange={setWorkspace}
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
            onWorkspaceChange={setWorkspace}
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
              placeholder="Search leads and companies"
              aria-label="Search leads and companies"
              className="h-9 pl-9 pr-10"
            />
            <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border bg-muted px-1.5 text-[11px] text-muted-foreground sm:block">
              /
            </kbd>
          </form>

          <div className="flex items-center gap-1">
            <ThemeToggle />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  type="button"
                  aria-label="Account menu"
                  className="rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-500"
                >
                  <Avatar className="size-8">
                    <AvatarFallback className="bg-indigo-600 text-xs font-medium text-white">AM</AvatarFallback>
                  </Avatar>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuLabel>
                  <span className="block text-sm font-medium">Alex Morgan</span>
                  <span className="block text-xs font-normal text-muted-foreground">alex@demo.nexusai.dev</span>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <Link href="/">Back to landing page</Link>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <div className="flex shrink-0 items-center justify-center gap-2 border-b bg-indigo-500/10 px-3 py-1.5 text-xs text-indigo-800 dark:text-indigo-200">
          <Sparkles className="size-3.5 shrink-0" aria-hidden />
          <span>You are exploring a demo workspace. Changes reset when you refresh.</span>
        </div>

        <main className="flex-1 overflow-y-auto p-4 md:p-6">{children}</main>
      </div>
    </div>
  );
}
