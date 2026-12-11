"use client";

import { useState, useTransition } from "react";
import { Loader2, Trash2, Trophy } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { createCompetition, deleteCompetition, setAdjustment } from "./actions";

const ruleItems = [
  { value: "posts", label: "Posts published", hint: "Rewards showing up. Fair for everyone from day one." },
  { value: "impressions", label: "Impressions", hint: "Raw reach. Favors big audiences. X only for now." },
  { value: "likes", label: "Likes, comments, and reposts", hint: "Raw engagement across both networks." },
  { value: "impressions_per_follower", label: "Impressions per follower", hint: "Reach relative to audience, so small accounts can win. X only for now." },
  { value: "engagement_rate", label: "Engagement rate", hint: "Engagements per impression. X only for now." },
  { value: "follower_growth", label: "Follower growth", hint: "New followers in the period." },
  { value: "follower_growth_pct", label: "Follower growth (%)", hint: "Growth relative to where you started. Best for mixed audiences." },
];
const networkItems = [
  { value: "all", label: "LinkedIn and X" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "twitter", label: "X" },
];

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function preset(kind: "week" | "month") {
  const now = new Date();
  if (kind === "month") {
    return { startsOn: iso(new Date(now.getFullYear(), now.getMonth(), 1)), endsOn: iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)) };
  }
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
  return { startsOn: iso(monday), endsOn: iso(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6)) };
}

export function NewCompetitionForm() {
  const [period, setPeriod] = useState(() => preset("month"));
  const [rule, setRule] = useState("posts");
  const [network, setNetwork] = useState("all");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function submit(form: FormData) {
    setError(null);
    start(async () => {
      const result = await createCompetition({
        name: String(form.get("name")),
        prize: String(form.get("prize") ?? ""),
        rule: rule as "posts",
        network: network as "all",
        ...period,
      });
      if (result) setError(result);
    });
  }

  return (
    <form action={submit}>
      <Card>
        <CardHeader>
          <CardTitle className="font-display">New competition</CardTitle>
        </CardHeader>
        <CardContent>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="comp-name">Name</FieldLabel>
              <Input id="comp-name" name="name" required placeholder="January reach race" />
            </Field>
            <Field>
              <FieldLabel>Period</FieldLabel>
              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="outline" onClick={() => setPeriod(preset("week"))}>
                  This week
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setPeriod(preset("month"))}>
                  This month
                </Button>
                <Input type="date" aria-label="First day" className="w-auto" value={period.startsOn} onChange={(e) => setPeriod({ ...period, startsOn: e.target.value })} />
                <span className="text-muted-foreground">to</span>
                <Input type="date" aria-label="Last day" className="w-auto" value={period.endsOn} onChange={(e) => setPeriod({ ...period, endsOn: e.target.value })} />
              </div>
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field>
                <FieldLabel>Scoring rule</FieldLabel>
                <Select items={ruleItems} value={rule} onValueChange={(v) => setRule(String(v))}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {ruleItems.map((r) => (
                      <SelectItem key={r.value} value={r.value}>
                        {r.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldDescription>{ruleItems.find((r) => r.value === rule)?.hint}</FieldDescription>
              </Field>
              <Field>
                <FieldLabel>Networks</FieldLabel>
                <Select items={networkItems} value={network} onValueChange={(v) => setNetwork(String(v))}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {networkItems.map((n) => (
                      <SelectItem key={n.value} value={n.value}>
                        {n.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
            </div>
            <Field>
              <FieldLabel htmlFor="comp-prize">Prize</FieldLabel>
              <Input id="comp-prize" name="prize" placeholder="Lunch on the company" />
              <FieldDescription>Optional.</FieldDescription>
            </Field>
            {error && <FieldError>{error}</FieldError>}
          </FieldGroup>
        </CardContent>
        <CardFooter className="justify-end">
          <Button type="submit" variant="go" disabled={pending}>
            {pending ? <Loader2 className="animate-spin" /> : <Trophy />}
            Start competition
          </Button>
        </CardFooter>
      </Card>
    </form>
  );
}

export function AdjustmentForm({
  competitionId,
  userId,
  initial,
}: {
  competitionId: string;
  userId: string;
  initial: { multiplier: number; bonus: number; excluded: boolean; note: string | null };
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  function submit(form: FormData) {
    setError(null);
    start(async () => {
      const result = await setAdjustment(competitionId, userId, {
        multiplier: Number(form.get("multiplier")),
        bonus: Number(form.get("bonus")),
        excluded: form.get("excluded") === "on",
        note: String(form.get("note") ?? ""),
      });
      if (result) setError(result);
      else toast.success("Adjustment saved");
    });
  }
  return (
    <form action={submit} className="flex flex-wrap items-center gap-2">
      <Input name="multiplier" type="number" step="0.1" min="0" defaultValue={initial.multiplier} aria-label="Multiplier" className="w-20" />
      <Input name="bonus" type="number" step="any" defaultValue={initial.bonus} aria-label="Bonus" className="w-20" />
      <label className="flex items-center gap-1.5 text-sm">
        <input type="checkbox" name="excluded" defaultChecked={initial.excluded} className="size-4 accent-primary" />
        Sit out
      </label>
      <Input name="note" defaultValue={initial.note ?? ""} placeholder="Why (only admins see this)" aria-label="Note" className="min-w-40 flex-1" />
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        Save
      </Button>
      {error && <FieldError className="basis-full">{error}</FieldError>}
    </form>
  );
}

export function DeleteCompetitionButton({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="destructive"
      disabled={pending}
      onClick={() => {
        if (confirm("Delete this competition? Everyone's numbers stay; only the competition goes.")) start(() => deleteCompetition(id));
      }}
    >
      <Trash2 />
      Delete
    </Button>
  );
}
