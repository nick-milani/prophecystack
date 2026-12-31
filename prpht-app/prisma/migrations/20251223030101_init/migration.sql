-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT,
    "email_verified" BOOLEAN NOT NULL DEFAULT false,
    "google_id" TEXT,
    "github_id" TEXT,
    "is_onboarded" BOOLEAN NOT NULL DEFAULT false,
    "onboarding_skipped" BOOLEAN NOT NULL DEFAULT false,
    "onboarding_completed_at" TIMESTAMP(3),
    "agent_context" TEXT,
    "is_test_account" BOOLEAN NOT NULL DEFAULT false,
    "last_seeded_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organizations" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "billing_email" TEXT,
    "billing_plan" TEXT,
    "sso_enabled" BOOLEAN NOT NULL DEFAULT false,
    "sso_provider" TEXT,
    "sso_metadata" JSONB,
    "verified_domains" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "org_memberships" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "org_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspaces" (
    "id" TEXT NOT NULL,
    "organization_id" TEXT,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "billing_plan" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workspaces_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workspace_memberships" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "workspace_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "environments" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "sort_order" INTEGER NOT NULL,
    "is_production" BOOLEAN NOT NULL DEFAULT false,
    "metadata" JSONB,
    "variables" JSONB NOT NULL DEFAULT '{}',
    "secrets" JSONB NOT NULL DEFAULT '{}',
    "settings" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "environments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integration_accounts" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "description" TEXT,
    "connection_method" TEXT NOT NULL,
    "oauth_metadata" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integration_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integration_credentials" (
    "id" TEXT NOT NULL,
    "integration_account_id" TEXT NOT NULL,
    "environment_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "external_account_id" TEXT,
    "credentials_ref" TEXT,
    "connection_method" TEXT NOT NULL,
    "oauth_refresh_token_ref" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "last_test_result" TEXT,
    "last_test_error" TEXT,
    "permissions" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMP(3),
    "last_verified_at" TIMESTAMP(3),

    CONSTRAINT "integration_credentials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "integration_setup_sessions" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "integration_account_id" TEXT,
    "environment_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "connection_method" TEXT NOT NULL,
    "step_data" JSONB,
    "ai_conversation_id" TEXT,
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),

    CONSTRAINT "integration_setup_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "destination_resources" (
    "id" TEXT NOT NULL,
    "integration_account_id" TEXT NOT NULL,
    "environment_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "external_resource_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "metadata" JSONB,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "destination_resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "agent_personas" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "display_name" TEXT NOT NULL,
    "description" TEXT,
    "avatar_style" TEXT,
    "system_prompt_ref" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "agent_personas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_conversations" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "user_id" TEXT,
    "agent_persona_id" TEXT NOT NULL,
    "context_type" TEXT NOT NULL,
    "context_ref" TEXT,
    "initiated_by" TEXT NOT NULL DEFAULT 'user',
    "title" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ai_conversations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ai_messages" (
    "id" TEXT NOT NULL,
    "conversation_id" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "tool_calls" JSONB,
    "tool_outputs" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ai_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_sessions" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'in_progress',
    "current_step" INTEGER NOT NULL DEFAULT 0,
    "completed_steps" JSONB,
    "state_snapshot" JSONB,
    "is_replay" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3),

    CONSTRAINT "onboarding_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prophecy_types" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "schema" JSONB,
    "supported_languages" JSONB,
    "is_public" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prophecy_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prophecies" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "prophecy_type_id" TEXT,
    "source_integration_id" TEXT,
    "primary_destination_id" TEXT,
    "notification_destination_id" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "settings" JSONB,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "created_by_user_id" TEXT NOT NULL,
    "current_version" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "deleted_at" TIMESTAMP(3),

    CONSTRAINT "prophecies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prophecy_versions" (
    "id" TEXT NOT NULL,
    "prophecy_id" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "major" INTEGER NOT NULL,
    "minor" INTEGER NOT NULL,
    "patch" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "workflow_definition" JSONB NOT NULL,
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "tested_at" TIMESTAMP(3),

    CONSTRAINT "prophecy_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prophecy_version_deployments" (
    "id" TEXT NOT NULL,
    "prophecy_version_id" TEXT NOT NULL,
    "prophecy_id" TEXT NOT NULL,
    "environment_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "deployed_by_user_id" TEXT NOT NULL,
    "deployed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "superseded_at" TIMESTAMP(3),

    CONSTRAINT "prophecy_version_deployments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prophecy_edits" (
    "id" TEXT NOT NULL,
    "prophecy_id" TEXT NOT NULL,
    "prophecy_version_id" TEXT,
    "workflow_snapshot" JSONB NOT NULL,
    "created_by_user_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prophecy_edits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prophecy_steps" (
    "id" TEXT NOT NULL,
    "prophecy_id" TEXT NOT NULL,
    "prophecy_version_id" TEXT,
    "step_name" TEXT NOT NULL,
    "description" TEXT,
    "step_order" INTEGER NOT NULL,
    "language" TEXT NOT NULL DEFAULT 'javascript',
    "code" TEXT NOT NULL,
    "inputs" JSONB,
    "outputs" JSONB,
    "test_input" JSONB,
    "metadata" JSONB,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "validation_status" TEXT NOT NULL DEFAULT 'untested',
    "parallel_group_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "last_tested_at" TIMESTAMP(3),

    CONSTRAINT "prophecy_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prophecy_runs" (
    "id" TEXT NOT NULL,
    "prophecy_id" TEXT NOT NULL,
    "prophecy_version_id" TEXT,
    "workspace_id" TEXT NOT NULL,
    "environment_id" TEXT,
    "created_by_user_id" TEXT,
    "trigger_type" TEXT NOT NULL,
    "trigger_metadata" JSONB,
    "is_test_run" BOOLEAN NOT NULL DEFAULT false,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),
    "status" TEXT NOT NULL,
    "error_message" TEXT,
    "metrics_snapshot" JSONB,
    "ai_summary_text" TEXT,
    "outputs" JSONB,

    CONSTRAINT "prophecy_runs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prophecy_run_steps" (
    "id" TEXT NOT NULL,
    "prophecy_run_id" TEXT NOT NULL,
    "prophecy_step_id" TEXT,
    "step_order" INTEGER NOT NULL,
    "step_name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "started_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),
    "duration_ms" DECIMAL(10,2),
    "input_data" JSONB,
    "output_data" JSONB,
    "error_message" TEXT,
    "logs" JSONB,

    CONSTRAINT "prophecy_run_steps_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prophecy_events" (
    "id" TEXT NOT NULL,
    "prophecy_id" TEXT NOT NULL,
    "prophecy_run_id" TEXT,
    "workspace_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "source_payload" JSONB,
    "destination_refs" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prophecy_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prophecy_triggers" (
    "id" TEXT NOT NULL,
    "prophecy_id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "environment_id" TEXT NOT NULL,
    "trigger_type" TEXT NOT NULL,
    "name" TEXT,
    "is_enabled" BOOLEAN NOT NULL DEFAULT true,
    "cron_expression" TEXT,
    "timezone" TEXT DEFAULT 'UTC',
    "interval_minutes" INTEGER,
    "webhook_path" TEXT,
    "webhook_secret" TEXT,
    "auth_type" TEXT,
    "event_source" TEXT,
    "event_types" TEXT[],
    "api_path" TEXT,
    "api_key_required" BOOLEAN NOT NULL DEFAULT true,
    "response_mode" TEXT,
    "last_triggered_at" TIMESTAMP(3),
    "trigger_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "prophecy_triggers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "prophecy_api_keys" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "key_hash" TEXT NOT NULL,
    "key_prefix" TEXT NOT NULL,
    "permissions" TEXT[],
    "rate_limit" INTEGER,
    "expires_at" TIMESTAMP(3),
    "last_used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "prophecy_api_keys_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "external_events" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "integration_account_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "provider_event_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "received_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" TIMESTAMP(3),
    "processing_status" TEXT NOT NULL DEFAULT 'pending',
    "error_message" TEXT,

    CONSTRAINT "external_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "polling_cursors" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "integration_account_id" TEXT NOT NULL,
    "environment_id" TEXT NOT NULL,
    "resource" TEXT NOT NULL,
    "cursor_value" TEXT NOT NULL,
    "cursor_type" TEXT NOT NULL,
    "metadata" JSONB,
    "last_polled_at" TIMESTAMP(3) NOT NULL,
    "last_success_at" TIMESTAMP(3),
    "last_error_at" TIMESTAMP(3),
    "last_error" TEXT,
    "poll_count" INTEGER NOT NULL DEFAULT 0,
    "items_processed" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "polling_cursors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "waitlist_entries" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT,
    "email" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "notes" TEXT,
    "approved_by" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "approved_at" TIMESTAMP(3),

    CONSTRAINT "waitlist_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "whitelist_entries" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "notes" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "whitelist_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tips" (
    "id" TEXT NOT NULL,
    "workspace_id" TEXT NOT NULL,
    "user_id" TEXT,
    "stripe_payment_id" TEXT NOT NULL,
    "amount_cents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'usd',
    "message" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "tips_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "users_google_id_key" ON "users"("google_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_github_id_key" ON "users"("github_id");

-- CreateIndex
CREATE UNIQUE INDEX "organizations_slug_key" ON "organizations"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "org_memberships_organization_id_user_id_key" ON "org_memberships"("organization_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "workspaces_organization_id_slug_key" ON "workspaces"("organization_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "workspace_memberships_workspace_id_user_id_key" ON "workspace_memberships"("workspace_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "environments_workspace_id_slug_key" ON "environments"("workspace_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "integration_credentials_integration_account_id_environment__key" ON "integration_credentials"("integration_account_id", "environment_id");

-- CreateIndex
CREATE UNIQUE INDEX "agent_personas_key_key" ON "agent_personas"("key");

-- CreateIndex
CREATE UNIQUE INDEX "prophecy_types_key_key" ON "prophecy_types"("key");

-- CreateIndex
CREATE INDEX "prophecies_workspace_id_deleted_at_idx" ON "prophecies"("workspace_id", "deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "prophecy_versions_prophecy_id_version_key" ON "prophecy_versions"("prophecy_id", "version");

-- CreateIndex
CREATE INDEX "prophecy_version_deployments_prophecy_id_environment_id_sta_idx" ON "prophecy_version_deployments"("prophecy_id", "environment_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "prophecy_triggers_webhook_path_key" ON "prophecy_triggers"("webhook_path");

-- CreateIndex
CREATE UNIQUE INDEX "prophecy_triggers_api_path_key" ON "prophecy_triggers"("api_path");

-- CreateIndex
CREATE UNIQUE INDEX "prophecy_triggers_prophecy_id_environment_id_trigger_type_key" ON "prophecy_triggers"("prophecy_id", "environment_id", "trigger_type");

-- CreateIndex
CREATE UNIQUE INDEX "prophecy_api_keys_key_hash_key" ON "prophecy_api_keys"("key_hash");

-- CreateIndex
CREATE UNIQUE INDEX "external_events_provider_event_id_key" ON "external_events"("provider_event_id");

-- CreateIndex
CREATE INDEX "polling_cursors_workspace_id_resource_idx" ON "polling_cursors"("workspace_id", "resource");

-- CreateIndex
CREATE UNIQUE INDEX "polling_cursors_integration_account_id_environment_id_resou_key" ON "polling_cursors"("integration_account_id", "environment_id", "resource");

-- CreateIndex
CREATE UNIQUE INDEX "waitlist_entries_email_key" ON "waitlist_entries"("email");

-- CreateIndex
CREATE UNIQUE INDEX "whitelist_entries_email_key" ON "whitelist_entries"("email");

-- CreateIndex
CREATE UNIQUE INDEX "tips_stripe_payment_id_key" ON "tips"("stripe_payment_id");

-- AddForeignKey
ALTER TABLE "org_memberships" ADD CONSTRAINT "org_memberships_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org_memberships" ADD CONSTRAINT "org_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspaces" ADD CONSTRAINT "workspaces_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_memberships" ADD CONSTRAINT "workspace_memberships_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "workspace_memberships" ADD CONSTRAINT "workspace_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "environments" ADD CONSTRAINT "environments_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_accounts" ADD CONSTRAINT "integration_accounts_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_credentials" ADD CONSTRAINT "integration_credentials_integration_account_id_fkey" FOREIGN KEY ("integration_account_id") REFERENCES "integration_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_credentials" ADD CONSTRAINT "integration_credentials_environment_id_fkey" FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_credentials" ADD CONSTRAINT "integration_credentials_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_setup_sessions" ADD CONSTRAINT "integration_setup_sessions_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_setup_sessions" ADD CONSTRAINT "integration_setup_sessions_integration_account_id_fkey" FOREIGN KEY ("integration_account_id") REFERENCES "integration_accounts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_setup_sessions" ADD CONSTRAINT "integration_setup_sessions_environment_id_fkey" FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_setup_sessions" ADD CONSTRAINT "integration_setup_sessions_ai_conversation_id_fkey" FOREIGN KEY ("ai_conversation_id") REFERENCES "ai_conversations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integration_setup_sessions" ADD CONSTRAINT "integration_setup_sessions_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "destination_resources" ADD CONSTRAINT "destination_resources_integration_account_id_fkey" FOREIGN KEY ("integration_account_id") REFERENCES "integration_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "destination_resources" ADD CONSTRAINT "destination_resources_environment_id_fkey" FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "destination_resources" ADD CONSTRAINT "destination_resources_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_conversations" ADD CONSTRAINT "ai_conversations_agent_persona_id_fkey" FOREIGN KEY ("agent_persona_id") REFERENCES "agent_personas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ai_messages" ADD CONSTRAINT "ai_messages_conversation_id_fkey" FOREIGN KEY ("conversation_id") REFERENCES "ai_conversations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_sessions" ADD CONSTRAINT "onboarding_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecies" ADD CONSTRAINT "prophecies_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecies" ADD CONSTRAINT "prophecies_prophecy_type_id_fkey" FOREIGN KEY ("prophecy_type_id") REFERENCES "prophecy_types"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecies" ADD CONSTRAINT "prophecies_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_versions" ADD CONSTRAINT "prophecy_versions_prophecy_id_fkey" FOREIGN KEY ("prophecy_id") REFERENCES "prophecies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_versions" ADD CONSTRAINT "prophecy_versions_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_version_deployments" ADD CONSTRAINT "prophecy_version_deployments_prophecy_version_id_fkey" FOREIGN KEY ("prophecy_version_id") REFERENCES "prophecy_versions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_version_deployments" ADD CONSTRAINT "prophecy_version_deployments_prophecy_id_fkey" FOREIGN KEY ("prophecy_id") REFERENCES "prophecies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_version_deployments" ADD CONSTRAINT "prophecy_version_deployments_environment_id_fkey" FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_version_deployments" ADD CONSTRAINT "prophecy_version_deployments_deployed_by_user_id_fkey" FOREIGN KEY ("deployed_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_edits" ADD CONSTRAINT "prophecy_edits_prophecy_id_fkey" FOREIGN KEY ("prophecy_id") REFERENCES "prophecies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_edits" ADD CONSTRAINT "prophecy_edits_prophecy_version_id_fkey" FOREIGN KEY ("prophecy_version_id") REFERENCES "prophecy_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_edits" ADD CONSTRAINT "prophecy_edits_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_steps" ADD CONSTRAINT "prophecy_steps_prophecy_id_fkey" FOREIGN KEY ("prophecy_id") REFERENCES "prophecies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_steps" ADD CONSTRAINT "prophecy_steps_prophecy_version_id_fkey" FOREIGN KEY ("prophecy_version_id") REFERENCES "prophecy_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_runs" ADD CONSTRAINT "prophecy_runs_prophecy_id_fkey" FOREIGN KEY ("prophecy_id") REFERENCES "prophecies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_runs" ADD CONSTRAINT "prophecy_runs_prophecy_version_id_fkey" FOREIGN KEY ("prophecy_version_id") REFERENCES "prophecy_versions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_runs" ADD CONSTRAINT "prophecy_runs_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_runs" ADD CONSTRAINT "prophecy_runs_environment_id_fkey" FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_runs" ADD CONSTRAINT "prophecy_runs_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_run_steps" ADD CONSTRAINT "prophecy_run_steps_prophecy_run_id_fkey" FOREIGN KEY ("prophecy_run_id") REFERENCES "prophecy_runs"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_run_steps" ADD CONSTRAINT "prophecy_run_steps_prophecy_step_id_fkey" FOREIGN KEY ("prophecy_step_id") REFERENCES "prophecy_steps"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_events" ADD CONSTRAINT "prophecy_events_prophecy_id_fkey" FOREIGN KEY ("prophecy_id") REFERENCES "prophecies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_events" ADD CONSTRAINT "prophecy_events_prophecy_run_id_fkey" FOREIGN KEY ("prophecy_run_id") REFERENCES "prophecy_runs"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_events" ADD CONSTRAINT "prophecy_events_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_triggers" ADD CONSTRAINT "prophecy_triggers_prophecy_id_fkey" FOREIGN KEY ("prophecy_id") REFERENCES "prophecies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_triggers" ADD CONSTRAINT "prophecy_triggers_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_triggers" ADD CONSTRAINT "prophecy_triggers_environment_id_fkey" FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "prophecy_api_keys" ADD CONSTRAINT "prophecy_api_keys_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_events" ADD CONSTRAINT "external_events_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "external_events" ADD CONSTRAINT "external_events_integration_account_id_fkey" FOREIGN KEY ("integration_account_id") REFERENCES "integration_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "polling_cursors" ADD CONSTRAINT "polling_cursors_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "polling_cursors" ADD CONSTRAINT "polling_cursors_integration_account_id_fkey" FOREIGN KEY ("integration_account_id") REFERENCES "integration_accounts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "polling_cursors" ADD CONSTRAINT "polling_cursors_environment_id_fkey" FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waitlist_entries" ADD CONSTRAINT "waitlist_entries_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "whitelist_entries" ADD CONSTRAINT "whitelist_entries_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tips" ADD CONSTRAINT "tips_workspace_id_fkey" FOREIGN KEY ("workspace_id") REFERENCES "workspaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tips" ADD CONSTRAINT "tips_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
