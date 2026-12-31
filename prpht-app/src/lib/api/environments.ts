import { Environment, EnvironmentDetail, CreateEnvironmentRequest, UpdateEnvironmentRequest } from '@/lib/types/environment';
import { apiRequest } from './client';

export async function getEnvironments(): Promise<Environment[]> {
  return apiRequest<Environment[]>('/api/environments');
}

export async function getEnvironment(id: string): Promise<EnvironmentDetail> {
  return apiRequest<EnvironmentDetail>(`/api/environments/${id}`);
}

export async function createEnvironment(data: CreateEnvironmentRequest): Promise<Environment> {
  return apiRequest<Environment>('/api/environments', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateEnvironment(
  id: string,
  data: UpdateEnvironmentRequest
): Promise<Environment> {
  return apiRequest<Environment>(`/api/environments/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteEnvironment(id: string): Promise<{ success: boolean; message: string }> {
  return apiRequest(`/api/environments/${id}`, {
    method: 'DELETE',
  });
}
