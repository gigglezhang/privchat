-- AlterTable
ALTER TABLE "Message" ADD COLUMN     "gameId" TEXT;

-- CreateIndex
CREATE INDEX "Message_gameId_idx" ON "Message"("gameId");

-- Backfill: 存量游戏卡片的 gameId = 自身消息 id
UPDATE "Message" SET "gameId" = "id" WHERE "type" = 'game';
