import { NetworkIcon } from "@/components/network-icon";
import { PageBody, PageHeader } from "@/components/page-header";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { initials } from "@/lib/format";
import type { Network } from "@/lib/networks";
import { InviteDialog, MemberMenu } from "./team-forms";

export default async function TeamPage() {
  const { organizationId, user: me } = await requireAdmin();
  const memberships = await db.member.findMany({
    where: { organizationId },
    orderBy: { user: { name: "asc" } },
    select: {
      role: true,
      user: {
        include: {
          accounts: { where: { providerId: { in: ["linkedin", "twitter"] } }, select: { providerId: true } },
          _count: { select: { shares: { where: { organizationId } } } },
          sessions: { take: 1, select: { id: true } },
          // Admins see which pillars each person picked, never their ideas or drafts.
          pillars: { where: { organizationId }, orderBy: [{ position: "asc" }, { createdAt: "asc" }], select: { id: true, name: true } },
        },
      },
    },
  });
  const members = memberships.map((m) => ({ ...m.user, role: m.role }));

  return (
    <>
      <PageHeader
        title="Team"
        description="Invite teammates and see who's connected and sharing."
        actions={<InviteDialog />}
      />
      <PageBody>
        <Card>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Teammate</TableHead>
                  <TableHead>Role</TableHead>
                  <TableHead>Connected</TableHead>
                  <TableHead>Pillars</TableHead>
                  <TableHead className="text-right">Shares</TableHead>
                  <TableHead className="w-10" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {members.map((m) => (
                  <TableRow key={m.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <Avatar>
                          {m.image && <AvatarImage src={m.image} alt={m.name} />}
                          <AvatarFallback>{initials(m.name)}</AvatarFallback>
                        </Avatar>
                        <div className="grid leading-tight">
                          <span className="font-medium">{m.name}</span>
                          <span className="text-xs text-muted-foreground">{m.email}</span>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      {m.sessions.length === 0 ? (
                        <Badge variant="outline">Invited</Badge>
                      ) : (
                        <Badge variant={m.role === "member" ? "secondary" : "default"} className="capitalize">
                          {m.role}
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {m.accounts.length === 0 && <span className="text-muted-foreground">—</span>}
                        {m.accounts.map((a) => (
                          <NetworkIcon key={a.providerId} network={a.providerId as Network} />
                        ))}
                      </div>
                    </TableCell>
                    <TableCell className="max-w-64">
                      {m.pillars.length === 0 ? (
                        <span className="text-muted-foreground">—</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {m.pillars.map((p) => (
                            <Badge key={p.id} variant="outline" className="max-w-full truncate">
                              {p.name}
                            </Badge>
                          ))}
                        </div>
                      )}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{m._count.shares}</TableCell>
                    <TableCell>
                      {m.id !== me.id && <MemberMenu userId={m.id} email={m.email} name={m.name} />}
                    </TableCell>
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
