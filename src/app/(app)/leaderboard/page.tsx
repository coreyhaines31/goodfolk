import Link from "next/link";
import { Trophy } from "lucide-react";
import { PageBody, PageHeader } from "@/components/page-header";
import { Standings } from "@/components/standings";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { getMember } from "@/lib/auth";
import { currentCompetitionId, loadCompetition, usesImpressions } from "@/lib/competitions";
import { loadStats, rank, rules, type Rule } from "@/lib/metrics";

const dateLabel = (d: Date) => d.toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });

export default async function LeaderboardPage() {
  const { user, organizationId, isAdmin } = await getMember();
  const currentId = await currentCompetitionId(organizationId);
  const current = currentId ? await loadCompetition(organizationId, currentId) : null;

  const manage = isAdmin && (
    <Button size="sm" variant="outline" render={<Link href="/competitions" />} nativeButton={false}>
      <Trophy />
      Competitions
    </Button>
  );

  if (current) {
    const { competition: c, standings } = current;
    const rule = c.rule as Rule;
    const daysLeft = Math.ceil((c.endsAt.getTime() - new Date().getTime()) / 86_400_000);
    const facts = [
      { label: "Scored on", value: rules[rule].label },
      { label: "Ends", value: daysLeft <= 1 ? "Today" : `${daysLeft} days` },
      { label: "Prize", value: c.prize ?? "Bragging rights" },
    ];
    return (
      <>
        <PageHeader title="Leaderboard" description={`${c.name}, ${dateLabel(c.startsAt)} to ${dateLabel(new Date(c.endsAt.getTime() - 1))}.`} actions={manage} />
        <PageBody>
          <div className="grid gap-4 sm:grid-cols-3">
            {facts.map((f) => (
              <Card key={f.label} size="sm">
                <CardHeader>
                  <CardDescription>{f.label}</CardDescription>
                  <p className="font-display text-lg leading-tight">{f.value}</p>
                </CardHeader>
              </Card>
            ))}
          </div>
          {usesImpressions(rule) && c.network !== "twitter" && (
            <p className="text-sm text-muted-foreground">Impressions count X posts only until LinkedIn approves goodfolk for post analytics.</p>
          )}
          <Standings rule={rule} standings={standings} meId={user.id} />
        </PageBody>
      </>
    );
  }

  // No competition running: a friendly count of posts over the last 30 days.
  const to = new Date();
  const stats = await loadStats(organizationId, new Date(to.getTime() - 30 * 86_400_000), to);
  return (
    <>
      <PageHeader title="Leaderboard" description="Who's posting in the last 30 days." actions={manage} />
      <PageBody>
        {isAdmin && (
          <Card size="sm">
            <CardContent className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <span>No competition running. Set one up with its own scoring rule and prize.</span>
              <Button size="sm" render={<Link href="/competitions" />} nativeButton={false}>
                Start a competition
              </Button>
            </CardContent>
          </Card>
        )}
        <Standings rule="posts" standings={rank("posts", stats, [])} meId={user.id} />
      </PageBody>
    </>
  );
}
