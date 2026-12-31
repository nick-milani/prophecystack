import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { testStripeConnection, getStripeAccount } from '@/lib/integrations/stripe';
import { decryptCredential, encryptCredential } from '@/lib/crypto';
import { getKnownProviderTestConfig } from '@/lib/ai/known-providers';

// Helper to get stored credentials as an object
function getCredentialsObject(credentialsRef: string | null): Record<string, string> {
  if (!credentialsRef) return {};
  try {
    const decrypted = decryptCredential(credentialsRef);
    // Try parsing as JSON first (for multi-field credentials)
    try {
      return JSON.parse(decrypted);
    } catch {
      // If not JSON, assume it's a single API key
      return { api_key: decrypted };
    }
  } catch (e) {
    console.error('Failed to decrypt credentials:', e);
    return {};
  }
}

// =============================================================================
// GENERIC INTEGRATION TESTING SYSTEM
// =============================================================================
// This system is designed to handle ANY integration without hardcoding.
// It uses patterns and heuristics to automatically discover how to authenticate
// and validate connections for ~1000s of different APIs.
//
// Priority order:
// 1. Metadata from integration (configured by AI agent using Opus)
// 2. Smart auto-discovery using common API patterns
//
// The hardcoded providerTestConfigs below are LEGACY and should be phased out.
// New integrations should rely entirely on metadata + auto-discovery.
// =============================================================================

// Common error patterns found in API responses (even with HTTP 200)
const ERROR_PATTERNS = [
  'error', 'errors', 'error_message', 'errorMessage', 'err',
  'message', 'msg', 'detail', 'details', 'reason',
  'fault', 'failure', 'failed',
];

// Common success indicators in API responses
const SUCCESS_PATTERNS = [
  'id', 'user', 'account', 'email', 'name', 'data', 'result',
  'ok', 'success', 'status', 'authenticated', 'valid',
];

// Detect if a response body contains an error (even with HTTP 200)
function detectErrorInResponse(data: any): string | null {
  if (!data || typeof data !== 'object') return null;
  
  // Check top-level error fields
  for (const pattern of ERROR_PATTERNS) {
    const value = data[pattern];
    if (value && typeof value === 'string' && value.length < 500) {
      // Looks like an error message
      if (!SUCCESS_PATTERNS.some(s => value.toLowerCase().includes(s))) {
        return value;
      }
    }
    if (value && typeof value === 'object' && value.message) {
      return value.message;
    }
  }
  
  // Check for error status codes in body
  if (data.status === 'error' || data.status === 'fail' || data.status === 'failed') {
    return data.message || data.error || 'Request failed';
  }
  
  // Check for ok: false pattern (Slack style)
  if (data.ok === false) {
    return data.error || data.message || 'Request failed';
  }
  
  return null;
}

// Detect if a response indicates success
function detectSuccessInResponse(data: any): boolean {
  if (!data || typeof data !== 'object') return false;
  
  // First check for errors
  if (detectErrorInResponse(data)) return false;
  
  // Check for explicit success indicators
  if (data.ok === true) return true;
  if (data.success === true) return true;
  if (data.status === 'success' || data.status === 'ok') return true;
  
  // Check for presence of common success fields
  for (const pattern of SUCCESS_PATTERNS) {
    if (data[pattern] !== undefined && data[pattern] !== null) {
      return true;
    }
  }
  
  // If it's an array with items, probably success
  if (Array.isArray(data) && data.length > 0) return true;
  if (data.data && Array.isArray(data.data)) return true;
  
  // If we got here with no error and some content, assume success
  return Object.keys(data).length > 0;
}

// Extract account info from response using common patterns
function extractAccountInfo(data: any): Record<string, any> | null {
  if (!data || typeof data !== 'object') return null;
  
  const info: Record<string, any> = {};
  
  // Try direct fields
  const directFields = ['id', 'email', 'name', 'username', 'login', 'account_id', 'user_id'];
  for (const field of directFields) {
    if (data[field]) info[field] = data[field];
  }
  
  // Try nested in common wrappers
  const wrappers = ['user', 'account', 'data', 'result', 'profile', 'me', 'viewer'];
  for (const wrapper of wrappers) {
    if (data[wrapper] && typeof data[wrapper] === 'object') {
      for (const field of directFields) {
        if (data[wrapper][field] && !info[field]) {
          info[field] = data[wrapper][field];
        }
      }
    }
  }
  
  return Object.keys(info).length > 0 ? info : null;
}

