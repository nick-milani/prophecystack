/**
 * Integration Metadata Resolution Utilities
 * 
 * Implements account-first priority pattern:
 * - IntegrationAccount.oauthMetadata is authoritative
 * - IntegrationProvider is used as fallback/template
 * - This ensures existing accounts are isolated from provider updates
 */

import { prisma } from '@/lib/db/prisma';
import type { IntegrationMetadata, OAuthConfig, IntegrationTestConfig } from '@/lib/types/integration';

interface SnapshotMetadata {
  providerVersion?: number; // Timestamp of provider when snapshot was taken
  snapshotAt?: Date | string;
  providerId?: string;
  lastSyncedAt?: Date | string;
  migrated?: boolean;
}

/**
 * Get effective metadata for an integration account
 * Priority: Account metadata > Provider metadata
 */
export async function getEffectiveMetadata(
  account: { 
    oauthMetadata: unknown; 
    providerId: string | null;
    provider?: string;
  }
): Promise<IntegrationMetadata> {
  const accountMetadata = (account.oauthMetadata as IntegrationMetadata) || {};
  
  // If account has no provider link, return account metadata only
  if (!account.providerId) {
    return accountMetadata;
  }
  
  // Get provider as fallback
  const provider = await prisma.integrationProvider.findUnique({
    where: { id: account.providerId },
  });
  
  if (!provider) {
    return accountMetadata;
  }
  
  // Account metadata is authoritative
  // Only fall back to provider for fields not set in account
  return {
    // Preserve all account-specific overrides and custom fields first
    ...accountMetadata,
    
    // Account overrides take precedence, only use provider if account doesn't have it
    oauthConfig: accountMetadata.oauthConfig || (provider.oauthConfig as unknown as OAuthConfig | null) || undefined,
    testConfig: accountMetadata.testConfig || (provider.testConfig as unknown as IntegrationTestConfig | null) || undefined,
    baseUrl: accountMetadata.baseUrl || undefined,
    docsUrl: accountMetadata.docsUrl || undefined,
    dashboardUrl: accountMetadata.dashboardUrl || undefined,
    authFields: accountMetadata.authFields || (provider.apiKeyFields as unknown as IntegrationMetadata['authFields']) || undefined,
    capabilities: accountMetadata.capabilities || provider.capabilities || undefined,
    icon: accountMetadata.icon || provider.icon || undefined,
  };
}

/**
 * Get OAuth config for an integration
 * Priority: Account metadata > Provider metadata
 */
export async function getOAuthConfig(
  account: { 
    oauthMetadata: unknown; 
    providerId: string | null;
    provider?: string;
  }
): Promise<OAuthConfig | null> {
  const metadata = await getEffectiveMetadata(account);
  return metadata.oauthConfig || null;
}

/**
 * Get test config for an integration
 * Priority: Account metadata > Provider metadata
 */
export async function getTestConfig(
  account: { 
    oauthMetadata: unknown; 
    providerId: string | null;
    provider?: string;
  }
): Promise<IntegrationTestConfig | null> {
  const metadata = await getEffectiveMetadata(account);
  return metadata.testConfig || null;
}

/**
 * Get snapshot metadata from account
 */
export function getSnapshotMetadata(account: { oauthMetadata: unknown }): SnapshotMetadata | null {
  const metadata = account.oauthMetadata as IntegrationMetadata & { _snapshot?: SnapshotMetadata };
  return metadata._snapshot || null;
}

/**
 * Create snapshot metadata for a new account
 */
export function createSnapshotMetadata(provider: { id: string; updatedAt: Date }): SnapshotMetadata {
  return {
    providerVersion: provider.updatedAt.getTime(),
    snapshotAt: new Date(),
    providerId: provider.id,
  };
}

/**
 * Check if provider has updates available for an account
 */
export async function checkForUpdates(
  account: { 
    oauthMetadata: unknown; 
    providerId: string | null;
    createdAt: Date;
  }
): Promise<{
  hasUpdates: boolean;
  providerUpdatedAt: Date | null;
  accountSnapshotAt: Date;
  changes: string[];
}> {
  if (!account.providerId) {
    return {
      hasUpdates: false,
      providerUpdatedAt: null,
      accountSnapshotAt: account.createdAt,
      changes: [],
    };
  }
  
  const provider = await prisma.integrationProvider.findUnique({
    where: { id: account.providerId },
  });
  
  if (!provider) {
    return {
      hasUpdates: false,
      providerUpdatedAt: null,
      accountSnapshotAt: account.createdAt,
      changes: [],
    };
  }
  
  const snapshot = getSnapshotMetadata(account);
  const providerVersion = provider.updatedAt.getTime();
  const accountVersion = snapshot?.providerVersion || account.createdAt.getTime();
  
  const hasUpdates = providerVersion > accountVersion;
  
  // Detect specific field changes
  const changes: string[] = [];
  if (hasUpdates) {
    const accountMetadata = account.oauthMetadata as IntegrationMetadata;
    const providerOAuth = provider.oauthConfig as OAuthConfig | null;
    const accountOAuth = accountMetadata?.oauthConfig as OAuthConfig | null;
    
    if (providerOAuth && accountOAuth) {
      if (providerOAuth.authEndpoint !== accountOAuth.authEndpoint) {
        changes.push('OAuth endpoint');
      }
      if (JSON.stringify(providerOAuth.scopes || []) !== JSON.stringify(accountOAuth.scopes || [])) {
        changes.push('OAuth scopes');
      }
      if (providerOAuth.tokenEndpoint !== accountOAuth.tokenEndpoint) {
        changes.push('Token endpoint');
      }
    } else if (providerOAuth && !accountOAuth) {
      changes.push('OAuth configuration');
    }
    
    const providerTest = provider.testConfig as IntegrationTestConfig | null;
    const accountTest = accountMetadata?.testConfig as IntegrationTestConfig | null;
    
    if (providerTest && accountTest) {
      if (providerTest.endpoint !== accountTest.endpoint) {
        changes.push('Test endpoint');
      }
    } else if (providerTest && !accountTest) {
      changes.push('Test configuration');
    }
    
    // Check auth fields
    const providerAuthFields = provider.apiKeyFields as IntegrationMetadata['authFields'] | null;
    const accountAuthFields = accountMetadata?.authFields;
    
    if (providerAuthFields && accountAuthFields) {
      if (JSON.stringify(providerAuthFields) !== JSON.stringify(accountAuthFields)) {
        changes.push('Authentication fields');
      }
    }
    
    if (changes.length === 0) {
      changes.push('Configuration updates available');
    }
  }
  
  return {
    hasUpdates,
    providerUpdatedAt: provider.updatedAt,
    accountSnapshotAt: snapshot ? new Date(accountVersion) : account.createdAt,
    changes,
  };
}
