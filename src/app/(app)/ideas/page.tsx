import { PageBody, PageHeader } from "@/components/page-header";
import { Badge } from "@/components/ui/badge";
import { getMember } from "@/lib/auth";
import { db } from "@/lib/db";
import { generatorLabel } from "@/lib/ideas/generator";
import type { Network } from "@/lib/networks";
import { getWorkspaceSettings } from "@/lib/settings";
import { PillarBoard, ProfileForm } from "./ideas-board";

// A teammate's own content pillars and post ideas. Private: admins see pillar names on Team only.
export default async function IdeasPage() {
  const { user, organizationId, isAdmin } = await getMember();
  const [profile, pillars, settings] = await Promise.all([
    db.employeeProfile.findUnique({ where: { organizationId_userId: { organizationId, userId: user.id } } }),
    db.contentPillar.findMany({
      where: { organizationId, userId: user.id },
      orderBy: [{ position: "asc" }, { createdAt: "asc" }],
      include: { ideas: { where: { status: "new" }, orderBy: [{ createdAt: "asc" }, { id: "asc" }] } },
    }),
    getWorkspaceSettings(organizationId),
  ]);
  const messagingSet = Boolean(settings.companyDescription || settings.audience || settings.talkingPoints.length);

  return (
    <>
      <PageHeader
        title="Ideas"
        description="Pick 3 to 5 things you post about, and goodfolk keeps ideas coming for each. Only you see these."
        actions={<Badge variant="outline">Ideas by {generatorLabel(process.env.AI_GATEWAY_API_KEY ? "ai" : "builtin")}</Badge>}
      />
      <PageBody>
        <ProfileForm initial={{ role: profile?.role ?? "", interests: profile?.interests ?? "" }} messagingSet={messagingSet} isAdmin={isAdmin} />
        <PillarBoard
          pillars={pillars.map((p) => ({
            id: p.id,
            name: p.name,
            description: p.description,
            ideas: p.ideas.map((i) => ({ id: i.id, network: i.network as Network, angle: i.angle, hook: i.hook, text: i.text, generator: generatorLabel(i.generator as "ai" | "builtin") })),
          }))}
          hasProfile={Boolean(profile?.role || profile?.interests)}
        />
      </PageBody>
    </>
  );
}
