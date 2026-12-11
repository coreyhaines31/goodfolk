import { Medal, TrendingUp } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Card, CardContent } from "@/components/ui/card";
import { initials } from "@/lib/format";
import { formatScore, rules, type Rule, type Standing } from "@/lib/metrics";
import { cn } from "@/lib/utils";

// Ribbon ink, never action colors.
const medal = ["text-foreground", "text-overprint dark:text-muted-foreground", "text-aqua"];

// A friendly scoreboard. The top half shows rank, score, and the gap to the person ahead. Below
// the middle nobody has a public rank: they're listed by name, and the viewer sees only their own
// score and what it takes to pass the next person.
export function Standings({ rule, standings, meId, full = false }: { rule: Rule; standings: Standing[]; meId: string; full?: boolean }) {
  if (standings.length === 0) return <p className="text-sm text-muted-foreground">Standings appear once the competition starts.</p>;
  const cut = full ? standings.length : standings[Math.ceil(standings.length / 2) - 1].rank;
  const ranked = standings.filter((s) => s.rank <= cut);
  const climbing = standings.filter((s) => s.rank > cut).sort((a, b) => a.name.localeCompare(b.name));
  const me = climbing.find((s) => s.userId === meId);
  const nameAhead = (s: Standing) => standings.findLast((r) => r.score > s.score)?.name.split(" ")[0];
  const fmt = (v: number) => formatScore(rule, v);

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardContent className="flex flex-col divide-y">
          {ranked.map((s) => (
            <div key={s.userId} className={cn("flex items-center gap-4 py-3 first:pt-0 last:pb-0", s.userId === meId && "font-bold")}>
              <div className="flex w-8 justify-center">
                {s.rank <= 3 && s.score > 0 ? (
                  <Medal className={cn("size-5", medal[s.rank - 1])} aria-label={`Rank ${s.rank}`} />
                ) : (
                  <span className="font-score text-xl text-muted-foreground">{s.rank}</span>
                )}
              </div>
              <Person s={s} you={s.userId === meId} />
              <div className="text-right">
                <div className="font-score text-2xl leading-none">{fmt(s.score)}</div>
                <div className="mt-1 text-xs font-normal text-muted-foreground">
                  {s.gapToNext === null ? (s.rank === 1 && s.score > 0 ? "Out in front" : "") : `${fmt(s.gapToNext)} behind ${nameAhead(s)}`}
                </div>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {me && (
        <Card className="border-l-4 border-l-aqua">
          <CardContent className="flex items-center gap-4">
            <TrendingUp className="size-5 shrink-0" />
            <div className="flex-1">
              <div className="font-bold">
                You&apos;re at {fmt(me.score)} {rules[rule].unit === "%" ? "" : me.score === 1 ? rules[rule].unit.replace(/s$/, "") : rules[rule].unit}
              </div>
              <div className="text-sm text-muted-foreground">
                {me.gapToNext !== null ? `${fmt(me.gapToNext)} more to pass ${nameAhead(me)}.` : "Your first one puts you on the board."}
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {climbing.length > 0 && (
        <div>
          <h3 className="font-eyebrow mb-2 text-xs text-muted-foreground">Still climbing</h3>
          <div className="flex flex-wrap gap-2">
            {climbing.map((s) => (
              <span key={s.userId} className="inline-flex items-center gap-2 rounded-full border bg-card py-1 pr-3 pl-1 text-sm">
                <Avatar size="sm">
                  {s.image && <AvatarImage src={s.image} alt={s.name} />}
                  <AvatarFallback>{initials(s.name)}</AvatarFallback>
                </Avatar>
                {s.name}
                {s.userId === meId && <span className="text-muted-foreground">(you)</span>}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Person({ s, you }: { s: Standing; you: boolean }) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <Avatar size="sm">
        {s.image && <AvatarImage src={s.image} alt={s.name} />}
        <AvatarFallback>{initials(s.name)}</AvatarFallback>
      </Avatar>
      <span className="truncate">
        {s.name}
        {you && <span className="ml-1.5 font-normal text-muted-foreground">(you)</span>}
      </span>
    </div>
  );
}
