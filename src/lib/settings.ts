import "server-only";
import { db } from "@/lib/db";

// A workspace's niche and company messaging. Workspaces that never saved settings get the defaults.
export async function getWorkspaceSettings(organizationId: string) {
  const settings = await db.workspaceSettings.findUnique({ where: { organizationId } });
  return (
    settings ?? {
      organizationId,
      nicheTopics: [] as string[],
      nicheKeywords: [] as string[],
      watchedAccounts: [] as string[],
      hiddenAuthors: [] as string[],
      companyDescription: null,
      audience: null,
      talkingPoints: [] as string[],
      avoidTopics: [] as string[],
      discoverSources: null,
      discoverRefreshedAt: null,
      discoverError: null,
      updatedAt: null,
    }
  );
}

export type WorkspaceSettings = Awaited<ReturnType<typeof getWorkspaceSettings>>;
