/**
 * Integration Provider Database Operations
 * 
 * This module provides functions to query and create integration providers
 * from the IntegrationProvider database table.
 * 
 * The database is the source of truth for provider configurations.
 * Agent can create new providers dynamically when users need them.
 */

import { prisma } from '@/lib/db/prisma';

export interface ProviderConfig {
  slug: string;
  displayName: string;
  description: string;
  connectionMethod: 'oauth' | 'api_key' | 'manual' | 'webhook';
  icon: string;
  sfSymbol?: string;
  category: string;
  capabilities: string[];
  dataTypes: string[];
  oauthConfig?: {
    authEndpoint: string;
    tokenEndpoint: string;
    userInfoEndpoint?: string;
    scopes: string[];
    clientIdEnvVar?: string;
    clientSecretEnvVar?: string;
    authParams?: Record<string, string>;
    userEmailPath?: string;
  };
  apiKeyFields?: Array<{
    key: string;
    label: string;
    type: 'password' | 'text';
    required: boolean;
    placeholder?: string;
    description?: string;
  }>;
  testConfig?: {
    endpoint: string;
    method?: string;
    authHeader?: string;
    headers?: Record<string, string>;
    body?: string;
    successPath?: string;
    errorPath?: string;
  };
  metadata?: {
    baseUrl?: string;
    docsUrl?: string;
    dashboardUrl?: string;
    apiVersion?: string;
    rateLimits?: string;
  };
  isVerified: boolean;
  totalSuccessfulRuns: number;
}

/**
 * Get a provider by slug from the database
 */
export async function getProvider(slug: string): Promise<ProviderConfig | null> {
  const normalized = slug.toLowerCase().replace(/[\s_]/g, '-');
  
  const provider = await prisma.integrationProvider.findFirst({
    where: {
      OR: [
        { slug: normalized },
        { slug: slug.toLowerCase() },
        { slug: slug },
      ],
    },
  });
  
  if (!provider) {
    return null;
  }
  
  return {
    slug: provider.slug,
    displayName: provider.name,
    description: provider.description || '',
    connectionMethod: provider.connectionMethod as ProviderConfig['connectionMethod'],
    icon: provider.icon || '🔌',
    sfSymbol: provider.sfSymbol || undefined,
    category: provider.category,
    capabilities: provider.capabilities,
    dataTypes: provider.dataTypes,
    oauthConfig: provider.oauthConfig as ProviderConfig['oauthConfig'],
    apiKeyFields: provider.apiKeyFields as ProviderConfig['apiKeyFields'],
    testConfig: provider.testConfig as ProviderConfig['testConfig'],
    isVerified: !!provider.verifiedAt,
    totalSuccessfulRuns: provider.totalSuccessfulRuns,
  };
}

/**
 * Get all verified providers (ones that have been successfully used)
 */
export async function getVerifiedProviders(): Promise<ProviderConfig[]> {
  const providers = await prisma.integrationProvider.findMany({
    where: {
      isActive: true,
      verifiedAt: { not: null },
    },
    orderBy: [
      { totalSuccessfulRuns: 'desc' },
      { name: 'asc' },
    ],
  });
  
  return providers.map(p => ({
    slug: p.slug,
    displayName: p.name,
    description: p.description || '',
    connectionMethod: p.connectionMethod as ProviderConfig['connectionMethod'],
    icon: p.icon || '🔌',
    sfSymbol: p.sfSymbol || undefined,
    category: p.category,
    capabilities: p.capabilities,
    dataTypes: p.dataTypes,
    oauthConfig: p.oauthConfig as ProviderConfig['oauthConfig'],
    apiKeyFields: p.apiKeyFields as ProviderConfig['apiKeyFields'],
    testConfig: p.testConfig as ProviderConfig['testConfig'],
    isVerified: true,
    totalSuccessfulRuns: p.totalSuccessfulRuns,
  }));
}

/**
 * Get providers that support a specific data type
 */
