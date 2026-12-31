export interface Environment {
  id: string;
  slug: string;
  name: string;
  description?: string;
  workspaceSlug?: string;
  orgSlug?: string;
  sortOrder: number;
  isActive: boolean;
  isProduction?: boolean;
  credentialCount: number;
  deploymentCount: number;
  lastDeployment?: Date;
}

export interface EnvironmentDetail extends Environment {
  workspaceSlug: string;
  orgSlug: string;
  credentials: Record<string, { status: string; lastUpdated?: Date }>;
  recentDeployments: {
    id: string;
    deployedAt: Date;
    version?: string;
    prophecyName?: string;
  }[];
}

// Helper to generate environment URL
// Pattern: https://{org}.prophecystack.ai/{workspace}/{env}
export function getEnvironmentUrl(orgSlug: string, workspaceSlug: string, envSlug: string): string {
  return `${orgSlug}.prophecystack.ai/${workspaceSlug}/${envSlug}`;
}

// Helper to generate full prophecy endpoint URL
export function getProphecyEndpointUrl(orgSlug: string, workspaceSlug: string, envSlug: string, prophecySlug: string): string {
  return `${orgSlug}.prophecystack.ai/${workspaceSlug}/${envSlug}/${prophecySlug}`;
}

export interface CreateEnvironmentRequest {
  name: string;
  description?: string;
  isProduction?: boolean;
}

export interface UpdateEnvironmentRequest {
  name?: string;
  description?: string;
  isProduction?: boolean;
  sortOrder?: number;
}

