import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface Alert {
  id: string;
  type: 'failure' | 'warning' | 'info';
  title: string;
  message: string;
  prophecyId?: string;
  prophecyName?: string;
  runId?: string;
  timestamp: Date;
  acknowledged: boolean;
  resolvedAt?: Date;
}

interface AlertState {
  alerts: Alert[];
  lastChecked: Date | null;
  unacknowledgedCount: number;
  
  // Actions
  setAlerts: (alerts: Alert[]) => void;
  mergeAlerts: (newAlerts: Omit<Alert, 'acknowledged'>[]) => void; // Preserves acknowledged state
  addAlert: (alert: Omit<Alert, 'id' | 'timestamp' | 'acknowledged'>) => void;
  acknowledgeAlert: (alertId: string) => void;
  acknowledgeAll: () => void;
  resolveAlert: (alertId: string) => void;
  clearResolved: () => void;
  setLastChecked: (date: Date) => void;
}

export const useAlertStore = create<AlertState>()(
  persist(
    (set, get) => ({
      alerts: [],
      lastChecked: null,
      unacknowledgedCount: 0,

      setAlerts: (alerts) => set({
        alerts,
        unacknowledgedCount: alerts.filter(a => !a.acknowledged && !a.resolvedAt).length,
      }),

      // Merge new alerts with existing ones, preserving acknowledged/resolved state
      mergeAlerts: (newAlerts) => set((state) => {
        const existingMap = new Map(state.alerts.map(a => [a.id, a]));
        const mergedAlerts = newAlerts.map(newAlert => {
          const existing = existingMap.get(newAlert.id);
          return {
            ...newAlert,
            acknowledged: existing?.acknowledged ?? false,
            resolvedAt: existing?.resolvedAt,
          };
        });
        return {
          alerts: mergedAlerts,
          unacknowledgedCount: mergedAlerts.filter(a => !a.acknowledged && !a.resolvedAt).length,
        };
      }),

      addAlert: (alert) => set((state) => {
        const newAlert: Alert = {
          ...alert,
          id: `alert-${Date.now()}-${Math.random()}`,
          timestamp: new Date(),
          acknowledged: false,
        };
        const alerts = [newAlert, ...state.alerts].slice(0, 100); // Keep last 100 alerts
        return {
          alerts,
          unacknowledgedCount: alerts.filter(a => !a.acknowledged && !a.resolvedAt).length,
        };
      }),

      acknowledgeAlert: (alertId) => set((state) => {
        const alerts = state.alerts.map(a => 
          a.id === alertId ? { ...a, acknowledged: true } : a
        );
        return {
          alerts,
          unacknowledgedCount: alerts.filter(a => !a.acknowledged && !a.resolvedAt).length,
        };
      }),

      acknowledgeAll: () => set((state) => ({
        alerts: state.alerts.map(a => ({ ...a, acknowledged: true })),
        unacknowledgedCount: 0,
      })),

      resolveAlert: (alertId) => set((state) => {
        const alerts = state.alerts.map(a => 
          a.id === alertId ? { ...a, resolvedAt: new Date() } : a
        );
        return {
          alerts,
          unacknowledgedCount: alerts.filter(a => !a.acknowledged && !a.resolvedAt).length,
        };
      }),

      clearResolved: () => set((state) => ({
        alerts: state.alerts.filter(a => !a.resolvedAt),
      })),

      setLastChecked: (date) => set({ lastChecked: date }),
    }),
    {
      name: 'alert-storage',
      partialize: (state) => ({
        alerts: state.alerts.slice(0, 20), // Only persist last 20 alerts
        lastChecked: state.lastChecked,
      }),
      merge: (persistedState: any, currentState: AlertState) => {
        if (persistedState?.alerts) {
          persistedState.alerts = persistedState.alerts.map((a: any) => ({
            ...a,
            timestamp: a.timestamp instanceof Date ? a.timestamp : new Date(a.timestamp),
            resolvedAt: a.resolvedAt ? new Date(a.resolvedAt) : undefined,
          }));
          // Recalculate unacknowledgedCount after rehydration
          persistedState.unacknowledgedCount = persistedState.alerts.filter(
            (a: Alert) => !a.acknowledged && !a.resolvedAt
          ).length;
        }
        return { ...currentState, ...persistedState };
      },
    }
  )
);