// Legacy test configs - being phased out in favor of metadata + auto-discovery
interface TestConfig {
  endpoint: string | ((creds: Record<string, string>) => string);
  method?: string;
  buildHeaders: (creds: Record<string, string>) => Record<string, string>;
  validateResponse?: (data: any) => boolean;
  getAccountInfo?: (data: any) => Record<string, any>;
  tokenEndpoint?: string;
  usesOAuth?: boolean;
}

const providerTestConfigs: Record<string, TestConfig> = {
  // API Key providers
  stripe: {
    endpoint: 'https://api.stripe.com/v1/balance',
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.api_key || creds.secret_key}`,
    }),
    validateResponse: (data) => data.object === 'balance',
    getAccountInfo: (data) => ({ available: data.available, pending: data.pending }),
  },
  openai: {
    endpoint: 'https://api.openai.com/v1/models',
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.api_key}`,
    }),
    validateResponse: (data) => Array.isArray(data.data),
    getAccountInfo: (data) => ({ models_available: data.data?.length || 0 }),
  },
  anthropic: {
    endpoint: 'https://api.anthropic.com/v1/models',
    buildHeaders: (creds) => ({
      'x-api-key': creds.api_key,
      'anthropic-version': '2023-06-01',
    }),
    validateResponse: (data) => Array.isArray(data.data),
    getAccountInfo: (data) => ({ models_available: data.data?.length || 0 }),
  },
  notion: {
    endpoint: 'https://api.notion.com/v1/users/me',
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.api_key || creds.access_token}`,
      'Notion-Version': '2022-06-28',
    }),
    validateResponse: (data) => data.object === 'user',
    getAccountInfo: (data) => ({ name: data.name, type: data.type }),
  },
  airtable: {
    endpoint: 'https://api.airtable.com/v0/meta/whoami',
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.api_key}`,
    }),
    validateResponse: (data) => !!data.id,
    getAccountInfo: (data) => ({ id: data.id, email: data.email }),
  },
  sendgrid: {
    endpoint: 'https://api.sendgrid.com/v3/user/profile',
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.api_key}`,
    }),
    validateResponse: (data) => !!data.email || !data.errors,
    getAccountInfo: (data) => ({ email: data.email }),
  },
  twilio: {
    endpoint: 'https://api.twilio.com/2010-04-01/Accounts.json',
    buildHeaders: (creds) => ({
      'Authorization': 'Basic ' + Buffer.from(`${creds.account_sid}:${creds.auth_token}`).toString('base64'),
    }),
    validateResponse: (data) => Array.isArray(data.accounts) || !!data.sid,
  },
  mailchimp: {
    endpoint: 'https://us1.api.mailchimp.com/3.0/ping', // datacenter will be in credentials
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.api_key}`,
    }),
    validateResponse: (data) => data.health_status === 'Everything\'s Chimpy!',
  },
  
  // Slack - uses bot token (long-lived, no refresh needed)
  slack: {
    endpoint: 'https://slack.com/api/auth.test',
    method: 'POST',
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.bot_token || creds.access_token || creds.token}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    }),
    validateResponse: (data) => data.ok === true,
    getAccountInfo: (data) => ({ team: data.team, user: data.user, team_id: data.team_id }),
  },
  
  // OAuth providers - GitHub
  github: {
    endpoint: 'https://api.github.com/user',
    tokenEndpoint: 'https://github.com/login/oauth/access_token',
    usesOAuth: true,
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.token || creds.access_token}`,
      'Accept': 'application/vnd.github+json',
    }),
    validateResponse: (data) => !!data.login,
    getAccountInfo: (data) => ({ login: data.login, name: data.name, email: data.email }),
  },
  
  // OAuth providers - HubSpot
  hubspot: {
    endpoint: 'https://api.hubapi.com/crm/v3/objects/contacts?limit=1',
    tokenEndpoint: 'https://api.hubapi.com/oauth/v1/token',
    usesOAuth: true,
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.access_token}`,
    }),
    validateResponse: (data) => 'results' in data,
  },
  
  // OAuth providers - Salesforce
  salesforce: {
    endpoint: 'https://login.salesforce.com/services/oauth2/userinfo',
    tokenEndpoint: 'https://login.salesforce.com/services/oauth2/token',
    usesOAuth: true,
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.access_token}`,
    }),
    validateResponse: (data) => !!data.email || !!data.user_id,
    getAccountInfo: (data) => ({ email: data.email, name: data.name, user_id: data.user_id }),
  },
  
  // OAuth providers - Microsoft
  microsoft: {
    endpoint: 'https://graph.microsoft.com/v1.0/me',
    tokenEndpoint: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    usesOAuth: true,
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.access_token}`,
    }),
    validateResponse: (data) => !!data.mail || !!data.userPrincipalName,
    getAccountInfo: (data) => ({ email: data.mail || data.userPrincipalName, name: data.displayName }),
  },
  
  // OAuth providers - Dropbox
  dropbox: {
    endpoint: 'https://api.dropboxapi.com/2/users/get_current_account',
    method: 'POST',
    tokenEndpoint: 'https://api.dropbox.com/oauth2/token',
    usesOAuth: true,
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.access_token}`,
    }),
    validateResponse: (data) => !!data.account_id,
    getAccountInfo: (data) => ({ email: data.email, name: data.name?.display_name }),
  },
  
  // OAuth providers - Zoom
  zoom: {
    endpoint: 'https://api.zoom.us/v2/users/me',
    tokenEndpoint: 'https://zoom.us/oauth/token',
    usesOAuth: true,
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.access_token}`,
    }),
    validateResponse: (data) => !!data.id,
    getAccountInfo: (data) => ({ email: data.email, name: `${data.first_name} ${data.last_name}` }),
  },
  
  // OAuth providers - Asana
  asana: {
    endpoint: 'https://app.asana.com/api/1.0/users/me',
    tokenEndpoint: 'https://app.asana.com/-/oauth_token',
    usesOAuth: true,
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.access_token}`,
    }),
    validateResponse: (data) => !!data.data?.gid,
    getAccountInfo: (data) => ({ email: data.data?.email, name: data.data?.name }),
  },
  
  // OAuth providers - Google services (all use same token endpoint)
  gmail: {
    endpoint: 'https://gmail.googleapis.com/gmail/v1/users/me/profile',
    tokenEndpoint: 'https://oauth2.googleapis.com/token',
    usesOAuth: true,
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.access_token}`,
    }),
    validateResponse: (data) => !!data.emailAddress,
    getAccountInfo: (data) => ({ email: data.emailAddress, messagesTotal: data.messagesTotal }),
  },
  google_sheets: {
    // Use Sheets API endpoint - userinfo requires profile scope which we don't request
    endpoint: 'https://sheets.googleapis.com/v4/spreadsheets?pageSize=1',
    tokenEndpoint: 'https://oauth2.googleapis.com/token',
    usesOAuth: true,
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.access_token}`,
    }),
    // This endpoint may return empty array if no spreadsheets, that's still valid
    validateResponse: (data) => data.spreadsheets !== undefined || !data.error,
    getAccountInfo: () => ({ connected: true }),
  },
  google_drive: {
    // Use Drive API endpoint - userinfo requires profile scope which we don't request
    endpoint: 'https://www.googleapis.com/drive/v3/about?fields=user',
    tokenEndpoint: 'https://oauth2.googleapis.com/token',
    usesOAuth: true,
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.access_token}`,
    }),
    validateResponse: (data) => !!data.user || !data.error,
    getAccountInfo: (data) => ({ 
      email: data.user?.emailAddress, 
      name: data.user?.displayName,
    }),
  },
  google_calendar: {
    // Use Calendar API endpoint - the userinfo endpoint requires profile/email scope which we don't request
    endpoint: 'https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=1',
    tokenEndpoint: 'https://oauth2.googleapis.com/token',
    usesOAuth: true,
    buildHeaders: (creds) => ({
      'Authorization': `Bearer ${creds.access_token}`,
    }),
    validateResponse: (data) => !!data.items || data.kind === 'calendar#calendarList',
    getAccountInfo: (data) => ({ 
      calendars: data.items?.length || 0,
      primary: data.items?.find((c: any) => c.primary)?.summary || data.items?.[0]?.summary,
    }),
  },
  
  // AI providers - Gemini (Google AI)
  // Note: Gemini API requires API key as query parameter, not header
  gemini: {
    endpoint: (creds) => `https://generativelanguage.googleapis.com/v1/models?key=${encodeURIComponent(creds.api_key || creds.token || '')}`,
    buildHeaders: () => ({}), // No headers needed, key is in URL
    validateResponse: (data) => Array.isArray(data.models),
    getAccountInfo: (data) => ({ models_available: data.models?.length || 0 }),
  },
  // Alias for google provider (when created as "google" instead of "gemini")
  google: {
    endpoint: (creds) => `https://generativelanguage.googleapis.com/v1/models?key=${encodeURIComponent(creds.api_key || creds.token || '')}`,
    buildHeaders: () => ({}), // No headers needed, key is in URL
    validateResponse: (data) => Array.isArray(data.models),
    getAccountInfo: (data) => ({ models_available: data.models?.length || 0 }),
  },
  
  // =======================================================================
  // NOTE: Cal.com, Linear, and other integrations are now handled by the
  // generic system above. They don't need hardcoded configs because:
  // 1. Metadata testConfig is set by Opus when creating the integration
  // 2. Generic error detection handles HTTP 200 errors
  // 3. Auto-discovery tries common auth patterns
  // =======================================================================
};

