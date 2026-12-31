-- Add acknowledgedAt field to prophecy_runs table for persisting alert acknowledgment
ALTER TABLE "prophecy_runs" ADD COLUMN "acknowledged_at" TIMESTAMP(3);

