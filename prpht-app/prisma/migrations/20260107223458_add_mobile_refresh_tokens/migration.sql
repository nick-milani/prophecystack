-- AlterTable
ALTER TABLE "users" ADD COLUMN     "profile_picture_url" TEXT;

-- CreateTable
CREATE TABLE "mobile_refresh_tokens" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "user_id" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "user_agent" TEXT,

    CONSTRAINT "mobile_refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "mobile_refresh_tokens_user_id_revoked_at_idx" ON "mobile_refresh_tokens"("user_id", "revoked_at");

-- CreateIndex
CREATE INDEX "mobile_refresh_tokens_expires_at_idx" ON "mobile_refresh_tokens"("expires_at");

-- AddForeignKey
ALTER TABLE "mobile_refresh_tokens" ADD CONSTRAINT "mobile_refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
