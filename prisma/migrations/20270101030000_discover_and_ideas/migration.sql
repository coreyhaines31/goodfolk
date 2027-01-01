-- AlterTable
ALTER TABLE "ScheduledShare" ADD COLUMN     "draftId" TEXT,
ALTER COLUMN "postId" DROP NOT NULL;

-- AlterTable
ALTER TABLE "Share" ADD COLUMN     "draftId" TEXT,
ALTER COLUMN "postId" DROP NOT NULL;

-- CreateTable
CREATE TABLE "WorkspaceSettings" (
    "organizationId" TEXT NOT NULL,
    "nicheTopics" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "nicheKeywords" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "watchedAccounts" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "hiddenAuthors" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "companyDescription" TEXT,
    "audience" TEXT,
    "talkingPoints" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "avoidTopics" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "discoverSources" TEXT,
    "discoverRefreshedAt" TIMESTAMP(3),
    "discoverError" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WorkspaceSettings_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "DiscoverPost" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "authorHandle" TEXT,
    "authorUrl" TEXT,
    "authorKey" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "topic" TEXT,
    "postedAt" TIMESTAMP(3) NOT NULL,
    "likes" INTEGER NOT NULL,
    "comments" INTEGER NOT NULL,
    "reposts" INTEGER NOT NULL,
    "impressions" INTEGER,
    "metric" TEXT NOT NULL,
    "authorMedian" DOUBLE PRECISION NOT NULL,
    "breakout" DOUBLE PRECISION NOT NULL,
    "hiddenAt" TIMESTAMP(3),
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiscoverPost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DiscoverReaction" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "discoverPostId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DiscoverReaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmployeeProfile" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT,
    "interests" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmployeeProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentPillar" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContentPillar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PostIdea" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "pillarId" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "angle" TEXT NOT NULL,
    "hook" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "generator" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PostIdea_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Draft" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "inspiration" TEXT,
    "sourceUrl" TEXT,
    "discoverPostId" TEXT,
    "ideaId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Draft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DiscoverPost_organizationId_source_postedAt_idx" ON "DiscoverPost"("organizationId", "source", "postedAt");

-- CreateIndex
CREATE UNIQUE INDEX "DiscoverPost_organizationId_source_externalId_key" ON "DiscoverPost"("organizationId", "source", "externalId");

-- CreateIndex
CREATE INDEX "DiscoverReaction_organizationId_userId_idx" ON "DiscoverReaction"("organizationId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "DiscoverReaction_discoverPostId_userId_key" ON "DiscoverReaction"("discoverPostId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeProfile_organizationId_userId_key" ON "EmployeeProfile"("organizationId", "userId");

-- CreateIndex
CREATE INDEX "ContentPillar_organizationId_userId_idx" ON "ContentPillar"("organizationId", "userId");

-- CreateIndex
CREATE INDEX "PostIdea_pillarId_status_idx" ON "PostIdea"("pillarId", "status");

-- CreateIndex
CREATE INDEX "Draft_organizationId_userId_updatedAt_idx" ON "Draft"("organizationId", "userId", "updatedAt");

-- AddForeignKey
ALTER TABLE "Share" ADD CONSTRAINT "Share_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "Draft"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduledShare" ADD CONSTRAINT "ScheduledShare_draftId_fkey" FOREIGN KEY ("draftId") REFERENCES "Draft"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WorkspaceSettings" ADD CONSTRAINT "WorkspaceSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscoverPost" ADD CONSTRAINT "DiscoverPost_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscoverReaction" ADD CONSTRAINT "DiscoverReaction_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscoverReaction" ADD CONSTRAINT "DiscoverReaction_discoverPostId_fkey" FOREIGN KEY ("discoverPostId") REFERENCES "DiscoverPost"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DiscoverReaction" ADD CONSTRAINT "DiscoverReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeProfile" ADD CONSTRAINT "EmployeeProfile_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmployeeProfile" ADD CONSTRAINT "EmployeeProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentPillar" ADD CONSTRAINT "ContentPillar_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentPillar" ADD CONSTRAINT "ContentPillar_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostIdea" ADD CONSTRAINT "PostIdea_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostIdea" ADD CONSTRAINT "PostIdea_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PostIdea" ADD CONSTRAINT "PostIdea_pillarId_fkey" FOREIGN KEY ("pillarId") REFERENCES "ContentPillar"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Draft" ADD CONSTRAINT "Draft_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Draft" ADD CONSTRAINT "Draft_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Draft" ADD CONSTRAINT "Draft_discoverPostId_fkey" FOREIGN KEY ("discoverPostId") REFERENCES "DiscoverPost"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Draft" ADD CONSTRAINT "Draft_ideaId_fkey" FOREIGN KEY ("ideaId") REFERENCES "PostIdea"("id") ON DELETE SET NULL ON UPDATE CASCADE;