// Generic OAuth token refresh - works with any OAuth 2.0 provider
async function refreshOAuthToken(creds: Record<string, string>, tokenEndpoint?: string): Promise<string> {
  // Determine token endpoint from credentials or use provided
  const endpoint = tokenEndpoint || creds.token_endpoint;
  
  if (!endpoint) {
    throw new Error('No token endpoint available for OAuth refresh');
  }
  
  if (!creds.client_id || !creds.client_secret || !creds.refresh_token) {
    throw new Error('OAuth credentials incomplete. Need client_id, client_secret, and refresh_token.');
  }
  
  // Try form-urlencoded first (most common)
  let response = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: creds.client_id,
      client_secret: creds.client_secret,
      refresh_token: creds.refresh_token,
      grant_type: 'refresh_token',
    }),
  });
  
  // Some providers (like Notion) require JSON
  if (!response.ok) {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 
        'Content-Type': 'application/json',
        'Accept': 'application/json',
      },
      body: JSON.stringify({
        client_id: creds.client_id,
        client_secret: creds.client_secret,
        refresh_token: creds.refresh_token,
        grant_type: 'refresh_token',
      }),
    });
  }
  
  // Handle different response formats
  const contentType = response.headers.get('content-type') || '';
  let data: Record<string, unknown>;
  
  if (contentType.includes('application/x-www-form-urlencoded')) {
    const text = await response.text();
    data = Object.fromEntries(new URLSearchParams(text));
  } else {
    data = await response.json();
  }
  
  if (!response.ok || data.error) {
    throw new Error(String(data.error_description || data.error || 'Failed to refresh OAuth token'));
  }
  
  return data.access_token as string;
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const resolvedParams = await Promise.resolve(params);
    const integrationId = resolvedParams.id;

    const body = await req.json();
    let { environmentId } = body;

    if (!environmentId) {
      return NextResponse.json(
        { error: 'environmentId is required' },
        { status: 400 }
      );
    }

    // Get integration account first to get workspaceId
    const integrationBasic = await prisma.integrationAccount.findUnique({
      where: { id: integrationId },
      select: { workspaceId: true },
    });

    if (!integrationBasic) {
      return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
    }

    // If environmentId looks like a slug (not a UUID), look up the actual ID
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(environmentId);
    if (!isUuid) {
      const environment = await prisma.environment.findFirst({
        where: {
          workspaceId: integrationBasic.workspaceId,
          slug: environmentId,
        },
      });
      if (!environment) {
        return NextResponse.json(
          { error: `Environment '${environmentId}' not found` },
          { status: 404 }
        );
      }
      environmentId = environment.id;
    }

    // Get integration account with credentials
    const integration = await prisma.integrationAccount.findUnique({
      where: { id: integrationId },
      include: {
        credentials: {
          where: { environmentId },
        },
      },
    });

    if (!integration) {
      return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
    }

    // Verify workspace access
    const membership = await prisma.workspaceMembership.findFirst({
      where: {
        userId: session.user.id,
        workspaceId: integration.workspaceId,
      },
    });

    if (!membership) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    const credential = integration.credentials[0];
    if (!credential) {
      return NextResponse.json(
        { error: 'No credentials found for this environment' },
        { status: 404 }
      );
    }

    // Test connection based on provider
    let testResult = false;
    let accountInfo = null;
    let error = null;

    try {
      // Get credentials from encrypted storage
      const creds = getCredentialsObject(credential.credentialsRef);
      
      // Debug: Log what credentials we have (without sensitive values)
      console.log(`[Integration Test] Provider: ${integration.provider}`);
      console.log(`[Integration Test] Connection method: ${integration.connectionMethod}`);
      console.log(`[Integration Test] Credential keys:`, Object.keys(creds));
      console.log(`[Integration Test] Has access_token:`, !!creds.access_token);
      console.log(`[Integration Test] Has refresh_token:`, !!creds.refresh_token);
      console.log(`[Integration Test] Has client_id:`, !!creds.client_id);
      console.log(`[Integration Test] Has client_secret:`, !!creds.client_secret);
      console.log(`[Integration Test] Has token_endpoint:`, !!creds.token_endpoint);
      if (creds.access_token) {
        console.log(`[Integration Test] Access token length:`, creds.access_token.length);
        console.log(`[Integration Test] Access token prefix:`, creds.access_token.substring(0, 20) + '...');
      }
      
      // Determine if this is an OAuth provider
      const isOAuthProvider = integration.connectionMethod === 'oauth' || 
                              !!creds.access_token || 
                              !!creds.refresh_token ||
                              !!creds.client_id;
      
      console.log(`[Integration Test] Is OAuth provider:`, isOAuthProvider);
      
      // Get token endpoint for OAuth providers
      const oauthMetadata = (integration.oauthMetadata as Record<string, any>) || {};
      const oauthConfig = oauthMetadata.oauthConfig as { tokenEndpoint?: string } | undefined;
      const tokenEndpoint = creds.token_endpoint || oauthConfig?.tokenEndpoint;
      
      console.log(`[Integration Test] Token endpoint:`, tokenEndpoint || 'not set');
      
      // Helper to replace placeholders like {{api_key}}, {{token}}, {{key}}, etc.
      const replacePlaceholders = (template: string): string => {
        return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
          // Support common aliases
          if (key === 'key') return creds.api_key || creds.token || Object.values(creds)[0] || '';
          return creds[key] || '';
        });
      };
      
      // Get test config using account-first priority (account metadata > provider metadata)
      const { getTestConfig } = await import('@/lib/integrations/metadata-resolver');
      const testConfig = await getTestConfig(integration);
      
      // =======================================================================
      // GENERIC TESTING STRATEGY
      // =======================================================================
      // 1. Primary: Use testConfig from account metadata (account-first priority)
      // 2. Fallback: Legacy hardcoded configs (being phased out)
      // 3. Last resort: Smart auto-discovery with common patterns
      // =======================================================================
      
      // Helper to make a test request and validate response generically
      // Automatically refreshes OAuth tokens if request fails with 401/403
      const makeTestRequest = async (
        testEndpoint: string, 
        method: string, 
        headers: Record<string, string>,
        body?: string,
        shouldRefreshToken = false,
        refreshEndpoint?: string
      ): Promise<{ success: boolean; data: any; error?: string; refreshedToken?: boolean }> => {
        console.log(`[Integration Test] Making request to: ${testEndpoint}`);
        console.log(`[Integration Test] Method: ${method}`);
        console.log(`[Integration Test] Auth header present:`, !!headers['Authorization']);
        console.log(`[Integration Test] Should refresh on auth error:`, shouldRefreshToken);
        console.log(`[Integration Test] Refresh endpoint:`, refreshEndpoint || 'not provided');
        
        let response = await fetch(testEndpoint, { method, headers, body });
        console.log(`[Integration Test] Response status:`, response.status);
        
        let data: any;
        try {
          data = await response.json();
        } catch {
          // Not JSON - check if response is OK
          if (response.ok) {
            return { success: true, data: { status: 'ok' } };
          }
          return { success: false, data: null, error: `HTTP ${response.status}` };
        }
        
        // Check for errors in response body (many APIs return errors with HTTP 200)
        const bodyError = detectErrorInResponse(data);
        if (bodyError) {
          // If it's an OAuth provider and we got an auth error, try refreshing the token
          if (isOAuthProvider && (response.status === 401 || response.status === 403 || 
              bodyError.toLowerCase().includes('authentication') || 
              bodyError.toLowerCase().includes('token') ||
              bodyError.toLowerCase().includes('credential'))) {
            console.log(`[Integration Test] Auth error detected, attempting token refresh...`);
            
            try {
              const newAccessToken = await refreshOAuthToken(creds, tokenEndpoint);
              
              // Update credentials with new token
              creds.access_token = newAccessToken;
              
              // Update the Authorization header
              const bearerHeader = headers['Authorization'];
              if (bearerHeader && bearerHeader.startsWith('Bearer ')) {
                headers['Authorization'] = `Bearer ${newAccessToken}`;
              }
              
              // Retry the request with the new token
              console.log(`[Integration Test] Retrying request with refreshed token...`);
              response = await fetch(testEndpoint, { method, headers, body });
              
              try {
                data = await response.json();
              } catch {
                if (response.ok) {
                  return { success: true, data: { status: 'ok' }, refreshedToken: true };
                }
                return { success: false, data: null, error: `HTTP ${response.status} (after refresh)` };
              }
              
              // Re-check errors after retry
              const retryBodyError = detectErrorInResponse(data);
              if (retryBodyError && (response.status === 401 || response.status === 403)) {
                return { success: false, data, error: retryBodyError };
              }
              
              // If retry succeeded, save the new token
              if (response.ok && !detectErrorInResponse(data)) {
                // Update credential in database with new token
                const updatedCreds = { ...creds, access_token: newAccessToken };
                await prisma.integrationCredential.update({
                  where: { id: credential.id },
                  data: {
                    credentialsRef: encryptCredential(JSON.stringify(updatedCreds)),
                  },
                });
                
                return { success: true, data, refreshedToken: true };
              }
            } catch (refreshError: any) {
              console.error('[Integration Test] Token refresh failed:', refreshError);
              return { success: false, data, error: `Authentication failed and token refresh failed: ${refreshError.message || refreshError}` };
            }
          }
          
          return { success: false, data, error: bodyError };
        }
        
        // Check HTTP status - also try refresh for 401/403
        if (!response.ok) {
          // If it's an OAuth provider and we got 401/403, try refreshing the token
          if (isOAuthProvider && (response.status === 401 || response.status === 403)) {
            console.log(`[Integration Test] HTTP ${response.status} detected, attempting token refresh...`);
            
            try {
              const newAccessToken = await refreshOAuthToken(creds, tokenEndpoint);
              
              // Update credentials with new token
              creds.access_token = newAccessToken;
              
              // Update the Authorization header
              const bearerHeader = headers['Authorization'];
              if (bearerHeader && bearerHeader.startsWith('Bearer ')) {
                headers['Authorization'] = `Bearer ${newAccessToken}`;
              }
              
              // Retry the request with the new token
              console.log(`[Integration Test] Retrying request with refreshed token...`);
              response = await fetch(testEndpoint, { method, headers, body });
              
              try {
                data = await response.json();
              } catch {
                if (response.ok) {
                  return { success: true, data: { status: 'ok' }, refreshedToken: true };
                }
                return { success: false, data: null, error: `HTTP ${response.status} (after refresh)` };
              }
              
              // Re-check after retry
              const retryBodyError = detectErrorInResponse(data);
              if (retryBodyError) {
                return { success: false, data, error: retryBodyError };
              }
              
              // If retry succeeded, save the new token
              if (response.ok) {
                const updatedCreds = { ...creds, access_token: newAccessToken };
                await prisma.integrationCredential.update({
                  where: { id: credential.id },
                  data: {
                    credentialsRef: encryptCredential(JSON.stringify(updatedCreds)),
                  },
                });
                
                return { success: true, data, refreshedToken: true };
              }
              
              // Still failed after refresh
              const httpError = data.error?.message || data.error_description || data.error || data.message || `HTTP ${response.status}`;
              return { success: false, data, error: httpError };
            } catch (refreshError: any) {
              console.error('[Integration Test] Token refresh failed:', refreshError);
              const httpError = data.error?.message || data.error_description || data.error || data.message || `HTTP ${response.status}`;
              return { success: false, data, error: `${httpError} (token refresh failed: ${refreshError.message || refreshError})` };
            }
          }
          
          const httpError = data.error?.message || data.error_description || data.error || data.message || `HTTP ${response.status}`;
          return { success: false, data, error: httpError };
        }
        
        // Validate success
        const isSuccess = detectSuccessInResponse(data);
        return { success: isSuccess, data, error: isSuccess ? undefined : 'Response validation failed' };
      };
      
      // PRIMARY: Use test config (account-first priority)
      if (testConfig && testConfig.endpoint) {
        console.log(`[Integration Test] Using metadata config for ${integration.provider}`);
        
        const headers: Record<string, string> = {};
        
        // Add configured headers with placeholder replacement
        if (testConfig.headers) {
          for (const [key, value] of Object.entries(testConfig.headers)) {
            headers[key] = replacePlaceholders(String(value));
          }
        }
        
        // Add auth header if specified
        if (testConfig.authHeader) {
          headers['Authorization'] = replacePlaceholders(testConfig.authHeader);
        }
        
        // Build endpoint URL - support query parameter API keys
        let endpoint = testConfig.endpoint;
        if (endpoint.includes('{{')) {
          endpoint = replacePlaceholders(endpoint);
        }
        
        // Prepare body if configured (check if body exists on testConfig)
        let body: string | undefined;
        if ('body' in testConfig && testConfig.body) {
          body = replacePlaceholders(testConfig.body as string);
        }
        
        // Use generic test request helper
        const result = await makeTestRequest(
          endpoint,
          testConfig.method || 'GET',
          headers,
          body,
          isOAuthProvider,
          tokenEndpoint
        );
        
        if (!result.success) {
          throw new Error(result.error || 'Connection test failed');
        }
        
        testResult = true;
        accountInfo = extractAccountInfo(result.data);
      }
      // FALLBACK 1: Known provider configs (for integrations created before testConfig was stored)
      else {
        const knownConfig = getKnownProviderTestConfig(integration.provider);
        
        if (knownConfig && knownConfig.endpoint) {
          console.log(`[Integration Test] Using known provider config for ${integration.provider}`);
          
          const headers: Record<string, string> = {};
          
          // Add configured headers with placeholder replacement
          if (knownConfig.headers) {
            for (const [key, value] of Object.entries(knownConfig.headers)) {
              headers[key] = replacePlaceholders(String(value));
            }
          }
          
          // Add auth header if specified
          if (knownConfig.authHeader) {
            headers['Authorization'] = replacePlaceholders(knownConfig.authHeader);
          }
          
          // Build endpoint URL
          let endpoint = knownConfig.endpoint;
          if (endpoint.includes('{{')) {
            endpoint = replacePlaceholders(endpoint);
          }
          
          // Prepare body if configured
          let body: string | undefined;
          if (knownConfig.body) {
            body = replacePlaceholders(knownConfig.body);
          }
          
          const result = await makeTestRequest(
            endpoint,
            knownConfig.method || 'GET',
            headers,
            body,
            isOAuthProvider,
            tokenEndpoint
          );
          
          if (!result.success) {
            throw new Error(result.error || 'Connection test failed');
          }
          
          testResult = true;
          accountInfo = extractAccountInfo(result.data);
        }
        // FALLBACK 2: Legacy hardcoded configs (being phased out)
        else {
          const normalizedProvider = integration.provider.toLowerCase().replace(/[\s-]/g, '');
          const providerConfig = providerTestConfigs[normalizedProvider] || providerTestConfigs[integration.provider];
          
          if (providerConfig) {
            console.log(`[Integration Test] Using legacy hardcoded config for ${integration.provider}`);
            console.log(`[Integration Test] Provider usesOAuth:`, providerConfig.usesOAuth);
            console.log(`[Integration Test] Provider tokenEndpoint:`, providerConfig.tokenEndpoint);
            console.log(`[Integration Test] creds.access_token present:`, !!creds.access_token);
            console.log(`[Integration Test] creds.access_token value:`, creds.access_token ? `${creds.access_token.substring(0, 20)}... (${creds.access_token.length} chars)` : 'MISSING');
            
            const endpoint = typeof providerConfig.endpoint === 'function' 
              ? providerConfig.endpoint(creds)
              : providerConfig.endpoint;
            
            const headers = providerConfig.buildHeaders(creds);
            console.log(`[Integration Test] Built Authorization header:`, headers['Authorization'] ? `${headers['Authorization'].substring(0, 30)}...` : 'MISSING');
            
            // Special case: GraphQL APIs need body
            let body: string | undefined;
            if (endpoint.includes('graphql')) {
              body = JSON.stringify({ query: '{ viewer { id name email } }' });
            }
            
            // Debug: Log the headers being used
            console.log(`[Integration Test] Headers for ${integration.provider}:`, Object.keys(headers));
            console.log(`[Integration Test] Auth header value prefix:`, headers['Authorization']?.substring(0, 30) + '...');
            
            const result = await makeTestRequest(
              endpoint, 
              providerConfig.method || 'GET', 
              headers, 
              body,
              providerConfig.usesOAuth || isOAuthProvider,
              providerConfig.tokenEndpoint || tokenEndpoint
            );
            
            if (!result.success) {
              throw new Error(result.error || 'Connection test failed');
            }
            
            testResult = true;
            accountInfo = extractAccountInfo(result.data);
          }
          // LAST RESORT: Smart auto-discovery using common API patterns
          else {
          console.log(`[Integration Test] Auto-discovering auth for ${integration.provider}`);
          
          // Extract the API key from credentials (try common field names)
          const apiKey = creds.api_key || creds.apiKey || creds.token || creds.access_token || 
                         creds.secret_key || creds.secretKey || creds.key || Object.values(creds)[0] || '';
          
          if (!apiKey) {
            throw new Error('No API key found in credentials');
          }
          
          // Common authentication patterns used by APIs
          const authPatterns: Array<{ name: string; headers: Record<string, string>; queryParam?: string }> = [
            { name: 'Bearer', headers: { 'Authorization': `Bearer ${apiKey}` } },
            { name: 'x-api-key', headers: { 'x-api-key': apiKey } },
            { name: 'Api-Key', headers: { 'Api-Key': apiKey } },
            { name: 'X-API-KEY', headers: { 'X-API-KEY': apiKey } },
            { name: 'apiKey query', headers: {}, queryParam: `apiKey=${encodeURIComponent(apiKey)}` },
            { name: 'api_key query', headers: {}, queryParam: `api_key=${encodeURIComponent(apiKey)}` },
            { name: 'key query', headers: {}, queryParam: `key=${encodeURIComponent(apiKey)}` },
          ];
          
          // Get effective metadata for baseUrl
          const { getEffectiveMetadata } = await import('@/lib/integrations/metadata-resolver');
          const effectiveMetadata = await getEffectiveMetadata(integration);
          
          // Common test endpoints
          const baseUrl = effectiveMetadata.baseUrl || `https://api.${integration.provider.toLowerCase().replace(/[\s.-]/g, '')}.com`;
          const testEndpoints = ['/v1/me', '/me', '/user', '/v1/user', '/account', '/v2/me', '/api/me'];
          
          let discovered = false;
          
          for (const testEndpoint of testEndpoints) {
            if (discovered) break;
            
            for (const pattern of authPatterns) {
              try {
                const url = pattern.queryParam 
                  ? `${baseUrl}${testEndpoint}?${pattern.queryParam}`
                  : `${baseUrl}${testEndpoint}`;
                
                const result = await makeTestRequest(
                  url, 
                  'GET', 
                  pattern.headers,
                  undefined,
                  false, // Auto-discovery is for API key providers, not OAuth
                  undefined
                );
                
                if (result.success) {
                  testResult = true;
                  discovered = true;
                  accountInfo = extractAccountInfo(result.data);
                  console.log(`[Integration Test] ✓ Discovered auth: ${pattern.name} at ${testEndpoint}`);
                  break;
                }
              } catch {
                // Try next pattern
              }
            }
          }
          
          if (!discovered) {
            return NextResponse.json({
              success: false,
              error: `Could not auto-discover authentication for ${integration.displayName}.`,
              provider: integration.provider,
              hint: 'The AI agent should configure testConfig metadata when creating this integration.',
              needsConfig: true,
            }, { status: 200 });
          }
          }
        }
      }
    } catch (err: any) {
      error = err.message || 'Connection test failed';
      testResult = false;
      console.error(`[Integration Test] ${integration.provider} failed:`, err);
    }

    // Update credential status
    await prisma.integrationCredential.update({
      where: { id: credential.id },
      data: {
        lastTestResult: testResult ? 'success' : 'failed',
        lastTestError: error,
        lastVerifiedAt: new Date(),
        status: testResult ? 'active' : 'invalid',
      },
    });

    return NextResponse.json({
      success: testResult,
      accountInfo,
      error,
    });
  } catch (error: any) {
    console.error('Integration test error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

