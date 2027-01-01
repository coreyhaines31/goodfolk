import { notFound } from "next/navigation";
import { PageBody, PageHeader } from "@/components/page-header";
import { configuredNetworks, getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import type { Network } from "@/lib/networks";
import { DraftEditor } from "./draft-editor";

// A teammate's own draft. Only its author can open it; admins can't.
export default async function DraftPage({ params }: PageProps<"/drafts/[id]">) {
  const { id } = await params;
  const { user, organizationId } = await getMember();
  const [draft, accounts] = await Promise.all([
    db.draft.findFirst({
      where: { id, organizationId, userId: user.id },
      include: {
        scheduled: { where: { status: { in: ["scheduled", "posting", "failed"] } }, orderBy: { scheduledFor: "asc" }, take: 1 },
        shares: { orderBy: { createdAt: "desc" }, select: { id: true, network: true, method: true, externalUrl: true, createdAt: true } },
      },
    }),
    db.account.findMany({ where: { userId: user.id }, select: { providerId: true } }),
  ]);
  if (!draft) notFound();
  const connected = configuredNetworks.filter((n) => accounts.some((a) => a.providerId === n));
  const pending = draft.scheduled[0];

  return (
    <>
      <PageHeader title={draft.title} description="Your draft. Make it sound like you, then post it or schedule it. Nothing goes out until you do." />
      <PageBody>
        <DraftEditor
          draft={{
            id: draft.id,
            network: draft.network as Network,
            text: draft.text,
            inspiration: draft.inspiration,
            sourceUrl: draft.sourceUrl,
          }}
          scheduled={pending ? { id: pending.id, scheduledFor: pending.scheduledFor.toISOString(), status: pending.status, error: pending.error } : null}
          shares={draft.shares.map((s) => ({ ...s, network: s.network as Network, createdAt: s.createdAt.toISOString() }))}
          connected={connected}
        />
      </PageBody>
    </>
  );
}
