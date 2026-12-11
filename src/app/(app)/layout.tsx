import { Suspense } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { canCreateWorkspace, getMember } from "@/lib/auth";
import { db } from "@/lib/db";

// Everything here reads the session, so the sidebar and pages stream in behind Suspense.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <SidebarProvider>
      <Suspense>
        <SessionSidebar />
      </Suspense>
      <SidebarInset>
        <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
      </SidebarInset>
    </SidebarProvider>
  );
}

async function SessionSidebar() {
  const { user, organizationId, isAdmin } = await getMember();
  const workspaces = await db.organization.findMany({
    where: { members: { some: { userId: user.id } } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
  return (
    <AppSidebar
      user={{ name: user.name, email: user.email, image: user.image }}
      isAdmin={isAdmin}
      workspaces={workspaces}
      activeWorkspaceId={organizationId}
      canCreateWorkspace={canCreateWorkspace(user.email)}
    />
  );
}

function PageSkeleton() {
  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-4 px-4 py-20 md:px-8">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="h-4 w-80" />
      <Skeleton className="mt-4 h-64 w-full" />
    </div>
  );
}
