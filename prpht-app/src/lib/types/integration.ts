export interface Integration {
  id: string;
  name: string;
  provider: string;
  icon: string;
  description?: string;
  workspaceSlug?: string;
  status: 'connected' | 'expired' | 'not_configured' | 'error';
  // Dynamic environments - supports N arbitrary environments (dev, staging, prod, qa-1, eu-prod, etc.)
  environments: Record<string, EnvironmentStatus>;
  lastChecked?: Date;
}

// Dynamic endpoint discovered/configured by AI
export interface IntegrationEndpoint {
  id: string;
  method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  path: string;
  name: string;
  description?: string;
  requestSchema?: Record<string, unknown>; // JSON Schema for request body
  responseSchema?: Record<string, unknown>; // JSON Schema for response
  exampleRequest?: Record<string, unknown>;
  exampleResponse?: Record<string, unknown>;
  requiredScopes?: string[];
}

// Definition for a single auth field
export interface AuthField {
  key: string; // Field key (e.g., "api_key", "client_id", "client_secret")
  label: string; // Display label
  type: 'password' | 'text'; // Input type
  required: boolean;
  placeholder?: string;
  description?: string;
}

// Configuration for testing API credentials
export interface IntegrationTestConfig {
  endpoint: string; // URL to call for testing (e.g., "https://api.stripe.com/v1/balance")
  method?: string; // HTTP method (default: GET)
  headers?: Record<string, string>; // Additional headers (use {{key}} for API key substitution)
  authHeader?: string; // Auth header value (e.g., "Bearer {{key}}" or "Bearer {{token}}")
  successPath?: string; // JSON path to check for success (e.g., "ok" for Slack which returns 200 but ok:false on error)
  errorPath?: string; // JSON path to extract error message
}

// Generic OAuth configuration for any OAuth-based integration
export interface OAuthConfig {
  // OAuth endpoints
  authEndpoint: string; // Authorization URL (e.g., "https://accounts.google.com/o/oauth2/v2/auth")
  tokenEndpoint: string; // Token exchange/refresh URL (e.g., "https://oauth2.googleapis.com/token")
  userInfoEndpoint?: string; // Optional endpoint to get connected user info
  revokeEndpoint?: string; // Optional endpoint to revoke tokens
  
  // Scopes
  scopes: string[]; // Required OAuth scopes
  
  // Client credentials (stored in env vars for security)
  clientIdEnvVar?: string; // Environment variable name for client ID (e.g., "GOOGLE_CLIENT_ID")
  clientSecretEnvVar?: string; // Environment variable name for client secret
  
  // Optional overrides for specific providers
  authParams?: Record<string, string>; // Additional auth params (e.g., access_type: 'offline')
  tokenParams?: Record<string, string>; // Additional token params
  
  // Response parsing
  userEmailPath?: string; // JSON path to user email in userInfo response (e.g., "email" or "data.user.email")
  
  // Provider-specific quirks
  requiresPKCE?: boolean; // Whether this provider requires PKCE
  supportsRefreshToken?: boolean; // Default true - whether provider issues refresh tokens
}

// Dynamic metadata stored in the integration (discovered by AI)
export interface IntegrationMetadata {
  // AI-discovered API information
  apiVersion?: string;
  baseUrl?: string;
  docsUrl?: string;
  dashboardUrl?: string;
  supportUrl?: string;
  
  // Dynamically discovered endpoints
  endpoints?: IntegrationEndpoint[];
  
  // AI-generated capabilities description
  capabilities?: string[];
  
  // AI-generated notes about this integration
  notes?: string;
  
  // Rate limit info (discovered or configured)
  rateLimits?: string;
  
  // Icon override
  icon?: string;
  
  // Auth fields definition (what credentials are needed)
  // If not set, defaults to single "api_key" field
  authFields?: AuthField[];
  
  // Test configuration for credential validation
  testConfig?: IntegrationTestConfig;
  
  // OAuth configuration (for OAuth-based integrations)
  // When present, enables "Connect with [Provider]" button and automatic token refresh
  oauthConfig?: OAuthConfig;
  
  // Any other dynamic metadata
  [key: string]: unknown;
}