export async function getProvidersByDataType(dataType: string): Promise<ProviderConfig[]> {
  const providers = await prisma.integrationProvider.findMany({
    where: {
      isActive: true,
      dataTypes: { has: dataType },
    },
    orderBy: [
      { verifiedAt: 'desc' }, // Verified first
      { totalSuccessfulRuns: 'desc' },
    ],
  });
  
  return providers.map(p => ({
    slug: p.slug,
    displayName: p.name,
    description: p.description || '',
    connectionMethod: p.connectionMethod as ProviderConfig['connectionMethod'],
    icon: p.icon || '🔌',
    sfSymbol: p.sfSymbol || undefined,
    category: p.category,
    capabilities: p.capabilities,
    dataTypes: p.dataTypes,
    oauthConfig: p.oauthConfig as ProviderConfig['oauthConfig'],
    apiKeyFields: p.apiKeyFields as ProviderConfig['apiKeyFields'],
    testConfig: p.testConfig as ProviderConfig['testConfig'],
    isVerified: !!p.verifiedAt,
    totalSuccessfulRuns: p.totalSuccessfulRuns,
  }));
}

/**
 * Create a new integration provider (called by agent when discovering new integrations)
 */
export async function createProvider(config: Omit<ProviderConfig, 'isVerified' | 'totalSuccessfulRuns'> & { createdBy?: string }): Promise<ProviderConfig> {
  const provider = await prisma.integrationProvider.create({
    data: {
      slug: config.slug.toLowerCase().replace(/[\s_]/g, '-'),
      name: config.displayName,
      description: config.description,
      icon: config.icon,
      sfSymbol: config.sfSymbol,
      category: config.category,
      connectionMethod: config.connectionMethod,
      oauthConfig: config.oauthConfig || undefined,
      apiKeyFields: config.apiKeyFields || undefined,
      testConfig: config.testConfig || undefined,
      capabilities: config.capabilities,
      dataTypes: config.dataTypes,
      createdBy: config.createdBy || 'agent',
      // verifiedAt is NULL - will be set when first successful run happens
    },
  });
  
  return {
    slug: provider.slug,
    displayName: provider.name,
    description: provider.description || '',
    connectionMethod: provider.connectionMethod as ProviderConfig['connectionMethod'],
    icon: provider.icon || '🔌',
    sfSymbol: provider.sfSymbol || undefined,
    category: provider.category,
    capabilities: provider.capabilities,
    dataTypes: provider.dataTypes,
    oauthConfig: provider.oauthConfig as ProviderConfig['oauthConfig'],
    apiKeyFields: provider.apiKeyFields as ProviderConfig['apiKeyFields'],
    testConfig: provider.testConfig as ProviderConfig['testConfig'],
    isVerified: false,
    totalSuccessfulRuns: 0,
  };
}

/**
 * Mark a provider as verified after successful prophecy execution
 */
export async function markProviderVerified(slug: string): Promise<void> {
  const normalized = slug.toLowerCase().replace(/[\s_]/g, '-');
  
  await prisma.integrationProvider.updateMany({
    where: {
      OR: [
        { slug: normalized },
        { slug: slug.toLowerCase() },
      ],
    },
    data: {
      verifiedAt: new Date(),
      totalSuccessfulRuns: { increment: 1 },
      lastSuccessfulRunAt: new Date(),
    },
  });
}

/**
 * Increment successful run count for a provider
 */
export async function incrementProviderSuccessCount(slug: string): Promise<void> {
  const normalized = slug.toLowerCase().replace(/[\s_]/g, '-');
  
  await prisma.integrationProvider.updateMany({
    where: {
      OR: [
        { slug: normalized },
        { slug: slug.toLowerCase() },
      ],
    },
    data: {
      totalSuccessfulRuns: { increment: 1 },
      lastSuccessfulRunAt: new Date(),
      // Also set verifiedAt if not already set
      verifiedAt: new Date(),
    },
  });
}

/**
 * Check if a provider exists in the database
 */
export async function providerExists(slug: string): Promise<boolean> {
  const provider = await getProvider(slug);
  return provider !== null;
}

