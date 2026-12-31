import { 
  Organization, 
  OrganizationWithMembers, 
  CreateOrganizationRequest, 
  UpdateOrganizationRequest 
} from '@/lib/types/organization';
import { apiRequest } from './client';

export async function getOrganizations(): Promise<Organization[]> {
  return apiRequest<Organization[]>('/api/organizations');
}

export async function getOrganization(id: string): Promise<OrganizationWithMembers> {
  return apiRequest<OrganizationWithMembers>(`/api/organizations/${id}`);
}

export async function createOrganization(data: CreateOrganizationRequest): Promise<Organization> {
  return apiRequest<Organization>('/api/organizations', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateOrganization(
  id: string,
  data: UpdateOrganizationRequest
): Promise<Organization> {
  return apiRequest<Organization>(`/api/organizations/${id}`, {
    method: 'PUT',
    body: JSON.stringify(data),
  });
}

export async function deleteOrganization(id: string): Promise<{ success: boolean }> {
  return apiRequest(`/api/organizations/${id}`, {
    method: 'DELETE',
  });
}

// Organization member management
export async function inviteOrgMember(
  orgId: string,
  email: string,
  role: 'admin' | 'member' = 'member'
): Promise<{ success: boolean; message: string }> {
  return apiRequest(`/api/organizations/${orgId}/members`, {
    method: 'POST',
    body: JSON.stringify({ email, role }),
  });
}

export async function updateOrgMemberRole(
  orgId: string,
  userId: string,
  role: 'owner' | 'admin' | 'member'
): Promise<{ success: boolean }> {
  return apiRequest(`/api/organizations/${orgId}/members/${userId}`, {
    method: 'PUT',
    body: JSON.stringify({ role }),
  });
}

export async function removeOrgMember(
  orgId: string,
  userId: string
): Promise<{ success: boolean }> {
  return apiRequest(`/api/organizations/${orgId}/members/${userId}`, {
    method: 'DELETE',
  });
}
