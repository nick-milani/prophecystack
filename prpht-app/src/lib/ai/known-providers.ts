/**
 * Integration Provider Test Configurations
 * 
 * This module provides test configurations for integration providers.
 * Configurations are stored in the IntegrationProvider database table.
 * 
 * Priority:
 * 1. IntegrationProvider.testConfig from database (dynamic, created by agent or seeded)
 * 2. Integration's stored metadata.testConfig (custom override per workspace)
 * 3. Auto-discovery (agent researches and creates config)
 */

import { prisma } from '@/lib/db/prisma';

export interface TestConfig {
  endpoint: string;
  method?: string;
  authHeader?: string;
  headers?: Record<string, string>;
  body?: string;
  successPath?: string;
  errorPath?: string;
}

/**
 * Get test config for a provider from the database
 * Returns undefined if provider doesn't have a test config
 */
export async function getProviderTestConfig(providerSlug: string): Promise<TestConfig | undefined> {
  // Normalize provider name
  const normalized = providerSlug.toLowerCase().replace(/[\s_]/g, '-');
  
  const provider = await prisma.integrationProvider.findFirst({
    where: {
      OR: [
        { slug: normalized },
        { slug: providerSlug.toLowerCase() },
        { slug: providerSlug },
      ],
    },
    select: { testConfig: true },
  });
  
  if (provider?.testConfig) {
    return provider.testConfig as unknown as TestConfig;
  }
  
  return undefined;
}

/**
 * Check if a provider exists in the database
 */
export async function isKnownProvider(providerSlug: string): Promise<boolean> {
  const config = await getProviderTestConfig(providerSlug);
  return config !== undefined;
}

/**
 * Get test config - sync version for backwards compatibility
 * Falls back to integration's stored metadata if database lookup fails
 * 
 * @deprecated Use getProviderTestConfig (async) instead
 */
export function getKnownProviderTestConfig(provider: string): TestConfig | undefined {
  // This is now a no-op for backwards compatibility
  // Callers should migrate to the async version
  console.warn('getKnownProviderTestConfig is deprecated. Use getProviderTestConfig instead.');
  return undefined;
}
