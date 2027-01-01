import { NetworkIcon } from "@/components/network-icon";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { BREAKOUT_AT, formatMultiple, MIN_RECENT_POSTS, type BreakoutStanding, type PostScore } from "@/lib/discover/score";
import { initials, timeAgo } from "@/lib/format";
import type { ScoredShare } from "@/lib/metrics";
import type { Network } from "@/lib/networks";
import { cn } from "@/lib/utils";

// Breakouts are highlighted in aqua: a highlight, never a status color (.agents/design.md).
export const breakoutRow = (score: PostScore) => (score.kind === "scored" && score.isBreakout ? "bg-aqua/15 hover:bg-aqua/25" : undefined);

const basis = (metric: "impressions" | "engagements") => (metric === "impressions" ? "impressions" : "likes, comments, reposts");
const count = (v: number) => Math.round(v).toLocaleString("en");

// "3.2x your usual", or why there's no multiple. `whose` is "your" or "their".
export function BreakoutCell({ score, whose = "your" }: { score: PostScore; whose?: "your" | "their" }) {
  if (score.kind === "not_measured") return <span className="text-xs text-muted-foreground">Not measured</span>;
  if (score.kind === "too_little_history")
    return <span className="text-xs text-muted-foreground">Too few posts to know {whose} usual yet</span>;
  return (
    <div className="flex flex-col items-end">
      <span className={cn("rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap", score.isBreakout ? "bg-aqua/50 text-foreground" : "text-muted-foreground")}>
        {formatMultiple(score.breakout)} {whose} usual
      </span>
      <span className="text-[11px] whitespace-nowrap text-muted-foreground">
        on {basis(score.metric)}, usual {count(score.authorMedian)}
      </span>
    </div>
  );
}

// Drafts are private: only the person who wrote one sees its title, never an admin.
export function PostTitle({ share, viewerId, own = "Your own post" }: { share: ScoredShare; viewerId: string; own?: string }) {
  const title = share.post?.title ?? (share.userId === viewerId ? share.draft?.title : null) ?? own;
  return (
    <div className="flex min-w-0 items-center gap-2">
      <NetworkIcon network={share.network as Network} className="size-3.5 shrink-0" />
      {share.externalUrl ? (
        <a href={share.externalUrl} target="_blank" rel="noopener" className="truncate font-bold hover:underline">
          {title}
        </a>
      ) : (
        <span className="truncate font-bold">{title}</span>
      )}
      <span className="shrink-0 text-xs text-muted-foreground">{timeAgo(share.createdAt)}</span>
    </div>
  );
}

const weekLabel = (d: Date) => d.toLocaleDateString("en", { month: "short", day: "numeric" });

