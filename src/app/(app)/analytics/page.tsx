import { PageBody, PageHeader } from "@/components/page-header";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getMember } from "@/lib/auth";
import { BREAKOUT_AT } from "@/lib/discover/score";
import { initials } from "@/lib/format";
import { BREAKOUT_DAYS, loadBreakouts, loadStats, loadTeamBreakouts, type PersonStats } from "@/lib/metrics";
import { BreakoutCell, BreakoutTimeline, breakoutRow, PostTitle, TeamBreakouts, TopBreakouts } from "./breakouts";

const DAYS = 30;
const n = (v: number | null) => (v === null ? "—" : v.toLocaleString("en"));
const growth = (s: PersonStats) =>
  s.followersStart === null || s.followersEnd === null ? null : s.followersEnd - s.followersStart;

// Everyone sees their own numbers; admins also see the whole team. Admins see metrics, never
// tokens or drafts.
export default async function AnalyticsPage() {
  const { user, organizationId, isAdmin } = await getMember();
  const to = new Date();
  const from = new Date(to.getTime() - DAYS * 86_400_000);
  // Breakouts look further back than the rest, so each post has enough history to compare with.
  const breakoutsFrom = new Date(to.getTime() - BREAKOUT_DAYS * 86_400_000);
  const [stats, mine, team] = await Promise.all([
    loadStats(organizationId, from, to),
    loadBreakouts(organizationId, breakoutsFrom, user.id),
    isAdmin ? loadTeamBreakouts(organizationId, breakoutsFrom) : null,
  ]);
  const recent = mine.shares.filter((s) => s.createdAt >= from).slice(0, 10);
  const me = stats.find((s) => s.userId === user.id)!;
  const g = growth(me);

  const cards = [
    { label: "Posts", value: n(me.posts), hint: `${me.measuredPosts} with numbers so far` },
    { label: "Impressions", value: n(me.impressions), hint: "X only until LinkedIn approves the app" },
    { label: "Likes, comments, reposts", value: n(me.engagements), hint: "Across measured posts" },
    { label: "Followers", value: n(me.followersEnd), hint: g === null ? "Connect an account to track this" : `${g >= 0 ? "+" : ""}${g.toLocaleString("en")} in ${DAYS} days` },
  ];

  return (
    <>
      <PageHeader title="Analytics" description={`What your posts earned in the last ${DAYS} days. Numbers update once a day.`} />
      <PageBody>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cards.map((c) => (
            <Card key={c.label} size="sm">
              <CardHeader>
                <CardDescription>{c.label}</CardDescription>
                <p className="font-score text-4xl">{c.value}</p>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">{c.hint}</CardContent>
            </Card>
          ))}
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Your recent posts</CardTitle>
            <CardDescription>
              Each post compared with your usual on that network. {BREAKOUT_AT}x or more is a breakout. Posts shared with &ldquo;Open in&rdquo; have no numbers, because goodfolk can&apos;t see them.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nothing yet this month. Plan a few posts on Your week and they&apos;ll show up here.</p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Post</TableHead>
                    <TableHead className="text-right">Impressions</TableHead>
                    <TableHead className="text-right">Likes</TableHead>
                    <TableHead className="text-right">Comments</TableHead>
                    <TableHead className="text-right">Reposts</TableHead>
                    <TableHead className="text-right">Vs your usual</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {recent.map((s) => (
                    <TableRow key={s.id} className={breakoutRow(s.score)}>
                      <TableCell>
                        <PostTitle share={s} viewerId={user.id} />
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{n(s.impressions)}</TableCell>
                      <TableCell className="text-right tabular-nums">{n(s.likes)}</TableCell>
                      <TableCell className="text-right tabular-nums">{n(s.comments)}</TableCell>
                      <TableCell className="text-right tabular-nums">{n(s.reposts)}</TableCell>
                      <TableCell className="text-right">
                        <BreakoutCell score={s.score} />
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Your breakouts</CardTitle>
            <CardDescription>Posts that did {BREAKOUT_AT}x your usual or more, over the last {BREAKOUT_DAYS / 7} weeks.</CardDescription>
          </CardHeader>
          <CardContent>
            <BreakoutTimeline shares={mine.shares} from={breakoutsFrom} weeks={BREAKOUT_DAYS / 7} viewerId={user.id} />
          </CardContent>
        </Card>

        {team && (
          <Card>
            <CardHeader>
              <CardTitle>Team breakouts</CardTitle>
              <CardDescription>
                Who beat their own usual by {BREAKOUT_AT}x or more in the last {BREAKOUT_DAYS / 7} weeks, so a small account&apos;s great post counts as much as a big account&apos;s. Only admins see this.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <TeamBreakouts standings={team.standings} />
            </CardContent>
          </Card>
        )}

        {team && (
          <Card>
            <CardHeader>
              <CardTitle>Top breakout posts</CardTitle>
              <CardDescription>The team&apos;s biggest posts against each author&apos;s own usual. Only admins see this.</CardDescription>
            </CardHeader>
            <CardContent>
              <TopBreakouts shares={team.top} viewerId={user.id} />
            </CardContent>
          </Card>
        )}

        {isAdmin && (
          <Card>
            <CardHeader>
              <CardTitle>The team</CardTitle>
              <CardDescription>Only admins see this.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Teammate</TableHead>
                    <TableHead className="text-right">Posts</TableHead>
                    <TableHead className="text-right">Impressions</TableHead>
                    <TableHead className="text-right">Engagements</TableHead>
                    <TableHead className="text-right">Followers</TableHead>
                    <TableHead className="text-right">Growth</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {[...stats]
                    .sort((a, b) => b.posts - a.posts || a.name.localeCompare(b.name))
                    .map((s) => {
                      const sg = growth(s);
                      return (
                        <TableRow key={s.userId}>
                          <TableCell>
                            <div className="flex items-center gap-3">
                              <Avatar size="sm">
                                {s.image && <AvatarImage src={s.image} alt={s.name} />}
                                <AvatarFallback>{initials(s.name)}</AvatarFallback>
                              </Avatar>
                              <span className="font-bold">{s.name}</span>
                            </div>
                          </TableCell>
                          <TableCell className="text-right tabular-nums">{s.posts}</TableCell>
                          <TableCell className="text-right tabular-nums">{n(s.impressions)}</TableCell>
                          <TableCell className="text-right tabular-nums">{n(s.engagements)}</TableCell>
                          <TableCell className="text-right tabular-nums">{n(s.followersEnd)}</TableCell>
                          <TableCell className="text-right tabular-nums">{sg === null ? "—" : `${sg >= 0 ? "+" : ""}${sg.toLocaleString("en")}`}</TableCell>
                        </TableRow>
                      );
                    })}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        )}
      </PageBody>
    </>
  );
}
