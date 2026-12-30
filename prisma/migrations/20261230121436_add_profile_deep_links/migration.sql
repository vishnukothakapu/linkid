/*
  Warnings:

  - You are about to drop the column `backgroundImage` on the `ProfileVersion` table. All the data in the column will be lost.
  - You are about to drop the column `bio` on the `ProfileVersion` table. All the data in the column will be lost.
  - You are about to drop the column `diffJson` on the `ProfileVersion` table. All the data in the column will be lost.
  - You are about to drop the column `image` on the `ProfileVersion` table. All the data in the column will be lost.
  - You are about to drop the column `name` on the `ProfileVersion` table. All the data in the column will be lost.
  - You are about to drop the column `themeColor` on the `ProfileVersion` table. All the data in the column will be lost.
  - You are about to drop the column `themeCustom` on the `ProfileVersion` table. All the data in the column will be lost.
  - You are about to drop the column `themeType` on the `ProfileVersion` table. All the data in the column will be lost.
  - You are about to drop the column `username` on the `ProfileVersion` table. All the data in the column will be lost.
  - You are about to drop the column `backgroundImage` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `bio` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `customDomain` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `enableEmailCapture` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `isVerified` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `layoutStyle` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `resumeDownloadCount` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `resumeUrl` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `seoDescription` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `seoTitle` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `theme` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `themeColor` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `themeCustom` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `themeType` on the `User` table. All the data in the column will be lost.
  - You are about to drop the column `username` on the `User` table. All the data in the column will be lost.
  - You are about to drop the `UserAlias` table. If the table is not empty, all the data it contains will be lost.

*/
-- DropForeignKey
ALTER TABLE "UserAlias" DROP CONSTRAINT "UserAlias_userId_fkey";

-- DropIndex
DROP INDEX "User_customDomain_key";

-- DropIndex
DROP INDEX "User_username_idx";

-- DropIndex
DROP INDEX "User_username_key";

-- AlterTable
ALTER TABLE "ProfileVersion" DROP COLUMN "backgroundImage",
DROP COLUMN "bio",
DROP COLUMN "diffJson",
DROP COLUMN "image",
DROP COLUMN "name",
DROP COLUMN "themeColor",
DROP COLUMN "themeCustom",
DROP COLUMN "themeType",
DROP COLUMN "username";

-- AlterTable
ALTER TABLE "User" DROP COLUMN "backgroundImage",
DROP COLUMN "bio",
DROP COLUMN "customDomain",
DROP COLUMN "enableEmailCapture",
DROP COLUMN "isVerified",
DROP COLUMN "layoutStyle",
DROP COLUMN "resumeDownloadCount",
DROP COLUMN "resumeUrl",
DROP COLUMN "seoDescription",
DROP COLUMN "seoTitle",
DROP COLUMN "theme",
DROP COLUMN "themeColor",
DROP COLUMN "themeCustom",
DROP COLUMN "themeType",
DROP COLUMN "username";

-- AlterTable
ALTER TABLE "Workspace" ALTER COLUMN "updatedAt" DROP DEFAULT;

-- DropTable
DROP TABLE "UserAlias";

-- CreateTable
CREATE TABLE "ProfileDeepLink" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "section" TEXT NOT NULL,
    "highlight" TEXT,
    "group" TEXT,
    "note" TEXT,
    "utmSource" TEXT,
    "utmMedium" TEXT,
    "utmCampaign" TEXT,
    "expiresAt" TIMESTAMP(3),
    "clicks" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProfileDeepLink_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProfileDeepLink_workspaceId_createdAt_idx" ON "ProfileDeepLink"("workspaceId", "createdAt");

-- AddForeignKey
ALTER TABLE "ProfileDeepLink" ADD CONSTRAINT "ProfileDeepLink_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
