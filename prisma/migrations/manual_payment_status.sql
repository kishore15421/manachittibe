-- CreateTable
CREATE TABLE "PaymentStatus" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "description" TEXT,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentStatus_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentStatus_name_key" ON "PaymentStatus"("name");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentStatus_code_key" ON "PaymentStatus"("code");

-- Seed default statuses
INSERT INTO "PaymentStatus" ("id", "name", "code", "description", "isDefault", "createdAt", "updatedAt")
VALUES
  (concat('ps_', gen_random_uuid()), 'Pending', 'PENDING', 'Awaiting payment', true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (concat('ps_', gen_random_uuid()), 'Paid', 'PAID', 'Payment received in full', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (concat('ps_', gen_random_uuid()), 'Partially Paid', 'PARTIALLY_PAID', 'Partial payment received', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (concat('ps_', gen_random_uuid()), 'Waiting for Approval', 'WAITING_FOR_APPROVAL', 'Payment submitted, awaiting review', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  (concat('ps_', gen_random_uuid()), 'Rejected', 'REJECTED', 'Payment rejected', false, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT DO NOTHING;
