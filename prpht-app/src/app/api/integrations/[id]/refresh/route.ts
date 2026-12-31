import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { IntegrationMetadata } from '@/lib/types/integration';

type RouteParams = { params: Promise<{ id: string }> };

// Known provider configurations (subset of the full list in tool-executor.ts)
// This is a quick-reference for common providers that need proper auth fields
const knownProviders: Record<string, IntegrationMetadata> = {
  gmail: {
    displayName: 'Gmail',
    description: 'Email sending and inbox management',
    icon: '📧',
    baseUrl: 'https://gmail.googleapis.com/gmail/v1',
    docsUrl: 'https://developers.google.com/gmail/api',
    dashboardUrl: 'https://console.cloud.google.com/apis',
    capabilities: ['Send', 'Read', 'Labels', 'Threads', 'Attachments'],
    authFields: [
      { key: 'client_id', label: 'Client ID', type: 'text', required: true, placeholder: 'xxx.apps.googleusercontent.com' },
      { key: 'client_secret', label: 'Client Secret', type: 'password', required: true },
      { key: 'refresh_token', label: 'Refresh Token', type: 'password', required: true, description: 'Get from OAuth Playground' },
    ],
  },
  google_sheets: {
    displayName: 'Google Sheets',
    description: 'Spreadsheet data and automation',
    icon: '📊',
    baseUrl: 'https://sheets.googleapis.com/v4',
    docsUrl: 'https://developers.google.com/sheets/api',
    dashboardUrl: 'https://console.cloud.google.com/apis',
    capabilities: ['Read', 'Write', 'Format', 'Formulas'],
    authFields: [
      { key: 'client_id', label: 'Client ID', type: 'text', required: true },
      { key: 'client_secret', label: 'Client Secret', type: 'password', required: true },
      { key: 'refresh_token', label: 'Refresh Token', type: 'password', required: true },
    ],
  },
  google_drive: {
    displayName: 'Google Drive',
    description: 'File storage and management',
    icon: '📁',
    baseUrl: 'https://www.googleapis.com/drive/v3',
    docsUrl: 'https://developers.google.com/drive/api',
    dashboardUrl: 'https://console.cloud.google.com/apis',
    capabilities: ['Upload', 'Download', 'Share', 'Folders'],
    authFields: [
      { key: 'client_id', label: 'Client ID', type: 'text', required: true },
      { key: 'client_secret', label: 'Client Secret', type: 'password', required: true },
      { key: 'refresh_token', label: 'Refresh Token', type: 'password', required: true },
    ],
  },
  google_calendar: {
    displayName: 'Google Calendar',
    description: 'Calendar events and scheduling',
    icon: '📅',
    baseUrl: 'https://www.googleapis.com/calendar/v3',
    docsUrl: 'https://developers.google.com/calendar/api',
    dashboardUrl: 'https://console.cloud.google.com/apis',
    capabilities: ['Events', 'Calendars', 'FreeBusy', 'Reminders'],
    authFields: [
      { key: 'client_id', label: 'Client ID', type: 'text', required: true },
      { key: 'client_secret', label: 'Client Secret', type: 'password', required: true },
      { key: 'refresh_token', label: 'Refresh Token', type: 'password', required: true },
    ],
  },
  slack: {
    displayName: 'Slack',
    description: 'Team communication and notifications',
    icon: '💬',
    baseUrl: 'https://slack.com/api',
    docsUrl: 'https://api.slack.com/docs',
    dashboardUrl: 'https://api.slack.com/apps',
    capabilities: ['Messages', 'Channels', 'Users', 'Files', 'Reactions'],
    authFields: [
      { key: 'bot_token', label: 'Bot Token', type: 'password', required: true, placeholder: 'xoxb-...' },
      { key: 'signing_secret', label: 'Signing Secret', type: 'password', required: false },
    ],
  },
  stripe: {
    displayName: 'Stripe',
    description: 'Payment processing and billing',
    icon: '💳',
    baseUrl: 'https://api.stripe.com/v1',
    docsUrl: 'https://stripe.com/docs/api',
    dashboardUrl: 'https://dashboard.stripe.com',
    capabilities: ['Payments', 'Customers', 'Subscriptions', 'Invoices'],
    authFields: [
      { key: 'api_key', label: 'Secret Key', type: 'password', required: true, placeholder: 'sk_live_... or sk_test_...' },
    ],
  },
  notion: {
    displayName: 'Notion',
    description: 'Workspace and database management',
    icon: '📝',
    baseUrl: 'https://api.notion.com/v1',
    docsUrl: 'https://developers.notion.com/docs',
    dashboardUrl: 'https://www.notion.so/my-integrations',
    capabilities: ['Pages', 'Databases', 'Blocks', 'Users'],
    authFields: [
      { key: 'api_key', label: 'Integration Token', type: 'password', required: true, placeholder: 'secret_...' },
    ],
  },
  openai: {
    displayName: 'OpenAI',
    description: 'AI models and completions',
    icon: '🤖',
    baseUrl: 'https://api.openai.com/v1',
    docsUrl: 'https://platform.openai.com/docs',
    dashboardUrl: 'https://platform.openai.com',
    capabilities: ['Chat', 'Completions', 'Embeddings', 'Images', 'Audio'],
    authFields: [
      { key: 'api_key', label: 'API Key', type: 'password', required: true, placeholder: 'sk-...' },
    ],
  },
  github: {
    displayName: 'GitHub',
    description: 'Code repository and issues',
    icon: '🐙',
    baseUrl: 'https://api.github.com',
    docsUrl: 'https://docs.github.com/en/rest',
    dashboardUrl: 'https://github.com/settings/tokens',
    capabilities: ['Repos', 'Issues', 'PRs', 'Actions', 'Webhooks'],
    authFields: [
      { key: 'token', label: 'Personal Access Token', type: 'password', required: true, placeholder: 'ghp_...' },
    ],
  },
  hubspot: {
    displayName: 'HubSpot',
    description: 'CRM and marketing automation',
    icon: '🧲',
    baseUrl: 'https://api.hubapi.com',
    docsUrl: 'https://developers.hubspot.com/docs/api',
    dashboardUrl: 'https://app.hubspot.com/developer',
    capabilities: ['Contacts', 'Companies', 'Deals', 'Email', 'Marketing'],
    authFields: [
      { key: 'access_token', label: 'Private App Access Token', type: 'password', required: true, placeholder: 'pat-...' },
    ],
  },
  airtable: {
    displayName: 'Airtable',
    description: 'Database and spreadsheet platform',
    icon: '🗂️',
    baseUrl: 'https://api.airtable.com/v0',
    docsUrl: 'https://airtable.com/developers/web/api',
    dashboardUrl: 'https://airtable.com/create/tokens',
    capabilities: ['Bases', 'Tables', 'Records', 'Views'],
    authFields: [
      { key: 'api_key', label: 'Personal Access Token', type: 'password', required: true, placeholder: 'pat...' },
    ],
  },
  sendgrid: {
    displayName: 'SendGrid',
    description: 'Email delivery service',
    icon: '📨',
    baseUrl: 'https://api.sendgrid.com/v3',
    docsUrl: 'https://docs.sendgrid.com/api-reference',
    dashboardUrl: 'https://app.sendgrid.com/settings/api_keys',
    capabilities: ['Send', 'Templates', 'Stats', 'Contacts'],
    authFields: [
      { key: 'api_key', label: 'API Key', type: 'password', required: true, placeholder: 'SG...' },
    ],
  },
  twilio: {
    displayName: 'Twilio',
    description: 'SMS, voice, and messaging',
    icon: '📱',
    baseUrl: 'https://api.twilio.com/2010-04-01',
    docsUrl: 'https://www.twilio.com/docs/api',
    dashboardUrl: 'https://console.twilio.com',
    capabilities: ['SMS', 'Voice', 'WhatsApp', 'Verify'],
    authFields: [
      { key: 'account_sid', label: 'Account SID', type: 'text', required: true, placeholder: 'AC...' },
      { key: 'auth_token', label: 'Auth Token', type: 'password', required: true },
    ],
  },
  anthropic: {
    displayName: 'Anthropic',
    description: 'Claude AI models',
    icon: '🧠',
    baseUrl: 'https://api.anthropic.com/v1',
    docsUrl: 'https://docs.anthropic.com',
    dashboardUrl: 'https://console.anthropic.com',
    capabilities: ['Messages', 'Completions'],
    authFields: [
      { key: 'api_key', label: 'API Key', type: 'password', required: true, placeholder: 'sk-ant-...' },
    ],
  },
  linear: {
    displayName: 'Linear',
    description: 'Issue tracking and project management',
    icon: '📋',
    baseUrl: 'https://api.linear.app',
    docsUrl: 'https://developers.linear.app/docs',
    dashboardUrl: 'https://linear.app/settings/api',
    capabilities: ['Issues', 'Projects', 'Cycles', 'Teams'],
    authFields: [
      { key: 'api_key', label: 'API Key', type: 'password', required: true },
    ],
  },
  facebook: {
    displayName: 'Facebook',
    description: 'Facebook Graph API',
    icon: '👥',
    baseUrl: 'https://graph.facebook.com/v18.0',
    docsUrl: 'https://developers.facebook.com/docs/graph-api',
    dashboardUrl: 'https://developers.facebook.com/apps',
    capabilities: ['Pages', 'Posts', 'Ads', 'Insights'],
    authFields: [], // OAuth handled automatically via Connect button
    oauthConfig: {
      authEndpoint: 'https://www.facebook.com/v18.0/dialog/oauth',
      tokenEndpoint: 'https://graph.facebook.com/v18.0/oauth/access_token',
      userInfoEndpoint: 'https://graph.facebook.com/v18.0/me',
      scopes: [
        'email',
        'pages_manage_posts',
        'pages_read_engagement',
        'pages_show_list',
        'public_profile',
      ],
      clientIdEnvVar: 'FACEBOOK_APP_ID',
      clientSecretEnvVar: 'FACEBOOK_APP_SECRET',
      userEmailPath: 'email',
    },
    testConfig: {
      endpoint: 'https://graph.facebook.com/v18.0/me',
      authHeader: 'Bearer {{access_token}}',
      successPath: 'id',
    },
  },
};

