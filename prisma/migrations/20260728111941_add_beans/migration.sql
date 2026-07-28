-- AlterTable
ALTER TABLE "User" ADD COLUMN     "beans" INTEGER NOT NULL DEFAULT 10000;

-- CreateTable
CREATE TABLE "BeanTransaction" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "delta" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "reason" TEXT NOT NULL,
    "gameId" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BeanTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "BeanTransaction_idempotencyKey_key" ON "BeanTransaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "BeanTransaction_userId_createdAt_idx" ON "BeanTransaction"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "BeanTransaction" ADD CONSTRAINT "BeanTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
