-- CreateTable
CREATE TABLE "EngagerText" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "shareId" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "engagerKey" TEXT NOT NULL,
    "engagerName" TEXT NOT NULL,
    "engagerHandle" TEXT,
    "engagerUrl" TEXT,
    "engagerHeadline" TEXT,
    "commentText" TEXT NOT NULL,
    "engagedAt" TIMESTAMP(3),
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EngagerText_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EngagerText_organizationId_engagedAt_idx" ON "EngagerText"("organizationId", "engagedAt");

-- CreateIndex
CREATE INDEX "EngagerText_organizationId_firstSeenAt_idx" ON "EngagerText"("organizationId", "firstSeenAt");

-- CreateIndex
CREATE UNIQUE INDEX "EngagerText_shareId_externalId_key" ON "EngagerText"("shareId", "externalId");

-- AddForeignKey
ALTER TABLE "EngagerText" ADD CONSTRAINT "EngagerText_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EngagerText" ADD CONSTRAINT "EngagerText_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "Share"("id") ON DELETE CASCADE ON UPDATE CASCADE;

