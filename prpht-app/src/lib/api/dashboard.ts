import { DashboardData } from '../types/dashboard';
import { apiRequest } from './client';

export async function getDashboardData(): Promise<DashboardData> {
  return apiRequest<DashboardData>('/api/dashboard');
}
