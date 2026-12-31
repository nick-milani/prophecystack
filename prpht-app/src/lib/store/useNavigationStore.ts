import { create } from 'zustand';

export interface Breadcrumb {
  label: string;
  href?: string; // Optional - last breadcrumb doesn't need href
}

interface NavigationState {
  currentView: string;
  breadcrumbs: Breadcrumb[];
  
  // Actions
  setCurrentView: (view: string) => void;
  setBreadcrumbs: (breadcrumbs: Breadcrumb[]) => void;
}

export const useNavigationStore = create<NavigationState>((set) => ({
  // Initial state
  currentView: 'dashboard',
  breadcrumbs: [{ label: 'Dashboard' }],
  
  // Actions
  setCurrentView: (view) => set({ currentView: view }),
  
  setBreadcrumbs: (breadcrumbs) => set({ breadcrumbs }),
}));

