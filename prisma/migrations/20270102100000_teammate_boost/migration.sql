-- CreateTable
CREATE TABLE "BoostSettings" (
    "organizationId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoostSettings_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "BoostPreference" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emails" BOOLEAN NOT NULL DEFAULT true,
    "nudges" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoostPreference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoostNudge" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "shareId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "commentDraft" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'new',
    "emailStatus" TEXT,
    "emailedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoostNudge_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BoostPreference_organizationId_userId_key" ON "BoostPreference"("organizationId", "userId");

-- CreateIndex
CREATE INDEX "BoostNudge_organizationId_userId_createdAt_idx" ON "BoostNudge"("organizationId", "userId", "createdAt");

-- CreateIndex
CREATE INDEX "BoostNudge_emailStatus_createdAt_idx" ON "BoostNudge"("emailStatus", "createdAt");

-- CreateIndex
CREATE INDEX "BoostNudge_userId_emailedAt_idx" ON "BoostNudge"("userId", "emailedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BoostNudge_shareId_userId_key" ON "BoostNudge"("shareId", "userId");

-- AddForeignKey
ALTER TABLE "BoostSettings" ADD CONSTRAINT "BoostSettings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoostPreference" ADD CONSTRAINT "BoostPreference_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoostPreference" ADD CONSTRAINT "BoostPreference_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoostNudge" ADD CONSTRAINT "BoostNudge_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoostNudge" ADD CONSTRAINT "BoostNudge_shareId_fkey" FOREIGN KEY ("shareId") REFERENCES "Share"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoostNudge" ADD CONSTRAINT "BoostNudge_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
