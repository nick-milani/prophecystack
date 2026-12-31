'use client';

import { useState, useEffect } from 'react';
import { apiRequest } from '@/lib/api/client';
import toast from 'react-hot-toast';

interface UpdateInfo {
  hasUpdates: boolean;
  providerUpdatedAt: string | null;
  accountSnapshotAt: string;
  changes: string[];
}

interface IntegrationUpdateAlertProps {
  integrationId: string;
  onSynced?: () => void;
}

export function IntegrationUpdateAlert({ integrationId, onSynced }: IntegrationUpdateAlertProps) {
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [isSyncing, setIsSyncing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    checkForUpdates();
  }, [integrationId]);

  const checkForUpdates = async () => {
    try {
      setIsLoading(true);
      const data = await apiRequest<UpdateInfo>(`/api/integrations/${integrationId}/updates-available`);
      setUpdateInfo(data);
    } catch (error) {
      console.error('Failed to check for updates:', error);
      // Don't show error toast - this is a background check
    } finally {
      setIsLoading(false);
    }
  };

  const handleSync = async () => {
    setIsSyncing(true);
    try {
      await apiRequest(`/api/integrations/${integrationId}/sync`, {
        method: 'POST',
      });
      toast.success('Integration updated to latest version');
      // Refresh update info
      await checkForUpdates();
      // Notify parent to refresh integration data
      if (onSynced) {
        onSynced();
      }
    } catch (error: any) {
      console.error('Failed to sync integration:', error);
      toast.error(error.message || 'Failed to update integration');
    } finally {
      setIsSyncing(false);
    }
  };

  if (isLoading || !updateInfo?.hasUpdates) {
    return null;
  }

  return (
    <div
      style={{
        background: 'rgba(255, 186, 10, 0.1)',
        border: '1px solid rgba(255, 186, 10, 0.3)',
        borderRadius: '8px',
        padding: '1rem',
        marginBottom: '1.5rem',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '1rem',
      }}
    >
      <div style={{ flex: 1 }}>
        <div
          style={{
            fontWeight: 600,
            color: '#ffba0a',
            marginBottom: '0.25rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          <span>⚡</span>
          <span>Update Available</span>
        </div>
        <div style={{ fontSize: '0.85rem', color: '#9a9ab5' }}>
          {updateInfo.changes.join(', ')} {updateInfo.changes.length === 1 ? 'has' : 'have'} been updated in the latest version.
        </div>
      </div>
      <button
        onClick={handleSync}
        disabled={isSyncing}
        style={{
          padding: '0.5rem 1rem',
          background: isSyncing ? 'rgba(255, 186, 10, 0.5)' : '#ffba0a',
          border: 'none',
          borderRadius: '6px',
          color: '#050505',
          fontWeight: 600,
          cursor: isSyncing ? 'not-allowed' : 'pointer',
          transition: 'all 0.2s ease',
          whiteSpace: 'nowrap',
          opacity: isSyncing ? 0.6 : 1,
        }}
        onMouseEnter={(e) => {
          if (!isSyncing) {
            e.currentTarget.style.background = '#ffc933';
          }
        }}
        onMouseLeave={(e) => {
          if (!isSyncing) {
            e.currentTarget.style.background = '#ffba0a';
          }
        }}
      >
        {isSyncing ? 'Updating...' : 'Update to Latest'}
      </button>
    </div>
  );
}
