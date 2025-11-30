-- DropForeignKey
ALTER TABLE "Subscription" DROP CONSTRAINT "Subscription_tenantId_fkey";

-- DropIndex
DROP INDEX "Subscription_tenantId_key";

-- AlterTable
ALTER TABLE "Subscription" ALTER COLUMN "tenantId" DROP NOT NULL,
ALTER COLUMN "perMemberAmount" DROP NOT NULL,
ALTER COLUMN "perMemberAmount" DROP DEFAULT;

-- AddForeignKey
ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE SET NULL ON UPDATE CASCADE;
