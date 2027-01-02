import Link from "next/link";
import { ChevronLeft, ChevronRight, Download, Flame, Info, TriangleAlert } from "lucide-react";
import { NetworkIcon } from "@/components/network-icon";
import { PageBody, PageHeader } from "@/components/page-header";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getMember } from "@/lib/auth";
import { timeAgo } from "@/lib/format";
import type { Network } from "@/lib/networks";
import { loadCoverage, loadWeek } from "@/lib/warm-leads/load";
import { engagerSources } from "@/lib/warm-leads/provider";
import { describeKind, groupByTeammate, KINDS, rollupEngagers, type EngagementRecord, type EngagerRollup } from "@/lib/warm-leads/report";
import { isoDay, lastFullWeek, parseWeek, weekLabel, weekStart, WEEK } from "@/lib/warm-leads/week";
import { CheckNowButton } from "./check-now";

// "Check now" runs as a server action of this page, so this is its time limit too.
export const maxDuration = 120;

const day = (d: Date) => d.toLocaleDateString("en", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
const kindNoun = { like: "like", comment: "comment", repost: "repost" } as const;

// Members see who engaged with their own posts. Admins also get the company rollup for sales.
// goodfolk only reads engagers; every follow-up is the teammate's own, on the network.
export default async function WarmLeadsPage({ searchParams }: PageProps<"/warm-leads">) {
  const { user, organizationId, isAdmin } = await getMember();
  const now = new Date();
  const params = await searchParams;
  const start = parseWeek(typeof params.week === "string" ? params.week : undefined, now) ?? lastFullWeek(now);
  const current = start.getTime() === weekStart(now).getTime();
  const onlyMine = isAdmin ? undefined : user.id;

  const [records, coverage] = await Promise.all([loadWeek(organizationId, start, user.id, onlyMine), loadCoverage(organizationId, start, onlyMine)]);
  const sources = engagerSources.map((s) => ({ source: s, status: s.status() }));
  // With no source connected, the "not connected" notices say everything; older read notes would only confuse.
  const anyReady = sources.some(({ status }) => status.ready);
  const groups = groupByTeammate(records);
  const rollup = isAdmin ? rollupEngagers(records) : [];
  const week = isoDay(start);

  return (
    <>
      <PageHeader
        title="Warm leads"
        description={
          isAdmin
            ? "Everyone who liked, commented on or reposted your team's posts, so sales knows who's paying attention. goodfolk only reads these; reaching out is up to you."
            : "The people who liked, commented on or reposted your posts. goodfolk only reads these; any follow-up is yours to write."
        }
        actions={
          <>
            {isAdmin && <CheckNowButton />}
            <Button size="sm" variant="outline" render={<a href={`/warm-leads/export?week=${week}`} download />} nativeButton={false}>
              <Download />
              Download CSV
            </Button>
          </>
        }
      />
      <PageBody>
        <WeekNav start={start} current={current} />

        {sources.map(({ source, status }) =>
          !status.ready ? (
            <Alert key={source.id} className="border-caution/60">
              <TriangleAlert />
              <AlertTitle>Right now: no {source.network === "twitter" ? "X" : "LinkedIn"} engagers</AlertTitle>
              <AlertDescription>
                {isAdmin ? `goodfolk needs ${status.needs}.` : `Your admin needs to connect ${source.network === "twitter" ? "X" : "LinkedIn"} engager data.`}
              </AlertDescription>
            </Alert>
          ) : status.needs && isAdmin ? (
            <Alert key={source.id}>
              <Info />
              <AlertTitle>
                Right now, {source.network === "twitter" ? "X" : "LinkedIn"} gives: {status.summary}
              </AlertTitle>
              <AlertDescription>To include everything, set {status.needs}.</AlertDescription>
            </Alert>
          ) : null,
        )}
        {sources.some(({ source, status }) => source.network === "linkedin" && status.ready) && (
          <Alert>
            <NetworkIcon network="linkedin" />
            <AlertTitle>LinkedIn data is partial</AlertTitle>
            <AlertDescription>
              LinkedIn doesn&apos;t share who engaged with apps like goodfolk, so comments and reactions come from public data through Treg and can miss people. Reactions often have no date, and
              nobody shares who reposted. LinkedIn rows are marked Partial.
            </AlertDescription>
          </Alert>
        )}
        {anyReady && coverage.notes.length > 0 && (
          <Alert>
            <Info />
            <AlertTitle>From the last week of checks: some engagers couldn&apos;t be read</AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4">
                {coverage.notes.map((n) => (
                  <li key={n.message}>
                    {isAdmin && `${n.teammates.join(", ")}: `}
                    {n.message.includes("Connections") && !isAdmin ? (
                      <Link href="/connections" className="underline underline-offset-4">
                        {n.message}
                      </Link>
                    ) : (
                      n.message
                    )}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}
        {anyReady && isAdmin && coverage.errors.length > 0 && (
          <Alert variant="destructive">
            <TriangleAlert />
            <AlertTitle>From the last week of checks: reading engagers failed for some posts</AlertTitle>
            <AlertDescription>
              <ul className="list-disc pl-4">
                {coverage.errors.map((e) => (
                  <li key={e.message}>
                    {e.teammates.join(", ")}: {e.message}
                  </li>
                ))}
              </ul>
            </AlertDescription>
          </Alert>
        )}

        {records.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <Flame />
              </EmptyMedia>
              <EmptyTitle>{current ? "Nobody yet this week" : "Nobody this week"}</EmptyTitle>
              <EmptyDescription>
                {!anyReady
                  ? "Once an engager source is connected, the people who like, comment on or repost posts goodfolk published show up here."
                  : `No one liked, commented on or reposted ${isAdmin ? "the team's" : "your"} posts goodfolk published${current ? " so far this week" : " that week"}. goodfolk checks once a day.`}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            {isAdmin && <RollupCard rows={rollup} />}
            {groups.map((g) => (
              <TeammateCard key={g.teammateId} title={g.teammateId === user.id ? (isAdmin ? "Your posts" : "Who engaged") : g.teammateName} records={g.records} engagers={g.engagers} />
            ))}
          </>
        )}

        <p className="text-center text-xs text-muted-foreground">
          Only posts goodfolk published can be read.
          {coverage.unreadable > 0 &&
            ` ${plural(coverage.unreadable, "post")} this week ${coverage.unreadable === 1 ? "was" : "were"} shared with "Open in", so goodfolk can't see who engaged.`}{" "}
          {coverage.lastSyncedAt ? `Last checked ${timeAgo(coverage.lastSyncedAt)}.` : "Not checked yet; goodfolk checks once a day."} Weeks run Monday to Sunday, UTC.
        </p>
      </PageBody>
    </>
  );
}

function WeekNav({ start, current }: { start: Date; current: boolean }) {
  const prev = isoDay(new Date(start.getTime() - WEEK));
  const next = isoDay(new Date(start.getTime() + WEEK));
  return (
    <div className="flex items-center justify-between gap-2">
      <Button size="sm" variant="outline" render={<Link href={`/warm-leads?week=${prev}`} scroll={false} />} nativeButton={false}>
        <ChevronLeft />
        Earlier
      </Button>
      <div className="text-center">
        <div className="font-bold">{weekLabel(start)}</div>
        <div className="font-eyebrow text-[11px] text-muted-foreground">{current ? "This week so far" : "Week"}</div>
      </div>
      {current ? (
        <Button size="sm" variant="outline" disabled>
          Later
          <ChevronRight />
        </Button>
      ) : (
        <Button size="sm" variant="outline" render={<Link href={`/warm-leads?week=${next}`} scroll={false} />} nativeButton={false}>
          Later
          <ChevronRight />
        </Button>
      )}
    </div>
  );
}

function Person({ network, name, url, detail }: { network: string; name: string; url: string | null; detail: string | null }) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <NetworkIcon network={network as Network} className="mt-1 size-3.5 shrink-0" />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          {url ? (
            <a href={url} target="_blank" rel="noopener noreferrer" className="truncate font-bold hover:underline">
              {name}
            </a>
          ) : (
            <span className="truncate font-bold">{name}</span>
          )}
          {network === "linkedin" && (
            <Badge variant="outline" title="From public LinkedIn data through Treg, which can miss people and reposts">
              Partial
            </Badge>
          )}
        </div>
        {detail && <div className="line-clamp-1 max-w-80 text-xs text-muted-foreground">{detail}</div>}
      </div>
    </div>
  );
}

function RollupCard({ rows }: { rows: EngagerRollup[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Company rollup</CardTitle>
        <CardDescription>
          {plural(rows.length, "person", "people")} engaged with the team this week, warmest first. The CSV has the same rows.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Person</TableHead>
              <TableHead className="text-right">Engagements</TableHead>
              <TableHead>What they did</TableHead>
              <TableHead>Teammates</TableHead>
              <TableHead>First seen</TableHead>
              <TableHead>Last seen</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.engagerKey}>
                <TableCell>
                  <Person network={r.network} name={r.name} url={r.url} detail={[r.handle, r.headline].filter(Boolean).join(" · ") || null} />
                </TableCell>
                <TableCell className="text-right font-score text-xl tabular-nums">{r.count}</TableCell>
                <TableCell className="text-xs whitespace-nowrap">
                  {KINDS.filter((k) => r.kinds[k] > 0)
                    .map((k) => plural(r.kinds[k], kindNoun[k]))
                    .join(" · ")}
                </TableCell>
                <TableCell className="text-xs">{r.teammates.map((t) => (t.count > 1 ? `${t.name} (${t.count})` : t.name)).join(", ")}</TableCell>
                <TableCell className="text-xs whitespace-nowrap">{day(r.firstSeen)}</TableCell>
                <TableCell className="text-xs whitespace-nowrap">{day(r.lastSeen)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

function TeammateCard({ title, records, engagers }: { title: string; records: EngagementRecord[]; engagers: number }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        <CardDescription>
          {plural(engagers, "person", "people")}, {plural(records.length, "engagement")}. Times marked &ldquo;seen&rdquo; are when goodfolk first noticed it, because the network doesn&apos;t say.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Person</TableHead>
              <TableHead>What they did</TableHead>
              <TableHead>Post</TableHead>
              <TableHead>When</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {records.map((r) => (
              <TableRow key={r.id}>
                <TableCell>
                  <Person network={r.network} name={r.engagerName} url={r.engagerUrl} detail={[r.engagerHandle, r.engagerHeadline].filter(Boolean).join(" · ") || null} />
                </TableCell>
                <TableCell className="max-w-72">
                  <div className="text-sm">{describeKind(r.kind, r.network)}</div>
                  {r.commentText && <p className="line-clamp-2 text-xs whitespace-normal text-muted-foreground">&ldquo;{r.commentText}&rdquo;</p>}
                </TableCell>
                <TableCell className="max-w-56">
                  {r.postUrl ? (
                    <a href={r.postUrl} target="_blank" rel="noopener" className="block truncate text-sm hover:underline">
                      {r.postTitle}
                    </a>
                  ) : (
                    <span className="block truncate text-sm">{r.postTitle}</span>
                  )}
                </TableCell>
                <TableCell className="text-xs whitespace-nowrap">
                  {day(r.at)}
                  {!r.timeKnown && <span className="text-muted-foreground"> · seen</span>}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
