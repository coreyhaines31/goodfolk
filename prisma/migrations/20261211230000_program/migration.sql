-- AlterTable
ALTER TABLE "Share" ADD COLUMN     "comments" INTEGER,
ADD COLUMN     "externalId" TEXT,
ADD COLUMN     "impressions" INTEGER,
ADD COLUMN     "likes" INTEGER,
ADD COLUMN     "metricsAt" TIMESTAMP(3),
ADD COLUMN     "reposts" INTEGER,
ADD COLUMN     "text" TEXT;

-- AlterTable
ALTER TABLE "user" ADD COLUMN     "linkedinUrl" TEXT;

-- CreateTable
CREATE TABLE "ScheduledShare" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "postId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "scheduledFor" TIMESTAMP(3) NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "shareId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScheduledShare_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FollowerSample" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "followers" INTEGER NOT NULL,
    "sampledOn" DATE NOT NULL,

    CONSTRAINT "FollowerSample_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Competition" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "rule" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "prize" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Competition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompetitionAdjustment" (
    "id" TEXT NOT NULL,
    "competitionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "multiplier" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "bonus" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "excluded" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,

    CONSTRAINT "CompetitionAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ScheduledShare_status_scheduledFor_idx" ON "ScheduledShare"("status", "scheduledFor");

-- CreateIndex
CREATE INDEX "ScheduledShare_organizationId_userId_scheduledFor_idx" ON "ScheduledShare"("organizationId", "userId", "scheduledFor");

-- CreateIndex
CREATE UNIQUE INDEX "FollowerSample_userId_network_sampledOn_key" ON "FollowerSample"("userId", "network", "sampledOn");

-- CreateIndex
CREATE INDEX "Competition_organizationId_endsAt_idx" ON "Competition"("organizationId", "endsAt");

-- CreateIndex
CREATE UNIQUE INDEX "CompetitionAdjustment_competitionId_userId_key" ON "CompetitionAdjustment"("competitionId", "userId");

-- AddForeignKey
ALTER TABLE "ScheduledShare" ADD CONSTRAINT "ScheduledShare_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduledShare" ADD CONSTRAINT "ScheduledShare_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ScheduledShare" ADD CONSTRAINT "ScheduledShare_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FollowerSample" ADD CONSTRAINT "FollowerSample_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Competition" ADD CONSTRAINT "Competition_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompetitionAdjustment" ADD CONSTRAINT "CompetitionAdjustment_competitionId_fkey" FOREIGN KEY ("competitionId") REFERENCES "Competition"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompetitionAdjustment" ADD CONSTRAINT "CompetitionAdjustment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

