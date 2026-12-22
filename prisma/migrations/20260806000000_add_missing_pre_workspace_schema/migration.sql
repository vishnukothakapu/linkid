-- Several schema changes were made with `prisma db push` and never got a
-- migration: the LayoutStyle and Role enums, theme/layout/verification fields
-- on User, scheduling and PIN fields on Link, theme fields on drafts and
-- versions, and the UsernameHistory and Subscriber tables.
-- 20260812120000_add_team_workspaces_with_backfill depends on them, so
-- `prisma migrate deploy` failed on a fresh database with
-- `type "LayoutStyle" does not exist`.
--
-- This only runs on databases that have not reached the team workspaces
-- change yet (no "Workspace" table). Databases that are already past it,
-- like existing deployments, are left untouched. Inside, every statement
-- checks first, so objects that were already pushed are not created twice.

DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.tables
        WHERE table_schema = current_schema() AND table_name = 'Workspace'
    ) THEN
        RETURN;
    END IF;

    -- CreateEnum
    BEGIN
        CREATE TYPE "LayoutStyle" AS ENUM ('LIST', 'GRID');
    EXCEPTION
        WHEN duplicate_object THEN null;
    END;

    -- CreateEnum
    BEGIN
        CREATE TYPE "Role" AS ENUM ('USER', 'ADMIN');
    EXCEPTION
        WHEN duplicate_object THEN null;
    END;

    -- DropIndex
    DROP INDEX IF EXISTS "Link_userId_platform_key";

    -- AlterTable
    ALTER TABLE "Link" ADD COLUMN IF NOT EXISTS "alias" TEXT,
    ADD COLUMN IF NOT EXISTS "endDate" TIMESTAMP(3),
    ADD COLUMN IF NOT EXISTS "isSocialIcon" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "pinCode" TEXT,
    ADD COLUMN IF NOT EXISTS "startDate" TIMESTAMP(3);

    -- AlterTable
    ALTER TABLE "ProfileDraft" ADD COLUMN IF NOT EXISTS "themeColor" TEXT,
    ADD COLUMN IF NOT EXISTS "themeCustom" TEXT,
    ADD COLUMN IF NOT EXISTS "themeType" TEXT;

    -- AlterTable
    ALTER TABLE "ProfileVersion" ADD COLUMN IF NOT EXISTS "themeColor" TEXT,
    ADD COLUMN IF NOT EXISTS "themeCustom" TEXT,
    ADD COLUMN IF NOT EXISTS "themeType" TEXT;

    -- AlterTable
    ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "customDomain" TEXT,
    ADD COLUMN IF NOT EXISTS "enableEmailCapture" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "isVerified" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS "layoutStyle" "LayoutStyle" NOT NULL DEFAULT 'LIST',
    ADD COLUMN IF NOT EXISTS "role" "Role" NOT NULL DEFAULT 'USER',
    ADD COLUMN IF NOT EXISTS "theme" TEXT NOT NULL DEFAULT 'default',
    ADD COLUMN IF NOT EXISTS "themeColor" TEXT NOT NULL DEFAULT 'slate',
    ADD COLUMN IF NOT EXISTS "themeCustom" TEXT,
    ADD COLUMN IF NOT EXISTS "themeType" TEXT NOT NULL DEFAULT 'solid';

    -- CreateTable
    CREATE TABLE IF NOT EXISTS "UsernameHistory" (
        "id" TEXT NOT NULL,
        "previousUsername" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

        CONSTRAINT "UsernameHistory_pkey" PRIMARY KEY ("id")
    );

    -- CreateTable
    CREATE TABLE IF NOT EXISTS "Subscriber" (
        "id" TEXT NOT NULL,
        "email" TEXT NOT NULL,
        "userId" TEXT NOT NULL,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

        CONSTRAINT "Subscriber_pkey" PRIMARY KEY ("id")
    );

    -- CreateIndex
    CREATE UNIQUE INDEX IF NOT EXISTS "UsernameHistory_previousUsername_key" ON "UsernameHistory"("previousUsername");
    CREATE INDEX IF NOT EXISTS "Subscriber_userId_idx" ON "Subscriber"("userId");
    CREATE UNIQUE INDEX IF NOT EXISTS "Subscriber_email_userId_key" ON "Subscriber"("email", "userId");
    CREATE INDEX IF NOT EXISTS "Link_userId_idx" ON "Link"("userId");
    CREATE INDEX IF NOT EXISTS "Link_platform_idx" ON "Link"("platform");
    CREATE UNIQUE INDEX IF NOT EXISTS "User_customDomain_key" ON "User"("customDomain");
    CREATE INDEX IF NOT EXISTS "User_username_idx" ON "User"("username");

    -- AddForeignKey
    BEGIN
        ALTER TABLE "UsernameHistory" ADD CONSTRAINT "UsernameHistory_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    EXCEPTION
        WHEN duplicate_object THEN null;
    END;

    -- AddForeignKey
    BEGIN
        ALTER TABLE "Subscriber" ADD CONSTRAINT "Subscriber_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    EXCEPTION
        WHEN duplicate_object THEN null;
    END;
END $$;
