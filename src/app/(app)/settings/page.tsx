import { PageBody, PageHeader } from "@/components/page-header";
import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { discoverProviders } from "@/lib/discover/provider";
import { generatorLabel } from "@/lib/ideas/generator";
import { getWorkspaceSettings } from "@/lib/settings";
import { HiddenAuthors, MessagingForm, NicheForm } from "./settings-forms";
import { BoostSettingsSection } from "../boost/settings-section";

// Workspace settings, admins only: the company messaging behind everyone's ideas, and the niche
// Discover searches.
export default async function SettingsPage() {
  const { organizationId, organization } = await requireAdmin();
  const settings = await getWorkspaceSettings(organizationId);
  const hidden = await Promise.all(
    settings.hiddenAuthors.map(async (key) => {
      const post = await db.discoverPost.findFirst({ where: { organizationId, authorKey: key }, select: { authorName: true, network: true } });
      return { key, name: post?.authorName ?? key.replace(/^[a-z]+:/, ""), network: post?.network ?? null };
    }),
  );
  const providers = discoverProviders();

  return (
    <>
      <PageHeader title="Settings" description={`How ${organization.name} talks about itself, and the market Discover watches.`} />
      <PageBody>
        <MessagingForm
          initial={{
            companyDescription: settings.companyDescription ?? "",
            audience: settings.audience ?? "",
            talkingPoints: settings.talkingPoints.join("\n"),
            avoidTopics: settings.avoidTopics.join("\n"),
          }}
          generator={process.env.AI_GATEWAY_API_KEY ? generatorLabel("ai") : generatorLabel("builtin")}
        />
        <NicheForm
          initial={{
            nicheTopics: settings.nicheTopics.join("\n"),
            nicheKeywords: settings.nicheKeywords.join("\n"),
            watchedAccounts: settings.watchedAccounts.join("\n"),
          }}
          sources={providers.map((p) => p.label).join(" and ")}
          example={providers.some((p) => p.example)}
        />
        {hidden.length > 0 && <HiddenAuthors authors={hidden} />}
        <BoostSettingsSection organizationId={organizationId} />
      </PageBody>
    </>
  );
}
