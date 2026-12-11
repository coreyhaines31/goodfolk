import { NetworkIcon } from "@/components/network-icon";
import { PageBody, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { Card, CardAction, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { configuredNetworks, getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { daysUntil } from "@/lib/format";
import { networks, type Network } from "@/lib/networks";
import { ConnectButtons, LinkedinUrlForm } from "./connect-buttons";

const about: Record<Network, string> = {
  linkedin: "Post to your LinkedIn profile. LinkedIn asks you to reconnect every 60 days.",
  twitter: "Post to your X account. You stay connected until you disconnect.",
};

export default async function ConnectionsPage() {
  const { user } = await getMember();
  const profile = await db.user.findUnique({ where: { id: user.id }, select: { linkedinUrl: true } });
  const accounts = await db.account.findMany({
    where: { userId: user.id, providerId: { in: ["linkedin", "twitter"] } },
    select: { providerId: true, accessTokenExpiresAt: true },
  });

  return (
    <>
      <PageHeader
        title="Connections"
        description="Connect your accounts and goodfolk posts for you in one click. You can always use “Open in…” instead."
      />
      <PageBody>
        <div className="grid gap-4 md:grid-cols-2">
          {(Object.keys(networks) as Network[]).map((net) => {
            const account = accounts.find((a) => a.providerId === net);
            const configured = configuredNetworks.includes(net);
            // Only LinkedIn tokens really expire; X tokens refresh on their own.
            const days = net === "linkedin" && account?.accessTokenExpiresAt ? daysUntil(account.accessTokenExpiresAt) : null;
            return (
              <Card key={net}>
                <CardHeader>
                  <div className="mb-2 flex size-10 items-center justify-center rounded-lg border bg-muted/40">
                    <NetworkIcon network={net} className="size-5" />
                  </div>
                  <CardTitle>{networks[net].label}</CardTitle>
                  <CardDescription>{about[net]}</CardDescription>
                  <CardAction>
                    {!configured ? (
                      <Badge variant="outline">Not set up</Badge>
                    ) : !account ? (
                      <Badge variant="outline">Not connected</Badge>
                    ) : days !== null && days <= 0 ? (
                      <Badge variant="destructive">Expired</Badge>
                    ) : days !== null && days <= 7 ? (
                      <Badge variant="caution">Expires in {days}d</Badge>
                    ) : (
                      <Badge variant="go">Connected</Badge>
                    )}
                  </CardAction>
                </CardHeader>
                <CardFooter className="justify-between gap-2">
                  {configured ? (
                    <ConnectButtons network={net} connected={Boolean(account)} />
                  ) : (
                    <p className="text-sm text-muted-foreground">An admin needs to add the {networks[net].label} app keys.</p>
                  )}
                  {days !== null && days > 7 && <span className="text-xs text-muted-foreground">Renew in {days} days</span>}
                </CardFooter>
                {net === "linkedin" && account && <LinkedinUrlForm current={profile?.linkedinUrl ?? ""} />}
              </Card>
            );
          })}
        </div>
      </PageBody>
    </>
  );
}
