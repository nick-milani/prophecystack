'use client';

import { useEffect, useState, useMemo, useCallback } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { useNavigationStore, useAgentStore, useWorkspaceStore } from '@/lib/store';
import { getIntegrations } from '@/lib/api';
import { 
  Integration, 
  EnvironmentStatus,
} from '@/lib/types/integration';

// Integration Card - shows single integration
function IntegrationCard({
  integration,
  onClick,
}: {
  integration: Integration;
  onClick: () => void;
}) {
  const [isHovered, setIsHovered] = useState(false);

  const statusColor = integration.status === 'connected' 
    ? '#00f7a0' 
    : integration.status === 'expired' 
    ? '#ffba0a' 
    : integration.status === 'error' 
    ? '#ff4444' 
    : '#6b6b80';

  return (
    <div
      style={{
        background: 'rgba(10,10,16,0.95)',
        border: `1px solid ${isHovered ? '#00ff41' : 'rgba(255,255,255,0.1)'}`,
        borderRadius: '12px',
        padding: '1.5rem',
        transition: 'all 0.2s ease',
        cursor: 'pointer',
        boxShadow: isHovered ? '0 4px 12px rgba(0,255,65,0.2)' : 'none',
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onClick={onClick}
    >
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1rem' }}>
        <div
          style={{
            width: '48px',
            height: '48px',
            borderRadius: '8px',
            background: integration.status === 'connected' ? 'rgba(0,255,65,0.1)' : 'rgba(255,255,255,0.05)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: '1.5rem',
            flexShrink: 0,
          }}
        >
          {integration.icon}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            <h3 style={{ fontSize: '1.1rem', color: '#f2f2ff', fontWeight: 600, margin: 0 }}>
              {integration.name}
            </h3>
            {integration.status === 'connected' && (
              <span
                style={{
                  width: '8px',
                  height: '8px',
                  borderRadius: '50%',
                  background: '#00f7a0',
                  boxShadow: '0 0 8px rgba(0,247,160,0.5)',
                }}
              />
            )}
          </div>
          {integration.description && (
            <p style={{ fontSize: '0.85rem', color: '#9a9ab5', margin: 0 }}>
              {integration.description}
            </p>
          )}
        </div>
        <div style={{ textAlign: 'right' }}>
          <div
            style={{
              background: integration.status === 'connected' ? 'rgba(0,255,65,0.1)' : 'rgba(255,255,255,0.05)',
              color: statusColor,
              padding: '0.35rem 0.75rem',
              borderRadius: '6px',
              fontSize: '0.8rem',
              fontWeight: 600,
              textTransform: 'capitalize',
            }}
          >
            {integration.status.replace('_', ' ')}
          </div>
        </div>
      </div>

      {/* Environments status row */}
      {Object.keys(integration.environments).length > 0 && (
        <div style={{ marginTop: '1rem', marginLeft: '64px', display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          {Object.entries(integration.environments).map(([env, status]) => {
            const isConnected = status === 'connected';
            const isExpired = status === 'expired';
            const isError = status === 'error';
            const isDeploying = status === 'deploying';
            const badgeColor = isConnected ? '#00f7a0' : isExpired ? '#ffba0a' : isError ? '#ff4444' : isDeploying ? '#00bfff' : '#6b6b80';

            return (
              <span
                key={env}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.25rem 0.6rem',
                  borderRadius: '4px',
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  letterSpacing: '0.02em',
                  border: `1px solid ${isConnected ? 'rgba(0,247,160,0.25)' : isExpired ? 'rgba(255,186,10,0.25)' : isError ? 'rgba(255,68,68,0.25)' : isDeploying ? 'rgba(0,191,255,0.25)' : 'rgba(255,255,255,0.1)'}`,
                  background: isConnected ? 'rgba(0,247,160,0.08)' : isExpired ? 'rgba(255,186,10,0.08)' : isError ? 'rgba(255,68,68,0.08)' : isDeploying ? 'rgba(0,191,255,0.08)' : 'rgba(255,255,255,0.03)',
                  color: badgeColor,
                  textTransform: 'capitalize',
                }}
              >
                {env}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function IntegrationsPage() {
  const router = useRouter();
  const pathname = usePathname();
  const { setCurrentView, setBreadcrumbs } = useNavigationStore();
  const { setMode } = useAgentStore();
  const { currentWorkspace } = useWorkspaceStore();
  const [integrations, setIntegrations] = useState<Integration[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Fetch integrations function
  const fetchIntegrations = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await getIntegrations();
      setIntegrations(data);
    } catch (error) {
      console.error('Failed to load integrations:', error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Fetch on mount and when pathname changes
  useEffect(() => {
    setCurrentView('integrations');
    setBreadcrumbs([{ label: 'Integrations' }]);
    fetchIntegrations();
  }, [setCurrentView, setBreadcrumbs, fetchIntegrations, pathname]);

  // Refetch when window gains focus
  useEffect(() => {
    const handleFocus = () => fetchIntegrations();
    window.addEventListener('focus', handleFocus);
    return () => window.removeEventListener('focus', handleFocus);
  }, [fetchIntegrations]);

  // Refetch when page becomes visible
  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') fetchIntegrations();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [fetchIntegrations]);

  // Filter by workspace
  const filteredIntegrations = useMemo(() => {
    if (!currentWorkspace) return integrations;
    return integrations.filter((int) => int.workspaceSlug === currentWorkspace.slug);
  }, [integrations, currentWorkspace]);

  // Sort: connected first, then alphabetically
  const sortedIntegrations = useMemo(() => {
    return [...filteredIntegrations].sort((a, b) => {
      if (a.status === 'connected' && b.status !== 'connected') return -1;
      if (a.status !== 'connected' && b.status === 'connected') return 1;
      return a.name.localeCompare(b.name);
    });
  }, [filteredIntegrations]);

  const handleAddIntegration = () => {
    setMode('agent');
  };

  const totalIntegrations = sortedIntegrations.length;
  const connectedIntegrations = sortedIntegrations.filter(i => i.status === 'connected').length;

  if (isLoading) {
    return (
      <div style={{ height: 'calc(100vh - 64px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: '#9a9ab5' }}>Loading...</div>
      </div>
    );
  }

  return (
    <div style={{ padding: '2rem', minHeight: '100%', boxSizing: 'border-box' }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem' }}>
        <div>
          <p style={{ fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#9a9ab5', marginBottom: '0.5rem' }}>
            Integrations
          </p>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 600, color: '#f2f2ff', marginTop: '0.25rem' }}>
            Manage your API connections
          </h1>
        </div>
        <button
          onClick={handleAddIntegration}
          style={{
            border: 'none',
            background: '#00ff41',
            color: '#050505',
            fontWeight: 600,
            borderRadius: '12px',
            padding: '0.75rem 1.5rem',
            cursor: 'pointer',
            boxShadow: '0 10px 30px rgba(0,255,65,0.25)',
            transition: 'all 0.2s ease',
            fontSize: '0.9rem',
          }}
          onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(0,255,65,0.9)'}
          onMouseLeave={(e) => e.currentTarget.style.background = '#00ff41'}
        >
          + Add Integration
        </button>
      </div>

      {/* Stats */}
      <div style={{ color: '#6b6b80', fontSize: '0.85rem', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '1rem' }}>
        <span>{connectedIntegrations} integration{connectedIntegrations !== 1 ? 's' : ''} connected</span>
        <span style={{ color: '#3a3a4a' }}>•</span>
        <span>{totalIntegrations} total</span>
      </div>

      {/* Empty State */}
      {sortedIntegrations.length === 0 && (
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px dashed rgba(255,255,255,0.2)',
            borderRadius: '12px',
            padding: '3rem',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '2.5rem', marginBottom: '1rem' }}>🔌</div>
          <h3 style={{ color: '#f2f2ff', marginBottom: '0.5rem' }}>No integrations yet</h3>
          <p style={{ color: '#9a9ab5', marginBottom: '1.5rem', maxWidth: '400px', margin: '0 auto 1.5rem' }}>
            Connect your first service by chatting with the AI assistant. Say something like "Connect my Stripe account"
          </p>
          <button
            onClick={handleAddIntegration}
            style={{
              background: '#00ff41',
              border: 'none',
              color: '#050505',
              padding: '0.75rem 1.5rem',
              borderRadius: '8px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Chat with AI to Connect
          </button>
        </div>
      )}

      {/* Integrations List */}
      {sortedIntegrations.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(380px, 1fr))', gap: '1rem' }}>
          {sortedIntegrations.map((integration) => (
            <IntegrationCard
              key={integration.id}
              integration={integration}
              onClick={() => router.push(`/integrations/${integration.id}`)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
