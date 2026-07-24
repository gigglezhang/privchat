-- AlterTable
ALTER TABLE "User" ADD COLUMN     "bio" TEXT,
ADD COLUMN     "birthday" TIMESTAMP(3),
ADD COLUMN     "gender" TEXT,
ADD COLUMN     "region" TEXT,
ADD COLUMN     "username" TEXT;

-- Backfill usernames for existing users: sanitized email prefix + short hash for uniqueness
UPDATE "User"
SET "username" = regexp_replace(lower(split_part("email", '@', 1)), '[^a-z0-9_]', '_', 'g') || '_' || substr(md5("id"), 1, 6)
WHERE "username" IS NULL;

-- CreateIndex
CREATE UNIQUE INDEX "User_username_key" ON "User"("username");
