-- CreateEnum
CREATE TYPE "AnalyticsDayStatus" AS ENUM ('OPEN', 'FINALIZED', 'PURGED');

-- CreateTable
CREATE TABLE "AnalyticsRetentionPolicy" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "rawRetentionDays" INTEGER,
    "lateEventWindowHours" INTEGER NOT NULL DEFAULT 24,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnalyticsRetentionPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnalyticsDayState" (
    "id" TEXT NOT NULL,
    "workspaceId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "status" "AnalyticsDayStatus" NOT NULL DEFAULT 'OPEN',
    "expectedTotalClicks" INTEGER NOT NULL DEFAULT 0,
    "expectedUniqueClicks" INTEGER NOT NULL DEFAULT 0,
    "expectedBotClicks" INTEGER NOT NULL DEFAULT 0,
    "rawEventCount" INTEGER NOT NULL DEFAULT 0,
    "deletedRawCount" INTEGER NOT NULL DEFAULT 0,
    "finalizedAt" TIMESTAMP(3),
    "purgedAt" TIMESTAMP(3),
    "lastVerifiedAt" TIMESTAMP(3),
    "lastError" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AnalyticsDayState_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AnalyticsRetentionPolicy_workspaceId_key" ON "AnalyticsRetentionPolicy"("workspaceId");

-- CreateIndex
CREATE UNIQUE INDEX "AnalyticsDayState_workspaceId_date_key" ON "AnalyticsDayState"("workspaceId", "date");

-- CreateIndex
CREATE INDEX "AnalyticsDayState_workspaceId_status_date_idx" ON "AnalyticsDayState"("workspaceId", "status", "date");

-- CreateIndex
CREATE INDEX "AnalyticsDayState_date_status_idx" ON "AnalyticsDayState"("date", "status");

-- AddForeignKey
ALTER TABLE "AnalyticsRetentionPolicy" ADD CONSTRAINT "AnalyticsRetentionPolicy_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnalyticsDayState" ADD CONSTRAINT "AnalyticsDayState_workspaceId_fkey" FOREIGN KEY ("workspaceId") REFERENCES "Workspace"("id") ON DELETE CASCADE ON UPDATE CASCADE;
