-- AlterTable
ALTER TABLE "Group" DROP COLUMN "contributionDays",
DROP COLUMN "contributionScheduleType",
ADD COLUMN     "chitDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
