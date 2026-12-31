import { ProphecyRun } from '../types/monitoring';
import { apiRequest } from './client';

export async function getProphecyRuns(prophecyId?: string): Promise<ProphecyRun[]> {
  const endpoint = prophecyId
    ? `/api/monitoring/runs?prophecyId=${prophecyId}`
    : '/api/monitoring/runs';
  
  const rawRuns = await apiRequest<any[]>(endpoint);
  
  // Transform API response to match ProphecyRun type
  return rawRuns.map((run) => ({
    id: run.id,
    prophecyId: run.prophecyId || '',
    prophecyName: run.prophecyName,
    environmentId: run.environmentId,
    environmentName: run.environmentName || run.environment || 'Unknown',
    workspaceId: run.workspaceId,
    status: run.status as 'success' | 'failed' | 'running',
    duration: run.duration ? `${(run.duration / 1000).toFixed(2)}s` : '-',
    timestamp: new Date(run.startedAt),
    error: run.errorMessage,
    steps: run.steps?.map((step: any) => ({
      name: step.name,
      status: step.status as 'success' | 'failed' | 'running',
      duration: step.duration ? `${(step.duration / 1000).toFixed(2)}s` : '-',
    })),
  }));
}

export async function getProphecyRun(id: string): Promise<ProphecyRun | null> {
  return apiRequest<ProphecyRun>(`/api/monitoring/runs/${id}`);
}

export async function getMonitoringStats(): Promise<{
  totalRuns: number;
  successRate: number;
  avgDuration: number;
  recentRuns: ProphecyRun[];
}> {
  return apiRequest('/api/monitoring/runs');
}
