/**
 * Server-owned OAuth client credentials.
 *
 * Integration metadata can be edited by users and agents, so it must never decide
 * which environment variable is read or which host receives it. Each credential
 * pair is bound here to the hosts allowed to see it. To support another provider
 * with server-side credentials, add it to this list.
 */

import type { OAuthConfig } from '@/lib/types/integration';

const OAUTH_CLIENTS = [
  { id: 'GOOGLE_CLIENT_ID', secret: 'GOOGLE_CLIENT_SECRET', tokenHosts: ['oauth2.googleapis.com'] },
  { id: 'GITHUB_CLIENT_ID', secret: 'GITHUB_CLIENT_SECRET', tokenHosts: ['github.com'] },
  { id: 'SLACK_CLIENT_ID', secret: 'SLACK_CLIENT_SECRET', tokenHosts: ['slack.com'] },
  { id: 'NOTION_CLIENT_ID', secret: 'NOTION_CLIENT_SECRET', tokenHosts: ['api.notion.com'] },
  { id: 'FACEBOOK_APP_ID', secret: 'FACEBOOK_APP_SECRET', tokenHosts: ['graph.facebook.com'] },
];

/**
 * Return the server's credentials for this config, or null if the variables are
 * not a known pair, are not set, or the token endpoint is not one of their hosts.
 */
export function resolveOAuthClient(
  config: Pick<OAuthConfig, 'clientIdEnvVar' | 'clientSecretEnvVar' | 'tokenEndpoint'>
): { clientId: string; clientSecret: string } | null {
  const client = OAUTH_CLIENTS.find(
    (c) => c.id === config.clientIdEnvVar && c.secret === config.clientSecretEnvVar
  );
  if (!client) return null;

  let endpoint: URL;
  try {
    endpoint = new URL(config.tokenEndpoint);
  } catch {
    return null;
  }
  // `host` includes any non-default port, so only the standard HTTPS port matches
  if (endpoint.protocol !== 'https:' || !client.tokenHosts.includes(endpoint.host)) return null;

  const clientId = process.env[client.id];
  const clientSecret = process.env[client.secret];
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}
