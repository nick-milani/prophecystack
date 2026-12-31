-- CreateTable
CREATE TABLE "prophecy_shares" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "prophecy_id" TEXT NOT NULL,
    "shared_by_user_id" TEXT NOT NULL,
    "template_id" TEXT,
    "share_url" TEXT NOT NULL,
    "activation_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),

    CONSTRAINT "prophecy_shares_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "prophecy_shares_share_url_key" ON "prophecy_shares"("share_url");

-- CreateIndex
CREATE INDEX "prophecy_shares_share_url_idx" ON "prophecy_shares"("share_url");

-- CreateIndex
CREATE INDEX "prophecy_shares_prophecy_id_idx" ON "prophecy_shares"("prophecy_id");

-- AddForeignKey
ALTER TABLE "prophecy_shares" ADD CONSTRAINT "prophecy_shares_prophecy_id_fkey" FOREIGN KEY ("prophecy_id") REFERENCES "prophecies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_shares" ADD CONSTRAINT "prophecy_shares_shared_by_user_id_fkey" FOREIGN KEY ("shared_by_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

