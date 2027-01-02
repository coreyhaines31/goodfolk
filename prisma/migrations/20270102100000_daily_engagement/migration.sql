-- CreateTable
CREATE TABLE "EngageTarget" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "handle" TEXT NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "fetchedAt" TIMESTAMP(3),
    "error" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EngageTarget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EngagePost" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "authorHandle" TEXT,
    "text" TEXT NOT NULL,
    "postedAt" TIMESTAMP(3) NOT NULL,
    "fetchedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EngagePost_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EngageItem" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "postKey" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "why" TEXT,
    "network" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "authorHandle" TEXT,
    "text" TEXT NOT NULL,
    "postedAt" TIMESTAMP(3) NOT NULL,
    "discoverPostId" TEXT,
    "engagePostId" TEXT,
    "draft" TEXT NOT NULL,
    "comment" TEXT NOT NULL,
    "generator" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "position" INTEGER NOT NULL DEFAULT 0,
    "actedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EngageItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EngageTarget_organizationId_network_handle_key" ON "EngageTarget"("organizationId", "network", "handle");

-- CreateIndex
CREATE INDEX "EngagePost_organizationId_postedAt_idx" ON "EngagePost"("organizationId", "postedAt");

-- CreateIndex
CREATE UNIQUE INDEX "EngagePost_organizationId_network_externalId_key" ON "EngagePost"("organizationId", "network", "externalId");

-- CreateIndex
CREATE INDEX "EngageItem_organizationId_userId_day_idx" ON "EngageItem"("organizationId", "userId", "day");

-- CreateIndex
CREATE INDEX "EngageItem_organizationId_day_idx" ON "EngageItem"("organizationId", "day");

-- CreateIndex
CREATE UNIQUE INDEX "EngageItem_organizationId_userId_day_postKey_key" ON "EngageItem"("organizationId", "userId", "day", "postKey");

-- AddForeignKey
ALTER TABLE "EngageTarget" ADD CONSTRAINT "EngageTarget_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EngagePost" ADD CONSTRAINT "EngagePost_targetId_fkey" FOREIGN KEY ("targetId") REFERENCES "EngageTarget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EngageItem" ADD CONSTRAINT "EngageItem_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EngageItem" ADD CONSTRAINT "EngageItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

