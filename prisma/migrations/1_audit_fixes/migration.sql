-- AlterTable
ALTER TABLE "Tenant" ADD COLUMN     "midtransClientKey" TEXT,
ADD COLUMN     "midtransIsProduction" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "midtransServerKeyEnc" TEXT;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "resetTokenExpiresAt" TIMESTAMP(3),
ADD COLUMN     "resetTokenHash" TEXT,
ADD COLUMN     "sessionVersion" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "gateway" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "User_resetTokenHash_key" ON "User"("resetTokenHash");

