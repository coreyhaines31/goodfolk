-- CreateTable
CREATE TABLE "Engagement" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "shareId" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "engagerKey" TEXT NOT NULL,
    "engagerName" TEXT NOT NULL,
    "engagerHandle" TEXT,
    "engagerUrl" TEXT,
    "engagerHeadline" TEXT,
    "commentText" TEXT,
    "engagedAt" TIMESTAMP(3),
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Engagement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EngagerSync" (
    "shareId" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "syncedAt" TIMESTAMP(3) NOT NULL,
    "note" TEXT,
    "error" TEXT,

    CONSTRAINT "EngagerSync_pkey" PRIMARY KEY ("shareId")
);

-- CreateIndex
CREATE INDEX "Engagement_organizationId_engagedAt_idx" ON "Engagement"("organizationId", "engagedAt");

-- CreateIndex
CREATE INDEX "Engagement_organizationId_firstSeenAt_idx" ON "Engagement"("organizationId", "firstSeenAt");

-- CreateIndex
CREATE UNIQUE INDEX "Engagement_shareId_kind_engagerKey_key" ON "Engagement"("shareId", "kind", "engagerKey");

-- CreateIndex
CREATE INDEX "EngagerSync_organizationId_syncedAt_idx" ON "EngagerSync"("organizationId", "syncedAt");

-- AddForeignKey
ALTER TABLE "Engagement" ADD CONSTRAINT "Engagement_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Engagement" ADD CONSTRAINT "Engagement_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "Share"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EngagerSync" ADD CONSTRAINT "EngagerSync_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "Share"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EngagerSync" ADD CONSTRAINT "EngagerSync_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

