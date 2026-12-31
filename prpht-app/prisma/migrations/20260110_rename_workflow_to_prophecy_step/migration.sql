-- Rename workflow_steps table to prophecy_steps
ALTER TABLE "workflow_steps" RENAME TO "prophecy_steps";

-- Rename the foreign key column in prophecy_run_steps
ALTER TABLE "prophecy_run_steps" RENAME COLUMN "workflow_step_id" TO "prophecy_step_id";
