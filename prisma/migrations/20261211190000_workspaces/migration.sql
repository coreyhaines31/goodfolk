-- Workspaces. Existing installs had one team per database: that team becomes the first
-- workspace, its earliest admin becomes the owner, and every post and share moves into it.

-- AlterTable
ALTER TABLE "Post" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "Share" ADD COLUMN     "organizationId" TEXT;

-- AlterTable
ALTER TABLE "session" ADD COLUMN     "activeOrganizationId" TEXT;

-- CreateTable
CREATE TABLE "organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "logo" TEXT,
    "metadata" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "member" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "member_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invitation" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" TEXT,
    "status" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "inviterId" TEXT NOT NULL,

    CONSTRAINT "invitation_pkey" PRIMARY KEY ("id")
);

-- Move the existing team into its own workspace
INSERT INTO "organization" ("id", "name", "slug", "createdAt")
SELECT 'org_default', 'My team', 'my-team', CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "user");

INSERT INTO "member" ("id", "organizationId", "userId", "role", "createdAt")
SELECT 'mem_' || u."id", 'org_default', u."id",
       CASE
         WHEN u."id" = (SELECT "id" FROM "user" WHERE "role" = 'admin' ORDER BY "createdAt", "id" LIMIT 1) THEN 'owner'
         WHEN u."role" = 'admin' THEN 'admin'
         ELSE 'member'
       END,
       u."createdAt"
FROM "user" u;

UPDATE "Post" SET "organizationId" = 'org_default';
UPDATE "Share" SET "organizationId" = 'org_default';
UPDATE "session" SET "activeOrganizationId" = 'org_default' WHERE EXISTS (SELECT 1 FROM "organization" WHERE "id" = 'org_default');

ALTER TABLE "Post" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "Share" ALTER COLUMN "organizationId" SET NOT NULL;
ALTER TABLE "user" DROP COLUMN "role";

-- CreateIndex
CREATE UNIQUE INDEX "organization_slug_key" ON "organization"("slug");

-- CreateIndex
CREATE INDEX "member_userId_idx" ON "member"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "member_organizationId_userId_key" ON "member"("organizationId", "userId");

-- CreateIndex
CREATE INDEX "invitation_organizationId_idx" ON "invitation"("organizationId");

-- CreateIndex
CREATE INDEX "invitation_email_idx" ON "invitation"("email");

-- CreateIndex
CREATE INDEX "Post_organizationId_createdAt_idx" ON "Post"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "Share_organizationId_createdAt_idx" ON "Share"("organizationId", "createdAt");

-- AddForeignKey
ALTER TABLE "member" ADD CONSTRAINT "member_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "member" ADD CONSTRAINT "member_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitation" ADD CONSTRAINT "invitation_inviterId_fkey" FOREIGN KEY ("inviterId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Post" ADD CONSTRAINT "Post_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Share" ADD CONSTRAINT "Share_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;

