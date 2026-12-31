export interface Organization {
  id: string;
  name: string;
  slug: string;
  billingEmail?: string;
  billingPlan?: 'free' | 'pro' | 'enterprise';
  ssoEnabled: boolean;
  ssoProvider?: 'okta' | 'azure_ad' | 'google' | 'onelogin';
  verifiedDomains: string[];
  isActive: boolean;
  createdAt: Date;
}

export interface OrgMembership {
  id: string;
  organizationId: string;
  userId: string;
  role: 'owner' | 'admin' | 'member';
  createdAt: Date;
}

export interface OrganizationWithMembers extends Organization {
  memberships: (OrgMembership & {
    user: {
      id: string;
      email: string;
    };
  })[];
  workspaceCount: number;
}

export interface CreateOrganizationRequest {
  name: string;
  slug?: string; // Auto-generated from name if not provided
  billingEmail?: string;
}

export interface UpdateOrganizationRequest {
  name?: string;
  billingEmail?: string;
  billingPlan?: 'free' | 'pro' | 'enterprise';
}

// SSO Configuration (enterprise feature)
export interface SSOConfig {
  provider: 'okta' | 'azure_ad' | 'google' | 'onelogin';
  entityId: string;
  ssoUrl: string;
  certificate: string;
  defaultRole?: 'admin' | 'member';
}
