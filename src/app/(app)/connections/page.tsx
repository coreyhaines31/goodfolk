import { configuredNetworks, getUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { networks, type Network } from "@/lib/networks";
import { Card, CardContent } from "@/components/ui/card";
import { ConnectButtons } from "./connect-buttons";

export default async function ConnectionsPage() {
  const user = await getUser();
  const accounts = await db.account.findMany({
    where: { userId: user.id, providerId: { in: ["linkedin", "twitter"] } },
    select: { providerId: true, accessTokenExpiresAt: true },
  });

  return (
    <>
      <h1 className="mb-2 text-2xl font-bold">Your accounts</h1>
      <p className="mb-6 text-muted-foreground">
        Connect once and goodfolk posts for you in one click. &ldquo;Open in…&rdquo; always works too, with no connection.
      </p>
      <div className="space-y-4">
        {(Object.keys(networks) as Network[]).map((net) => {
          const account = accounts.find((a) => a.providerId === net);
          const configured = configuredNetworks.includes(net);
          let status = "Not connected";
          if (!configured) status = "Not set up by your admin yet";
          else if (account && net === "linkedin" && account.accessTokenExpiresAt)
            status = `Connected · expires ${account.accessTokenExpiresAt.toISOString().slice(0, 10)}`;
          else if (account) status = "Connected";
          return (
            <Card key={net}>
              <CardContent className="flex items-center justify-between gap-4">
                <div>
                  <p className="font-semibold">{networks[net].label}</p>
                  <p className="text-sm text-muted-foreground">{status}</p>
                </div>
                {configured && <ConnectButtons network={net} connected={Boolean(account)} />}
              </CardContent>
            </Card>
          );
        })}
      </div>
    </>
  );
}