export interface IntegrationDetail extends Integration {
  workspaceSlug: string;
  workspaceName?: string;
  authMethod?: 'oauth' | 'api-key' | 'basic' | 'custom';
  connectionMethod?: 'oauth' | 'api_key' | 'manual';
  credentials: {
    environment: string;
    environmentName?: string;
    status: string;
    lastTested?: Date;
    keyHint?: string; // e.g., "sk_test_...abc123"
  }[];
  usageStats?: {
    totalCalls?: number;
    lastUsed?: Date;
    propheciesUsing?: number;
  };
  createdAt?: Date;
  
  // Top-level API info (with defaults for known providers)
  docsUrl?: string;
  dashboardUrl?: string;
  supportUrl?: string;
  baseUrl?: string;
  apiVersion?: string;
  rateLimits?: string;
  capabilities?: string[];
  notes?: string;
  
  // Dynamic metadata from AI discovery
  metadata: IntegrationMetadata;
}

// Compact version for the builder API tab
export interface BuilderIntegration {
  id: string;
  name: string;
  provider: string;
  icon: string;
  status: 'connected' | 'expired' | 'not_configured' | 'error';
  environmentStatus: EnvironmentStatus; // Status for current environment
  metadata: IntegrationMetadata;
}

export type EnvironmentStatus = 'connected' | 'expired' | 'not_configured' | 'deploying' | 'error';

export interface IntegrationProvider {
  id: string;
  name: string;
  icon: string;
  description: string;
  authMethod: 'oauth' | 'api-key' | 'basic' | 'custom';
}

// Grouped service - multiple accounts per provider (dynamically populated from AI-discovered integrations)
export interface ServiceGroup {
  provider: string;
  displayName: string;
  description: string;
  icon: string;
  accounts: Integration[]; // All integrations for this provider
  isConnected: boolean;
  accountCount: number;
}

// Helper to group integrations by provider - NO HARDCODING, uses data from integrations themselves
export function groupIntegrationsByProvider(integrations: Integration[]): ServiceGroup[] {
  const groups: Record<string, Integration[]> = {};
  
  for (const integration of integrations) {
    // Group by provider (e.g., "stripe", "my-custom-api", "acme-corp-api")
    const provider = integration.provider.toLowerCase();
    if (!groups[provider]) {
      groups[provider] = [];
    }
    groups[provider].push(integration);
  }
  
  return Object.entries(groups).map(([provider, accounts]) => {
    // Use data from the first account - all info comes from the integration itself
    // (which was populated by the AI during setup)
    const firstAccount = accounts[0];
    
    return {
      provider,
      // Display name comes from the integration (AI-discovered)
      displayName: firstAccount?.name || provider,
      // Description comes from the integration (AI-discovered)
      description: firstAccount?.description || 'API integration',
      // Icon comes from the integration (AI-discovered)
      icon: firstAccount?.icon || getProviderIcon(provider),
      accounts,
      isConnected: accounts.some(a => a.status === 'connected'),
      accountCount: accounts.length,
    };
  }).sort((a, b) => {
    // Sort connected services first, then alphabetically
    if (a.isConnected !== b.isConnected) {
      return a.isConnected ? -1 : 1;
    }
    return a.displayName.localeCompare(b.displayName);
  });
}

// Helper to get a default icon for unknown providers
export function getProviderIcon(provider: string): string {
  // Common providers get nice icons, everything else gets a plug
  const knownIcons: Record<string, string> = {
    stripe: '💳',
    notion: '📝',
    slack: '💬',
    hubspot: '🧡',
    google_sheets: '📊',
    airtable: '📋',
    shopify: '🛒',
    twilio: '📱',
    sendgrid: '📧',
    mailchimp: '🐵',
    zendesk: '🎧',
    salesforce: '☁️',
    github: '🐙',
    gitlab: '🦊',
    jira: '🎯',
    linear: '📐',
    discord: '🎮',
    telegram: '✈️',
    whatsapp: '💬',
    postgres: '🐘',
    mysql: '🐬',
    mongodb: '🍃',
    redis: '🔴',
    elasticsearch: '🔍',
    openai: '🤖',
    anthropic: '🧠',
  };
  return knownIcons[provider.toLowerCase()] || '🔌';
}

