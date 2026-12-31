import { Integration, IntegrationProvider, BuilderIntegration, IntegrationMetadata } from '../types/integration';
import { apiRequest } from './client';

export async function getIntegrations(): Promise<Integration[]> {
  // Add cache-busting timestamp to ensure fresh data on navigation
  return apiRequest<Integration[]>(`/api/integrations?_t=${Date.now()}`);
}

// Get integrations for a specific workspace (used in builder)
export async function getWorkspaceIntegrations(workspaceId: string): Promise<BuilderIntegration[]> {
  const integrations = await apiRequest<Array<Integration & { metadata: IntegrationMetadata }>>(
    `/api/integrations?workspaceId=${workspaceId}`
  );
  
  // Transform to BuilderIntegration format
  return integrations.map((integration) => ({
    id: integration.id,
    name: integration.name,
    provider: integration.provider,
    icon: integration.icon,
    status: integration.status,
    // Use first available environment status, or fall back to overall status
    environmentStatus: Object.values(integration.environments || {})[0] || integration.status || 'not_configured',
    metadata: integration.metadata || {},
  }));
}

export async function getIntegrationProviders(): Promise<IntegrationProvider[]> {
  return apiRequest<IntegrationProvider[]>('/api/integrations/providers');
}

export async function testIntegration(
  id: string,
  environmentId: string
): Promise<{ success: boolean; message: string }> {
  const result = await apiRequest<{ success: boolean; accountInfo?: unknown; error?: string }>(
    `/api/integrations/${id}/test`,
    {
      method: 'POST',
      body: JSON.stringify({ environmentId }),
    }
  );

  return {
    success: result.success,
    message: result.success
      ? 'Connection test successful'
      : result.error || 'Connection test failed',
  };
}

export async function connectIntegration(
  provider: string,
  environmentId: string
): Promise<{ authUrl?: string; success: boolean }> {
  return apiRequest(`/api/integrations/oauth/${provider}`, {
    method: 'POST',
    body: JSON.stringify({ environmentId }),
  });
}
