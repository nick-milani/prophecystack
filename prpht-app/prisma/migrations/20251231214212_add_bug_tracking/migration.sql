-- CreateTable
CREATE TABLE "bugs" (
    "id" TEXT NOT NULL DEFAULT gen_random_uuid(),
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "auto_fix" BOOLEAN NOT NULL DEFAULT false,
    "priority" TEXT NOT NULL DEFAULT 'medium',
    "fix_notes" TEXT,
    "fix_attempts" INTEGER NOT NULL DEFAULT 0,
    "last_fix_attempt" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "fixed_at" TIMESTAMP(3),
    "created_by_user_id" TEXT,

    CONSTRAINT "bugs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "bugs_status_idx" ON "bugs"("status");

-- CreateIndex
CREATE INDEX "bugs_auto_fix_idx" ON "bugs"("auto_fix");

-- CreateIndex
CREATE INDEX "bugs_created_at_idx" ON "bugs"("created_at");

-- CreateIndex
CREATE INDEX "bugs_created_by_user_id_idx" ON "bugs"("created_by_user_id");

-- AddForeignKey
ALTER TABLE "bugs" ADD CONSTRAINT "bugs_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
