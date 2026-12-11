import { Medal } from "lucide-react";
import { NetworkIcon } from "@/components/network-icon";
import { PageBody, PageHeader } from "@/components/page-header";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

function loadLeaderboard(organizationId: string) {
  const since = new Date(Date.now() - 30 * 864e5);
  return Promise.all([
    db.user.findMany({ where: { members: { some: { organizationId } } }, select: { id: true, name: true, image: true } }),
    db.share.groupBy({ by: ["userId", "network"], where: { organizationId, createdAt: { gte: since } }, _count: true }),
    db.post.count({ where: { organizationId, archivedAt: null } }),
  ]);
}

// Ribbon ink, not action colors: navy for first, overprint for second, aqua for third.
const medal = ["text-foreground", "text-overprint dark:text-muted-foreground", "text-aqua"];

export default async function LeaderboardPage() {
  const { user: me, organizationId } = await getMember();
  const [users, counts, livePosts] = await loadLeaderboard(organizationId);
  const count = (userId: string, network: string) => counts.find((c) => c.userId === userId && c.network === network)?._count ?? 0;
  const rows = users
    .map((u) => ({ ...u, linkedin: count(u.id, "linkedin"), x: count(u.id, "twitter") }))
    .map((r) => ({ ...r, total: r.linkedin + r.x }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const totalShares = rows.reduce((sum, r) => sum + r.total, 0);
  const active = rows.filter((r) => r.total > 0).length;

  const stats = [
    { label: "Shares", value: totalShares, hint: "Last 30 days" },
    { label: "Active sharers", value: `${active} of ${rows.length}`, hint: "Shared at least once" },
    { label: "Posts to share", value: livePosts, hint: "Live in the feed" },
  ];

  return (
    <>
      <PageHeader title="Leaderboard" description="Who's sharing in the last 30 days." />
      <PageBody>
        <div className="grid gap-4 sm:grid-cols-3">
          {stats.map((s) => (
            <Card key={s.label} size="sm">
              <CardHeader>
                <CardDescription>{s.label}</CardDescription>
                <p className="font-score text-4xl">{s.value}</p>
              </CardHeader>
              <CardContent className="text-xs text-muted-foreground">{s.hint}</CardContent>
            </Card>
          ))}
        </div>
        <Card>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-12">#</TableHead>
                  <TableHead>Teammate</TableHead>
                  <TableHead className="text-right">
                    <NetworkIcon network="linkedin" className="ml-auto size-3.5" />
                  </TableHead>
                  <TableHead className="text-right">
                    <NetworkIcon network="twitter" className="ml-auto size-3.5" />
                  </TableHead>
                  <TableHead className="text-right">Total</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r, i) => (
                  <TableRow key={r.id} className={cn(r.id === me.id && "bg-muted/50")}>
                    <TableCell className="tabular-nums text-muted-foreground">
                      {r.total > 0 && i < 3 ? <Medal className={cn("size-4", medal[i])} /> : i + 1}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar size="sm">
                          {r.image && <AvatarImage src={r.image} alt={r.name} />}
                          <AvatarFallback>{initials(r.name)}</AvatarFallback>
                        </Avatar>
                        <span className="font-medium">
                          {r.name}
                          {r.id === me.id && <span className="ml-1.5 font-normal text-muted-foreground">(you)</span>}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.linkedin}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.x}</TableCell>
                    <TableCell className="text-right font-semibold tabular-nums">{r.total}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </PageBody>
    </>
  );
}
