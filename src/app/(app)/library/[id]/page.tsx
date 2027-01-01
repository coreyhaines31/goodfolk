import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { NetworkIcon } from "@/components/network-icon";
import { PageBody, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { timeAgo } from "@/lib/format";
import { canEdit, canRemove, isCompanyKind, visibleTo } from "@/lib/library/items";
import { kindLabels, type LibraryKind } from "@/lib/library/search";
import { networks, type Network } from "@/lib/networks";
import { EditItemForm, RemoveItemButton, VisibilityBadge } from "../library-forms";

// One library item. Anyone who can't see it (another person's private item, or a hidden company
// item for a member) gets a 404, the same as a missing one.
export default async function LibraryItemPage({ params }: PageProps<"/library/[id]">) {
  const { id } = await params;
  const member = await getMember();
  const item = await db.libraryItem.findFirst({ where: { id, ...visibleTo(member) }, include: { createdBy: { select: { name: true } } } });
  if (!item) notFound();
  const kind = kindLabels[item.kind as LibraryKind];
  const company = isCompanyKind(item.kind);
  const own = item.createdById === member.user.id;
  const editable = canEdit(item, member);

  return (
    <>
      <PageHeader
        title={kind}
        actions={
          <Button size="sm" variant="ghost" render={<Link href="/library" />} nativeButton={false}>
            <ArrowLeft />
            Library
          </Button>
        }
      />
      <PageBody>
        <Card>
          <CardHeader>
            <CardDescription className="flex flex-wrap items-center gap-1.5 text-xs">
              <Badge variant="secondary">{kind}</Badge>
              <VisibilityBadge visibility={item.visibility} />
              {item.network && <NetworkIcon network={item.network as Network} className="size-3" />}
              {item.authorName && <span>{item.authorName}</span>}
            </CardDescription>
            <CardTitle className="font-display text-xl">{item.title}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <p className="whitespace-pre-line">{item.body}</p>
            {item.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {item.tags.map((t) => (
                  <Link key={t} href={`/library?tag=${encodeURIComponent(t)}`} className="rounded-full border px-2 py-0.5 text-xs hover:bg-muted">
                    {t}
                  </Link>
                ))}
              </div>
            )}
          </CardContent>
          <CardFooter className="flex-wrap justify-between gap-2 text-xs text-muted-foreground">
            <span>
              {own ? "Added by you" : `Added by ${item.createdBy.name}`} · updated {timeAgo(item.updatedAt)}
            </span>
            {item.url && (
              <a href={item.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 hover:underline">
                {item.network ? `View on ${networks[item.network as Network].label}` : "Open link"}
                <ExternalLink className="size-3" />
              </a>
            )}
          </CardFooter>
        </Card>

        {editable && (
          <Card>
            <CardHeader>
              <CardTitle>Edit</CardTitle>
              <CardDescription>
                {company ? "Admins manage company items. Hide it from the team to keep it as a draft for admins." : "Only you can edit what you saved. Private items are only ever shown to you."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <EditItemForm
                id={item.id}
                company={company}
                initial={{ kind: item.kind, title: item.title, body: item.body, url: item.url ?? "", tags: item.tags.join(", "), visibility: item.visibility }}
              />
            </CardContent>
          </Card>
        )}
        {canRemove(item, member) && (
          <div className="flex justify-end">
            <RemoveItemButton id={item.id} mine={own} />
          </div>
        )}
      </PageBody>
    </>
  );
}
