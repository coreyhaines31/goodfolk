import { getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

function sharesInLast30Days() {
  const since = new Date(Date.now() - 30 * 864e5);
  return db.share.groupBy({ by: ["userId", "network"], where: { createdAt: { gte: since } }, _count: true });
}

export default async function LeaderboardPage() {
  await getUser();
  const [users, counts] = await Promise.all([db.user.findMany({ select: { id: true, name: true } }), sharesInLast30Days()]);
  const count = (userId: string, network: string) =>
    counts.find((c) => c.userId === userId && c.network === network)?._count ?? 0;
  const rows = users
    .map((u) => ({ ...u, linkedin: count(u.id, "linkedin"), x: count(u.id, "twitter") }))
    .map((r) => ({ ...r, total: r.linkedin + r.x }))
    .sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">Leaderboard</h1>
      <p className="mb-6 text-muted-foreground">Shares in the last 30 days.</p>
      <Table className="rounded-md border bg-background">
        <TableHeader>
          <TableRow>
            <TableHead className="w-10" />
            <TableHead>Name</TableHead>
            <TableHead>LinkedIn</TableHead>
            <TableHead>X</TableHead>
            <TableHead>Total</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r, i) => (
            <TableRow key={r.id}>
              <TableCell>{i + 1}</TableCell>
              <TableCell>{r.name}</TableCell>
              <TableCell>{r.linkedin}</TableCell>
              <TableCell>{r.x}</TableCell>
              <TableCell className="font-semibold">{r.total}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}
