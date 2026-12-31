import { Integration, IntegrationProvider } from '../types/integration';

// Mock data - matches INTEGRATION_ACCOUNT and INTEGRATION_CREDENTIAL tables
export const mockIntegrations: Integration[] = [
  {
    id: 'stripe',
    name: 'Stripe',
    provider: 'stripe',
    icon: '$',
    description: 'Payment processing and billing',
    status: 'connected',
    environments: {
      dev: 'connected',
      test: 'connected',
      prod: 'not_configured',
    },
    lastChecked: new Date(Date.now() - 5 * 60 * 1000),
  },
  {
    id: 'notion',
    name: 'Notion',
    provider: 'notion',
    icon: 'N',
    description: 'Workspace and knowledge management',
    status: 'connected',
    environments: {
      dev: 'connected',
      test: 'expired',
      prod: 'not_configured',
    },
    lastChecked: new Date(Date.now() - 15 * 60 * 1000),
  },
  {
    id: 'hubspot',
    name: 'HubSpot',
    provider: 'hubspot',
    icon: 'H',
    description: 'CRM and marketing automation',
    status: 'not_configured',
    environments: {
      dev: 'not_configured',
      test: 'not_configured',
      prod: 'not_configured',
    },
  },
  {
    id: 'salesforce',
    name: 'Salesforce',
    provider: 'salesforce',
    icon: 'SF',
    description: 'Enterprise CRM',
    status: 'expired',
    environments: {
      dev: 'connected',
      test: 'expired',
      prod: 'expired',
    },
    lastChecked: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000),
  },
  {
    id: 'slack',
    name: 'Slack',
    provider: 'slack',
    icon: '💬',
    description: 'Team communication and notifications',
    status: 'connected',
    environments: {
      dev: 'connected',
      test: 'connected',
      prod: 'connected',
    },
    lastChecked: new Date(Date.now() - 10 * 60 * 1000),
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    provider: 'gemini',
    icon: '🤖',
    description: 'AI text generation and analysis',
    status: 'connected',
    environments: {
      dev: 'connected',
      test: 'connected',
      prod: 'not_configured',
    },
    lastChecked: new Date(Date.now() - 30 * 60 * 1000),
  },
];

export const mockIntegrationProviders: IntegrationProvider[] = [
  {
    id: 'stripe',
    name: 'Stripe',
    icon: 'S',
    description: 'Payment processing and billing',
    authMethod: 'api-key',
  },
  {
    id: 'notion',
    name: 'Notion',
    icon: 'N',
    description: 'Workspace and knowledge management',
    authMethod: 'oauth',
  },
  {
    id: 'hubspot',
    name: 'HubSpot',
    icon: 'H',
    description: 'CRM and marketing automation',
    authMethod: 'oauth',
  },
  {
    id: 'salesforce',
    name: 'Salesforce',
    icon: 'SF',
    description: 'Enterprise CRM',
    authMethod: 'oauth',
  },
];

