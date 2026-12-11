import { notFound } from "next/navigation";
import { PageBody, PageHeader } from "@/components/page-header";
import { Standings } from "@/components/standings";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth";
import { loadCompetition, usesImpressions } from "@/lib/competitions";
import { formatScore, rules, score, type Rule } from "@/lib/metrics";
import { AdjustmentForm, DeleteCompetitionButton } from "../competition-forms";

const dateLabel = (d: Date) => d.toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });

// The admin's view: full standings with raw and adjusted scores, and per-person adjustments.
export default async function CompetitionPage({ params }: PageProps<"/competitions/[id]">) {
  const { id } = await params;
  const { user, organizationId } = await requireAdmin();
  const loaded = await loadCompetition(organizationId, id);
  if (!loaded) notFound();
  const { competition: c, standings, people } = loaded;
  const rule = c.rule as Rule;

  return (
    <>
      <PageHeader
        title={c.name}
        description={`${rules[rule].label}, ${dateLabel(c.startsAt)} to ${dateLabel(new Date(c.endsAt.getTime() - 1))}${c.prize ? `. Prize: ${c.prize}` : ""}.`}
        actions={<DeleteCompetitionButton id={c.id} />}
      />
      <PageBody>
        {usesImpressions(rule) && c.network !== "twitter" && (
          <p className="text-sm text-muted-foreground">Impressions count X posts only until LinkedIn approves goodfolk for post analytics.</p>
        )}
        <div>
          <h2 className="font-eyebrow mb-2 text-xs text-muted-foreground">Full standings (admins only)</h2>
          <Standings rule={rule} standings={standings} meId={user.id} full />
        </div>
        <Card>
          <CardHeader>
            <CardTitle>Even the field</CardTitle>
            <CardDescription>
              Score = raw × multiplier + bonus. Give a newcomer ×3, or let someone on leave sit out. Teammates see only the adjusted score.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col divide-y">
            {[...people].sort((a, b) => a.name.localeCompare(b.name)).map((s) => {
              const raw = score(rule, s);
              const adj = c.adjustments.find((a) => a.userId === s.userId);
              return (
                <div key={s.userId} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="font-bold">{s.name}</span>
                    <span className="text-muted-foreground tabular-nums">raw {raw === null ? "no data yet" : formatScore(rule, raw)}</span>
                  </div>
                  <AdjustmentForm
                    competitionId={c.id}
                    userId={s.userId}
                    initial={{ multiplier: adj?.multiplier ?? 1, bonus: adj?.bonus ?? 0, excluded: adj?.excluded ?? false, note: adj?.note ?? null }}
                  />
                </div>
              );
            })}
          </CardContent>
        </Card>
      </PageBody>
    </>
  );
}
