import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { networks, type Network } from "@/lib/networks";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { InviteForm, ResendLinkButton } from "./team-forms";

export default async function TeamPage() {
  await requireAdmin();
  const members = await db.user.findMany({
    orderBy: { name: "asc" },
    include: {
      accounts: { where: { providerId: { in: ["linkedin", "twitter"] } }, select: { providerId: true } },
      _count: { select: { shares: true } },
    },
  });

  return (
    <>
      <h1 className="mb-6 text-2xl font-bold">Team</h1>
      <InviteForm />
      <Table className="mt-6 rounded-md border bg-background">
        <TableHeader>
          <TableRow>
            <TableHead>Name</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Role</TableHead>
            <TableHead>Connected</TableHead>
            <TableHead>Shares</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {members.map((m) => (
            <TableRow key={m.id}>
              <TableCell>{m.name}</TableCell>
              <TableCell>{m.email}</TableCell>
              <TableCell className="capitalize">{m.role}</TableCell>
              <TableCell>{m.accounts.map((a) => networks[a.providerId as Network].label).join(", ") || "—"}</TableCell>
              <TableCell>{m._count.shares}</TableCell>
              <TableCell className="text-right">
                <ResendLinkButton email={m.email} />
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}
