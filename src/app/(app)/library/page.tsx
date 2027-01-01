import Link from "next/link";
import { BookMarked, Search } from "lucide-react";
import { NetworkIcon } from "@/components/network-icon";
import { PageBody, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { timeAgo } from "@/lib/format";
import { chatModeLabel, ideaGenerator } from "@/lib/ideas/generator";
import { loadVisibleItems, type LoadedItem } from "@/lib/library/items";
import { kindLabels, libraryKinds, searchLibrary, type LibraryKind } from "@/lib/library/search";
import type { Network } from "@/lib/networks";
import { cn } from "@/lib/utils";
import { CompanyItemDialog, SavePostDialog, VisibilityBadge } from "./library-forms";
import { LibraryChat } from "./library-chat";

type Filters = { q?: string; type?: LibraryKind; tag?: string };

function href(current: Filters, change: Partial<Filters>) {
  const next = { ...current, ...change };
  const params = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]);
  return `/library${params.size ? `?${params}` : ""}`;
}

// The workspace's shared library, plus each person's private saves. Everyone sees team items and
// their own private ones; admins also see company items hidden from the team.
export default async function LibraryPage({ searchParams }: PageProps<"/library">) {
  const member = await getMember();
  const { user, organizationId, isAdmin } = member;
  const params = await searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const filters: Filters = {
    q: one(params.q)?.trim().slice(0, 200) || undefined,
    type: libraryKinds.find((k) => k === one(params.type)),
    tag: one(params.tag) || undefined,
  };

  const [items, savedDiscover, shares] = await Promise.all([
    loadVisibleItems(member),
    db.discoverReaction.findMany({
      where: { organizationId, userId: user.id, kind: "saved" },
      orderBy: { createdAt: "desc" },
      take: 30,
      include: { discoverPost: { select: { id: true, authorName: true, network: true, text: true, source: true } } },
    }),
    db.share.findMany({
      where: { organizationId, userId: user.id },
      orderBy: { createdAt: "desc" },
      take: 30,
      select: { id: true, network: true, text: true, createdAt: true, post: { select: { title: true, linkedinText: true, xText: true } }, draft: { select: { title: true, text: true } } },
    }),
  ]);

  const matched = filters.q ? searchLibrary(items, filters.q).map((r) => r.item) : items;
  const shown = matched.filter((i) => (!filters.type || i.kind === filters.type) && (!filters.tag || i.tags.includes(filters.tag)));
  const tags = [...new Set(items.flatMap((i) => i.tags))].sort((a, b) => a.localeCompare(b));
  const counts = Object.fromEntries(libraryKinds.map((k) => [k, matched.filter((i) => i.kind === k).length]));
  const mine = (field: "discoverPostId" | "shareId", id: string) => items.find((i) => i[field] === id && i.createdById === user.id)?.visibility ?? null;

  const generator = ideaGenerator();

  return (
    <>
      <PageHeader
        wide
        title="Library"
        description="Company talking points, launch notes and posts worth keeping, in one place. Ask the chat for a post grounded in them."
        actions={
          <>
            <SavePostDialog
              discover={savedDiscover.map((r) => ({
                id: r.discoverPost.id,
                title: `${r.discoverPost.source === "sample" ? "Example post" : "Post"} by ${r.discoverPost.authorName}`,
                text: r.discoverPost.text,
                network: r.discoverPost.network as Network,
                saved: mine("discoverPostId", r.discoverPost.id),
              }))}
              shares={shares.flatMap((s) => {
                const text = s.text ?? (s.network === "twitter" ? s.post?.xText : s.post?.linkedinText) ?? s.draft?.text;
                return text?.trim()
                  ? [{ id: s.id, title: s.post?.title ?? s.draft?.title ?? "My post", text, network: s.network as Network, when: timeAgo(s.createdAt), saved: mine("shareId", s.id) }]
                  : [];
              })}
            />
            {isAdmin && <CompanyItemDialog />}
          </>
        }
      />
      <PageBody wide>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
          <div className="flex min-w-0 flex-col gap-4">
            <form action="/library" className="flex gap-2" role="search">
              {filters.type && <input type="hidden" name="type" value={filters.type} />}
              {filters.tag && <input type="hidden" name="tag" value={filters.tag} />}
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input name="q" type="search" defaultValue={filters.q} placeholder="Search the library" aria-label="Search the library" className="pl-8" />
              </div>
              <Button type="submit" variant="outline">
                Search
              </Button>
            </form>
            <FilterBar filters={filters} counts={counts} total={matched.length} tags={tags} />

            {shown.length === 0 ? (
              <Empty className="border">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <BookMarked />
                  </EmptyMedia>
                  <EmptyTitle>{items.length === 0 ? "The library is empty" : "Nothing matches"}</EmptyTitle>
                  <EmptyDescription>
                    {items.length === 0
                      ? isAdmin
                        ? "Add a talking point or a launch note, or save a post worth keeping."
                        : "Save a post worth keeping. Company talking points and launch notes show up here when an admin adds them."
                      : filters.q
                        ? `Nothing you can see matches "${filters.q}". Try other words or another type.`
                        : "Try another type or tag."}
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : (
              shown.map((item) => <ItemCard key={item.id} item={item} own={item.createdById === user.id} />)
            )}
          </div>
          <div className="order-first lg:sticky lg:top-4 lg:order-none">
            <LibraryChat mode={chatModeLabel(generator.id)} ai={generator.id === "ai"} isAdmin={isAdmin} empty={items.length === 0} />
          </div>
        </div>
      </PageBody>
    </>
  );
}

function FilterBar({ filters, counts, total, tags }: { filters: Filters; counts: Record<string, number>; total: number; tags: string[] }) {
  const chip = (label: React.ReactNode, to: string, active: boolean, key: string) => (
    <Button
      key={key}
      size="sm"
      variant={active ? "default" : "outline"}
      render={<Link href={to} scroll={false} aria-current={active ? "true" : undefined} />}
      nativeButton={false}
    >
      {label}
    </Button>
  );
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {chip(<>All <span className="tabular-nums opacity-70">{total}</span></>, href(filters, { type: undefined }), !filters.type, "all")}
        {libraryKinds.map((k) =>
          chip(
            <>
              {kindLabels[k]}s <span className="tabular-nums opacity-70">{counts[k]}</span>
            </>,
            href(filters, { type: k }),
            filters.type === k,
            k,
          ),
        )}
        {filters.q && (
          <Link href={href(filters, { q: undefined })} className="ml-1 text-xs text-muted-foreground underline-offset-4 hover:underline">
            Clear search
          </Link>
        )}
      </div>
      {tags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-eyebrow mr-1 text-[11px] text-muted-foreground">Tag</span>
          {[undefined, ...tags].map((t) => (
            <Link
              key={t ?? "any"}
              href={href(filters, { tag: t })}
              scroll={false}
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-xs transition-colors hover:bg-muted",
                filters.tag === t && "border-foreground bg-foreground text-background hover:bg-foreground/90",
              )}
            >
              {t ?? "Any"}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

function ItemCard({ item, own }: { item: LoadedItem; own: boolean }) {
  return (
    <Card size="sm">
      <CardHeader>
        <CardDescription className="flex flex-wrap items-center gap-1.5 text-xs">
          <Badge variant="secondary">{kindLabels[item.kind as LibraryKind]}</Badge>
          <VisibilityBadge visibility={item.visibility} />
          {item.network && <NetworkIcon network={item.network as Network} className="size-3" />}
          {item.authorName && <span>{item.authorName}</span>}
        </CardDescription>
        <CardTitle className="font-bold">
          <Link href={`/library/${item.id}`} className="hover:underline">
            {item.title}
          </Link>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p className="line-clamp-4 text-sm whitespace-pre-line">{item.body}</p>
      </CardContent>
      <CardFooter className="flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex flex-wrap items-center gap-1.5">
          {item.tags.map((t) => (
            <span key={t} className="rounded-full border px-2 py-0.5">
              {t}
            </span>
          ))}
        </span>
        <span>
          {own ? "Added by you" : `Added by ${item.createdBy.name}`} · {timeAgo(item.updatedAt)}
        </span>
      </CardFooter>
    </Card>
  );
}
