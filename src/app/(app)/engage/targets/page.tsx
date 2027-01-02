import { PageBody, PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { canRead, targetKey } from "@/lib/engage/sources";
import { timeAgo } from "@/lib/format";
import type { Network } from "@/lib/networks";
import { AddTargetsForm, TargetList } from "./targets-forms";

// Admins only: the target accounts and prospects whose recent posts go on everyone's Engage list,
// on top of Discover's niche.
export default async function EngageTargetsPage() {
  const { organizationId } = await requireAdmin();
  const targets = await db.engageTarget.findMany({
    where: { organizationId },
    orderBy: [{ kind: "asc" }, { createdAt: "asc" }],
    include: { _count: { select: { posts: true } } },
  });

  return (
    <>
      <PageHeader
        title="Engage targets"
        description="Accounts your team should engage with. Their recent posts go on everyone's Engage list, on top of Discover's niche. Prospects come first."
      />
      <PageBody>
        <AddTargetsForm />
        <TargetList
          targets={targets.map((t) => ({
            id: t.id,
            kind: t.kind as "target" | "prospect",
            network: t.network as Network,
            handle: t.handle,
            note: t.note,
            posts: t._count.posts,
            status: !canRead(t.network)
              ? { kind: "needs-key", text: `Needs ${targetKey[t.network as Network]}` }
              : t.error
                ? { kind: "error", text: t.error }
                : t.fetchedAt
                  ? { kind: "ok", text: `Read ${timeAgo(t.fetchedAt)}` }
                  : { kind: "ok", text: "Not read yet" },
          }))}
        />
      </PageBody>
    </>
  );
}