// POST - Refresh metadata from known providers
export async function POST(req: NextRequest, params: RouteParams) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const resolvedParams = await Promise.resolve(params.params);
    const integrationId = resolvedParams.id;

    // Get user's workspaces for access check
    const userWorkspaces = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      select: { workspaceId: true, role: true },
    });

    const integration = await prisma.integrationAccount.findFirst({
      where: {
        id: integrationId,
        workspaceId: { in: userWorkspaces.map((w) => w.workspaceId) },
      },
    });

    if (!integration) {
      return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
    }

    // Check if user has permission (owner or admin)
    const membership = userWorkspaces.find((w) => w.workspaceId === integration.workspaceId);
    if (!membership || !['owner', 'admin'].includes(membership.role)) {
      return NextResponse.json({ error: 'Permission denied' }, { status: 403 });
    }

    // Normalize provider name
    const normalizedProvider = integration.provider.toLowerCase().replace(/[^a-z0-9]/g, '_');
    
    // First, try to get from IntegrationProvider table (source of truth)
    let knownMeta: IntegrationMetadata | null = null;
    if (integration.providerId) {
      const provider = await prisma.integrationProvider.findUnique({
        where: { id: integration.providerId },
      });
      
      if (provider) {
        // Build metadata from provider record
        knownMeta = {
          baseUrl: undefined, // Provider doesn't store baseUrl directly
          docsUrl: undefined,
          dashboardUrl: undefined,
          capabilities: provider.capabilities || [],
          icon: provider.icon || undefined,
          authFields: (provider.apiKeyFields as unknown as IntegrationMetadata['authFields']) || undefined,
          oauthConfig: (provider.oauthConfig as unknown as IntegrationMetadata['oauthConfig']) || undefined,
          testConfig: (provider.testConfig as unknown as IntegrationMetadata['testConfig']) || undefined,
        };
      }
    }
    
    // Fall back to knownProviders list if no provider record exists
    if (!knownMeta) {
      knownMeta = knownProviders[normalizedProvider] || null;
    }
    
    if (!knownMeta) {
      return NextResponse.json({
        success: false,
        error: `No known configuration for provider: ${integration.provider}`,
        hint: 'You can manually update the metadata through the API or re-add the integration to get the latest configuration',
      }, { status: 404 });
    }

    // Merge with existing metadata (preserve user customizations)
    const existingMetadata = (integration.oauthMetadata as IntegrationMetadata) || {};
    const updatedMetadata: IntegrationMetadata = {
      ...knownMeta,
      // Preserve user's custom notes if they exist
      notes: existingMetadata.notes || knownMeta.notes,
    };

    // Update the integration
    await prisma.integrationAccount.update({
      where: { id: integrationId },
      data: {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        oauthMetadata: updatedMetadata as any,
        connectionMethod: normalizedProvider.startsWith('google') || normalizedProvider === 'gmail' ? 'oauth' : integration.connectionMethod,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Metadata refreshed for ${knownMeta.displayName}`,
      metadata: updatedMetadata,
      authFields: updatedMetadata.authFields,
    });
  } catch (error) {
    console.error('Error refreshing integration metadata:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
