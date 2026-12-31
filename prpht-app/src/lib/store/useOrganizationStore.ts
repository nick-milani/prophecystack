import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { Organization } from '@/lib/types/organization';

interface OrganizationState {
  // Current organization context
  currentOrganization: Organization | null;
  organizations: Organization[];
  isLoading: boolean;
  
  // Actions
  setCurrentOrganization: (org: Organization | null) => void;
  setOrganizations: (orgs: Organization[]) => void;
  setLoading: (loading: boolean) => void;
  
  // Helpers
  getCurrentOrgId: () => string | null;
  getCurrentOrgSlug: () => string | null;
}

export const useOrganizationStore = create<OrganizationState>()(
  persist(
    (set, get) => ({
      currentOrganization: null,
      organizations: [],
      isLoading: false,

      setCurrentOrganization: (org) => set({ currentOrganization: org }),
      
      setOrganizations: (orgs) => {
        set({ organizations: orgs });
        // If no current org is set but we have orgs, select the first one
        const current = get().currentOrganization;
        if (!current && orgs.length > 0) {
          set({ currentOrganization: orgs[0] });
        }
      },
      
      setLoading: (loading) => set({ isLoading: loading }),
      
      getCurrentOrgId: () => get().currentOrganization?.id || null,
      getCurrentOrgSlug: () => get().currentOrganization?.slug || null,
    }),
    {
      name: 'prpht-organization-storage',
      partialize: (state) => ({
        currentOrganization: state.currentOrganization,
      }),
    }
  )
);
