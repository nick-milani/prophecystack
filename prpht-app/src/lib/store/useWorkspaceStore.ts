import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface Workspace {
  id: string;
  name: string;
  slug: string;
  orgSlug?: string;
  orgName?: string;
  role?: string;
}

interface WorkspaceState {
  workspaces: Workspace[];
  currentWorkspace: Workspace | null;
  isLoading: boolean;
  
  setWorkspaces: (workspaces: Workspace[]) => void;
  setCurrentWorkspace: (workspace: Workspace | null) => void;
  switchWorkspace: (slug: string) => void;
  setLoading: (loading: boolean) => void;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      workspaces: [],
      currentWorkspace: null,
      isLoading: true,

      setWorkspaces: (workspaces) => {
        const current = get().currentWorkspace;
        
        // If we have a persisted workspace, verify it still exists in the list
        if (current) {
          const stillExists = workspaces.find((w) => w.id === current.id);
          if (stillExists) {
            // Update with fresh data but keep selection
            set({ workspaces, currentWorkspace: stillExists });
          } else {
            // Persisted workspace no longer accessible, switch to first
            set({ workspaces, currentWorkspace: workspaces[0] || null });
          }
        } else {
          // No persisted workspace, default to first
          set({ workspaces, currentWorkspace: workspaces[0] || null });
        }
      },

      setCurrentWorkspace: (workspace) => {
        set({ currentWorkspace: workspace });
      },

      switchWorkspace: (slug) => {
        const workspace = get().workspaces.find((w) => w.slug === slug);
        if (workspace) {
          set({ currentWorkspace: workspace });
        }
      },

      setLoading: (loading) => {
        set({ isLoading: loading });
      },
    }),
    {
      name: 'prpht-workspace',
      partialize: (state) => ({ 
        currentWorkspace: state.currentWorkspace 
      }),
    }
  )
);
