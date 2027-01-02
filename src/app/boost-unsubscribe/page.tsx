import { Suspense } from "react";
import Link from "next/link";
import { MailX } from "lucide-react";
import { BrandScreen } from "@/components/brand-screen";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { resolveUnsubscribe } from "@/lib/boost/nudges";
import { db } from "@/lib/db";
import { unsubscribeFromBoost } from "./actions";

// The link at the bottom of every boost email. It works without signing in and shows nothing about
// the person or workspace, so a forwarded email reveals nothing.
export default function BoostUnsubscribePage({ searchParams }: PageProps<"/boost-unsubscribe">) {
  return (
    <BrandScreen>
      <Suspense>
        <Unsubscribe searchParams={searchParams} />
      </Suspense>
    </BrandScreen>
  );
}

async function Unsubscribe({ searchParams }: Pick<PageProps<"/boost-unsubscribe">, "searchParams">) {
  const params = await searchParams;
  const token = typeof params.t === "string" ? params.t : "";
  const target = await resolveUnsubscribe(token);
  const [member, pref] = target
    ? await Promise.all([
        db.member.findUnique({ where: { organizationId_userId: target }, select: { id: true } }),
        db.boostPreference.findUnique({ where: { organizationId_userId: target }, select: { emails: true, nudges: true } }),
      ])
    : [null, null];
  const valid = !!target;
  // What's stored decides, not the URL: off when they turned emails or all nudges off, or left the team.
  const done = valid && (!member || pref?.emails === false || pref?.nudges === false);

  return (
    <Card>
      <CardHeader className="text-center">
        <MailX className="mx-auto mb-2 size-8 text-muted-foreground" />
        <CardTitle className="font-display text-xl">{done ? "You're unsubscribed" : valid ? "Stop teammate boost emails?" : "This link doesn't work"}</CardTitle>
        <CardDescription>
          {done
            ? "You won't get teammate boost emails from this workspace. Teammates' new posts still show on the Boost page, where you can turn emails back on."
            : valid
              ? "You'll stop getting emails when a teammate posts. Their new posts still show on the Boost page in goodfolk."
              : "Sign in to goodfolk and turn off boost emails on the Boost page."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {valid && !done ? (
          <form action={unsubscribeFromBoost}>
            <input type="hidden" name="t" value={token} />
            <Button type="submit" className="w-full">
              Stop boost emails
            </Button>
          </form>
        ) : (
          <Button variant="outline" className="w-full" render={<Link href="/boost#preferences" />} nativeButton={false}>
            Open Boost in goodfolk
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
