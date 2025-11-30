/*
  Warnings:

  - Made the column `upToGroups` on table `Subscription` required. This step will fail if there are existing NULL values in that column.
  - Made the column `upToMembers` on table `Subscription` required. This step will fail if there are existing NULL values in that column.

*/
-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "perMemberAmount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "popular" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "subscriptionAmount" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "upToGroups" SET NOT NULL,
ALTER COLUMN "upToGroups" SET DEFAULT 0,
ALTER COLUMN "upToMembers" SET NOT NULL,
ALTER COLUMN "upToMembers" SET DEFAULT 0;