// One column per week: all measured posts in light ink, breakouts in overprint, then the
// person's best breakouts.
export function BreakoutTimeline({ shares, from, weeks, viewerId }: { shares: ScoredShare[]; from: Date; weeks: number; viewerId: string }) {
  const scored = shares.filter((s) => s.score.kind === "scored");
  const breakouts = scored.filter((s) => s.score.kind === "scored" && s.score.isBreakout);
  if (scored.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Breakouts appear once goodfolk has numbers for {MIN_RECENT_POSTS + 1} or more of your posts on a network, so it knows your usual. Posts made with &ldquo;Post to&rdquo; get numbers; &ldquo;Open in&rdquo; posts can&apos;t be measured.
      </p>
    );
  }
  const columns = Array.from({ length: weeks }, (_, i) => {
    const start = new Date(from.getTime() + i * 7 * 86_400_000);
    const end = new Date(start.getTime() + 7 * 86_400_000);
    const inWeek = (s: ScoredShare) => s.createdAt >= start && s.createdAt < end;
    return { start, scored: scored.filter(inWeek).length, breakouts: breakouts.filter(inWeek).length };
  });
  const max = Math.max(1, ...columns.map((c) => c.scored));
  const best = [...breakouts].sort((a, b) => (b.score.kind === "scored" ? b.score.breakout : 0) - (a.score.kind === "scored" ? a.score.breakout : 0)).slice(0, 5);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">
        <span className="font-score text-3xl">{breakouts.length}</span>{" "}
        {breakouts.length === 1 ? "breakout" : "breakouts"} in {weeks} weeks, out of {scored.length} scored {scored.length === 1 ? "post" : "posts"}.
      </p>
      <div>
        <div className="flex h-24 items-end gap-1 border-b" role="img" aria-label={`Breakouts per week: ${columns.map((c) => c.breakouts).join(", ")}`}>
          {columns.map((c) => (
            <div
              key={c.start.toISOString()}
              className="flex h-full flex-1 flex-col justify-end"
              title={`Week of ${weekLabel(c.start)}: ${c.breakouts} of ${c.scored} scored posts broke out`}
            >
              <div className="flex flex-col justify-end rounded-t-sm bg-muted" style={{ height: `${(c.scored / max) * 100}%` }}>
                {c.breakouts > 0 && <div className="rounded-t-sm bg-overprint" style={{ height: `${(c.breakouts / c.scored) * 100}%` }} />}
              </div>
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-xs text-muted-foreground">
          <span>{weekLabel(columns[0].start)}</span>
          <span className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <span className="size-2 rounded-sm bg-overprint" /> Breakouts
            </span>
            <span className="flex items-center gap-1">
              <span className="size-2 rounded-sm bg-muted" /> Other scored posts
            </span>
          </span>
          <span>This week</span>
        </div>
      </div>
      {best.length > 0 && (
        <ul className="flex flex-col divide-y">
          {best.map((s) => (
            <li key={s.id} className="flex items-center justify-between gap-4 py-2 first:pt-0 last:pb-0">
              <PostTitle share={s} viewerId={viewerId} />
              <BreakoutCell score={s.score} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

type Person = { userId: string; name: string; image: string | null };

function PersonCell({ name, image }: { name: string; image: string | null }) {
  return (
    <div className="flex items-center gap-3">
      <Avatar size="sm">
        {image && <AvatarImage src={image} alt={name} />}
        <AvatarFallback>{initials(name)}</AvatarFallback>
      </Avatar>
      <span className="font-bold">{name}</span>
    </div>
  );
}

// Ranked by breakouts (posts at 2x or more their own usual), not raw reach.
export function TeamBreakouts({ standings }: { standings: BreakoutStanding<Person>[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead className="w-10">#</TableHead>
          <TableHead>Teammate</TableHead>
          <TableHead className="text-right">Breakouts ({BREAKOUT_AT}x+)</TableHead>
          <TableHead className="text-right">Scored posts</TableHead>
          <TableHead className="text-right">Best</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {standings.map((s) => (
          <TableRow key={s.userId}>
            <TableCell className="font-score text-lg text-muted-foreground">{s.breakouts > 0 ? s.rank : "—"}</TableCell>
            <TableCell>
              <PersonCell name={s.name} image={s.image} />
            </TableCell>
            <TableCell className="text-right font-score text-2xl">{s.breakouts}</TableCell>
            <TableCell className="text-right tabular-nums">{s.scoredPosts}</TableCell>
            <TableCell className="text-right tabular-nums">{s.best === null ? "Not enough history" : formatMultiple(s.best)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

export function TopBreakouts({ shares, viewerId }: { shares: ScoredShare[]; viewerId: string }) {
  if (shares.length === 0) return <p className="text-sm text-muted-foreground">No breakouts yet. A post counts once it does {BREAKOUT_AT}x its author&apos;s usual.</p>;
  return (
    <ul className="flex flex-col divide-y">
      {shares.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
          <div className="flex min-w-0 flex-col gap-1">
            <PostTitle share={s} viewerId={viewerId} own={s.userId === viewerId ? "Your own post" : "Their own post"} />
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Avatar size="sm" className="size-5">
                {s.user.image && <AvatarImage src={s.user.image} alt={s.user.name} />}
                <AvatarFallback className="text-[10px]">{initials(s.user.name)}</AvatarFallback>
              </Avatar>
              {s.user.name}
            </div>
          </div>
          <BreakoutCell score={s.score} whose="their" />
        </li>
      ))}
    </ul>
  );
}
