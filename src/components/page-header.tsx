import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";

// Pages are 4xl wide; `wide` makes room for a side panel, like the Library's chat.
const width = (wide?: boolean) => (wide ? "max-w-6xl" : "max-w-4xl");

export function PageHeader({ title, description, actions, wide }: { title: string; description?: string; actions?: React.ReactNode; wide?: boolean }) {
  return (
    <>
      <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
        <SidebarTrigger className="-ml-1" />
        <Separator orientation="vertical" className="mr-2 data-vertical:h-4 data-vertical:self-center" />
        <span className="text-sm font-bold">{title}</span>
        {actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
      </header>
      {description && (
        <div className={cn("mx-auto w-full px-4 pt-8 md:px-8", width(wide))}>
          <h1 className="font-display text-2xl">{title}</h1>
          <p className="mt-1 text-muted-foreground">{description}</p>
        </div>
      )}
    </>
  );
}

export function PageBody({ children, wide }: { children: React.ReactNode; wide?: boolean }) {
  return <div className={cn("mx-auto flex w-full flex-col gap-6 px-4 py-6 md:px-8", width(wide))}>{children}</div>;
}
