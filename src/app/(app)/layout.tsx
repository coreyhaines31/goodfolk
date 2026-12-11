import { Suspense } from "react";
import { AppSidebar } from "@/components/app-sidebar";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { getUser } from "@/lib/auth";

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
  const { name, email, image, role } = await getUser();
  return <AppSidebar user={{ name, email, image, role }} />;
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
