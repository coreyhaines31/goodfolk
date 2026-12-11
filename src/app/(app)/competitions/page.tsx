import Link from "next/link";
import { PageBody, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { rules, type Rule } from "@/lib/metrics";
import { networks, type Network } from "@/lib/networks";
import { NewCompetitionForm } from "./competition-forms";

const dateLabel = (d: Date) => d.toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export default async function CompetitionsPage() {
  const { organizationId } = await requireAdmin();
  const competitions = await db.competition.findMany({ where: { organizationId }, orderBy: { startsAt: "desc" } });
  const now = new Date();

  return (
    <>
      <PageHeader title="Competitions" description="Pick a period, a scoring rule, and a prize. Everyone sees the standings on the Leaderboard." />
      <PageBody>
        <NewCompetitionForm />
        {competitions.map((c) => {
          const state = c.startsAt > now ? "Upcoming" : c.endsAt > now ? "Running" : "Finished";
          return (
            <Link key={c.id} href={`/competitions/${c.id}`} className="block rounded-xl transition-opacity hover:opacity-85">
              <Card size="sm">
                <CardHeader>
                  <CardTitle className="font-display">{c.name}</CardTitle>
                  <CardDescription>
                    {rules[c.rule as Rule].label} · {c.network === "all" ? "LinkedIn and X" : networks[c.network as Network].label} · {dateLabel(c.startsAt)} to{" "}
                    {dateLabel(new Date(c.endsAt.getTime() - 1))}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Badge variant={state === "Running" ? "go" : "outline"}>{state}</Badge>
                  {c.prize && <span>Prize: {c.prize}</span>}
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </PageBody>
    </>
  );
}
