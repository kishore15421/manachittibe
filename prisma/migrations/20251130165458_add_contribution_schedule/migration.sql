-- AlterTable
ALTER TABLE "Group" ADD COLUMN     "contributionDays" TEXT[],
ADD COLUMN     "contributionScheduleType" TEXT NOT NULL DEFAULT 'MONTHLY';
