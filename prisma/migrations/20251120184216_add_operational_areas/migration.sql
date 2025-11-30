-- CreateTable
CREATE TABLE "OperationalArea" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "pincodeId" TEXT NOT NULL,

    CONSTRAINT "OperationalArea_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OperationalArea_pincodeId_name_key" ON "OperationalArea"("pincodeId", "name");

-- AddForeignKey
ALTER TABLE "OperationalArea" ADD CONSTRAINT "OperationalArea_pincodeId_fkey" FOREIGN KEY ("pincodeId") REFERENCES "Pincode"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
