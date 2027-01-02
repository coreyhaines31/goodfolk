"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BookMarked, CalendarDays, ChartNoAxesColumn, Check, ChevronsUpDown, Compass, Lightbulb, Link2, LogOut, Medal, Monitor, Moon, Newspaper, NotebookPen, PenSquare, Plus, Rocket, Settings2, Sun, Trophy, Users, MessageSquareReply, Flame } from "lucide-react";
import { useTheme } from "next-themes";
import { Logo } from "@/components/logo";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { authClient } from "@/lib/auth-client";
import { initials } from "@/lib/format";
import { switchWorkspace } from "@/app/workspaces/actions";

type User = { name: string; email: string; image?: string | null };
type Workspace = { id: string; name: string };

const shareNav = [
  { href: "/", label: "Feed", icon: Newspaper },
  { href: "/boost", label: "Boost", icon: Rocket },
  { href: "/discover", label: "Discover", icon: Compass },
  { href: "/engage", label: "Engage", icon: MessageSquareReply },
  { href: "/ideas", label: "Ideas", icon: Lightbulb },
  { href: "/library", label: "Library", icon: BookMarked },
  { href: "/drafts", label: "Drafts", icon: NotebookPen },
  { href: "/plan", label: "Your week", icon: CalendarDays },
  { href: "/leaderboard", label: "Leaderboard", icon: Trophy },
  { href: "/analytics", label: "Analytics", icon: ChartNoAxesColumn },
  { href: "/warm-leads", label: "Warm leads", icon: Flame },
  { href: "/connections", label: "Connections", icon: Link2 },
];
const adminNav = [
  { href: "/posts/new", label: "New post", icon: PenSquare },
  { href: "/team", label: "Team", icon: Users },
  { href: "/competitions", label: "Competitions", icon: Medal },
  { href: "/settings", label: "Settings", icon: Settings2 },
];

export function AppSidebar({
  user,
  isAdmin,
  workspaces,
  activeWorkspaceId,
  canCreateWorkspace,
}: {
  user: User;
  isAdmin: boolean;
  workspaces: Workspace[];
  activeWorkspaceId: string;
  canCreateWorkspace: boolean;
}) {
  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <Link href="/" className="flex h-10 items-center px-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <Logo className="h-6 group-data-[collapsible=icon]:hidden" />
          <Logo variant="icon" className="hidden size-6 group-data-[collapsible=icon]:inline-flex" />
        </Link>
        <WorkspaceSwitcher workspaces={workspaces} activeId={activeWorkspaceId} canCreate={canCreateWorkspace} />
      </SidebarHeader>
      <SidebarContent>
        <NavGroup label="Share" items={shareNav} />
        {isAdmin && <NavGroup label="Manage" items={adminNav} />}
      </SidebarContent>
      <SidebarFooter>
        <NavUser user={user} />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}

function WorkspaceSwitcher({ workspaces, activeId, canCreate }: { workspaces: Workspace[]; activeId: string; canCreate: boolean }) {
  const router = useRouter();
  const { isMobile } = useSidebar();
  const active = workspaces.find((w) => w.id === activeId);
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" className="data-popup-open:bg-sidebar-accent" />}>
            <div className="flex aspect-square size-8 items-center justify-center rounded-lg border border-sidebar-border bg-background font-display text-xs">
              {initials(active?.name ?? "Workspace")}
            </div>
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-bold">{active?.name ?? "Workspace"}</span>
              <span className="truncate text-xs text-muted-foreground">Workspace</span>
            </div>
            <ChevronsUpDown className="ml-auto size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="min-w-56" side={isMobile ? "bottom" : "right"} align="start" sideOffset={4}>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs text-muted-foreground">Workspaces</DropdownMenuLabel>
              {workspaces.map((w) => (
                <DropdownMenuItem key={w.id} onClick={() => w.id !== activeId && switchWorkspace(w.id)}>
                  <span className="truncate">{w.name}</span>
                  {w.id === activeId && <Check className="ml-auto" />}
                </DropdownMenuItem>
              ))}
            </DropdownMenuGroup>
            {canCreate && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => router.push("/workspaces")}>
                  <Plus />
                  New workspace
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

function NavGroup({ label, items }: { label: string; items: typeof shareNav }) {
  const pathname = usePathname();
  return (
    <SidebarGroup>
      <SidebarGroupLabel>{label}</SidebarGroupLabel>
      <SidebarGroupContent>
        <SidebarMenu>
          {items.map(({ href, label, icon: Icon }) => {
            const current = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <SidebarMenuItem key={href}>
                <SidebarMenuButton
                  className="group/nav data-active:inset-ring data-active:inset-ring-sidebar-primary/20 focus-visible:bg-sidebar-accent motion-reduce:transition-none"
                  isActive={current}
                  tooltip={label}
                  render={<Link href={href} aria-current={current ? "page" : undefined} />}
                >
                  <Icon className="group-hover/nav:text-sidebar-primary motion-safe:transition-[color,scale,rotate] motion-safe:duration-[160ms] motion-safe:ease-out motion-safe:group-hover/nav:scale-112 motion-safe:group-hover/nav:-rotate-6 motion-safe:group-active/nav:scale-90 motion-safe:group-active/nav:rotate-6 motion-safe:group-active/nav:duration-[60ms]" />
                  <span>{label}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroupContent>
    </SidebarGroup>
  );
}

function NavUser({ user }: { user: User }) {
  const router = useRouter();
  const { isMobile } = useSidebar();
  const avatar = (
    <Avatar className="size-8 rounded-lg">
      {user.image && <AvatarImage src={user.image} alt={user.name} />}
      <AvatarFallback className="rounded-lg">{initials(user.name)}</AvatarFallback>
    </Avatar>
  );
  const identity = (
    <div className="grid flex-1 text-left text-sm leading-tight">
      <span className="truncate font-medium">{user.name}</span>
      <span className="truncate text-xs text-muted-foreground">{user.email}</span>
    </div>
  );
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger render={<SidebarMenuButton size="lg" className="data-popup-open:bg-sidebar-accent" />}>
            {avatar}
            {identity}
            <ChevronsUpDown className="ml-auto size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent className="min-w-56" side={isMobile ? "bottom" : "right"} align="end" sideOffset={4}>
            <DropdownMenuGroup>
              <DropdownMenuLabel className="flex items-center gap-2 p-1.5 font-normal">
                {avatar}
                {identity}
              </DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <ThemeChoice />
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => router.push("/connections")}>
              <Link2 />
              Connections
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={async () => {
                await authClient.signOut();
                router.push("/login");
              }}
            >
              <LogOut />
              Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

const themes = [
  { value: "light", label: "Light", icon: Sun },
  { value: "dark", label: "Dark", icon: Moon },
  { value: "system", label: "System", icon: Monitor },
];

function ThemeChoice() {
  const { theme, setTheme } = useTheme();
  return (
    <DropdownMenuGroup>
      <DropdownMenuLabel className="text-xs text-muted-foreground">Theme</DropdownMenuLabel>
      <DropdownMenuRadioGroup value={theme ?? "system"} onValueChange={setTheme}>
        {themes.map(({ value, label, icon: Icon }) => (
          <DropdownMenuRadioItem key={value} value={value} closeOnClick={false}>
            <Icon />
            {label}
          </DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </DropdownMenuGroup>
  );
}
