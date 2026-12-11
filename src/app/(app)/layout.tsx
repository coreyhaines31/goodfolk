import Link from "next/link";
import { Suspense } from "react";
import { getUser } from "@/lib/auth";
import { SignOutButton } from "./sign-out-button";

// Every page here reads the session, so pages render inside the boundary below.
export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <header className="border-b bg-background">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="text-lg font-bold text-emerald-700">
            goodfolk
          </Link>
          <Suspense>
            <Nav />
          </Suspense>
        </div>
      </header>
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <Suspense fallback={<p className="text-muted-foreground">Loading…</p>}>{children}</Suspense>
      </main>
    </>
  );
}

async function Nav() {
  const user = await getUser();
  const links = [
    ["/", "Feed"],
    ["/leaderboard", "Leaderboard"],
    ["/connections", "Connections"],
    ...(user.role === "admin"
      ? [
          ["/posts/new", "New post"],
          ["/team", "Team"],
        ]
      : []),
  ];
  return (
    <nav className="flex flex-wrap items-center gap-4 text-sm">
      {links.map(([href, label]) => (
        <Link key={href} href={href} className="hover:text-emerald-700">
          {label}
        </Link>
      ))}
      <SignOutButton />
    </nav>
  );
}
