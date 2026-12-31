'use client';

import { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useNavigationStore, useAgentStore, useWorkspaceStore } from '@/lib/store';
import { getEnvironments } from '@/lib/api/environments';
import { Environment, getEnvironmentUrl } from '@/lib/types/environment';
import { format } from 'date-fns';
import toast from 'react-hot-toast';

export default function EnvironmentsPage() {
  const router = useRouter();
  const { setCurrentView, setBreadcrumbs } = useNavigationStore();
  const { setMode, addMessage } = useAgentStore();
  const { currentWorkspace } = useWorkspaceStore();
  const [environments, setEnvironments] = useState<Environment[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setCurrentView('environments');
    setBreadcrumbs([{ label: 'Environments' }]);

    getEnvironments()
      .then(setEnvironments)
      .catch((error) => console.error('Failed to load environments:', error))
      .finally(() => setIsLoading(false));
  }, [setCurrentView, setBreadcrumbs]);

  // Filter environments by current workspace
  const filteredEnvironments = useMemo(() => {
    if (!currentWorkspace) return environments;
    return environments.filter((env) => env.workspaceSlug === currentWorkspace.slug);
  }, [environments, currentWorkspace]);

  if (isLoading) {
    return (
      <div
        style={{
          height: 'calc(100vh - 64px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div style={{ color: '#9a9ab5' }}>Loading...</div>
      </div>
    );
  }

  return (
    <div
      style={{
        padding: '2rem',
        minHeight: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <p
            style={{
              fontSize: '0.8rem',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: '#9a9ab5',
              marginBottom: '0.5rem',
            }}
          >
            Environments
          </p>
          <h1
            style={{
              fontSize: '1.8rem',
              fontWeight: 600,
              color: '#f2f2ff',
              marginTop: '0.25rem',
            }}
          >
            Manage deployment environments
          </h1>
        </div>
        <button
          onClick={() => {
            setMode('agent');
            setTimeout(() => {
              addMessage({
                role: 'user',
                content: 'I want to create a new environment',
              });
              setTimeout(() => {
                addMessage({
                  role: 'assistant',
                  content: `Great! I'll help you set up a new environment. Environments let you test prophecies before promoting them to production, with separate credentials for each.\n\nTell me:\n• What should this environment be called? (e.g., "Staging", "EU Production")\n• Is this a production environment? (affects safety prompts)\n• Optional: Add a description for this environment`,
                });
              }, 500);
            }, 300);
          }}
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
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(0,255,65,0.9)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = '#00ff41';
          }}
        >
          + Add Environment
        </button>
      </div>

      {/* Workspace URL info */}
      {currentWorkspace && (
        <div
          style={{
            background: 'rgba(10,10,16,0.6)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '10px',
            padding: '1rem 1.25rem',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div>
            <span style={{ color: '#9a9ab5', fontSize: '0.85rem' }}>Base URL: </span>
            <code style={{ color: '#00ff41', fontFamily: "'JetBrains Mono', monospace", fontSize: '0.9rem' }}>
              https://{currentWorkspace.orgSlug || 'default'}.prophecystack.ai/{currentWorkspace.slug}/{'<env>'}
            </code>
          </div>
          <span style={{ color: '#6b6b80', fontSize: '0.8rem' }}>
            {filteredEnvironments.length} environment{filteredEnvironments.length !== 1 ? 's' : ''}
          </span>
        </div>
      )}

      {/* Environment Cards */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))',
          gap: '1rem',
        }}
      >
        {filteredEnvironments.map((env) => (
          <div
            key={env.id}
            style={{
              background: 'rgba(10,10,16,0.95)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '12px',
              padding: '1.5rem',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = '#00ff41';
              e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,255,65,0.2)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
              e.currentTarget.style.boxShadow = 'none';
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                marginBottom: '1rem',
              }}
            >
              <div>
                <h3
                  style={{
                    fontSize: '1.1rem',
                    fontWeight: 600,
                    color: '#f2f2ff',
                    marginBottom: '0.25rem',
                  }}
                >
                  {env.name}
                </h3>
                {env.description && (
                  <p
                    style={{
                      fontSize: '0.85rem',
                      color: '#9a9ab5',
                    }}
                  >
                    {env.description}
                  </p>
                )}
              </div>
              {env.isProduction && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    padding: '0.25rem 0.6rem',
                    borderRadius: '6px',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    background: 'rgba(255,68,68,0.15)',
                    color: '#ff4444',
                    border: '1px solid rgba(255,68,68,0.3)',
                  }}
                >
                  Production
                </span>
              )}
            </div>

            {env.workspaceSlug ? (
              <div
                style={{
                  marginBottom: '1rem',
                  padding: '0.75rem',
                  background: 'rgba(0,0,0,0.3)',
                  borderRadius: '8px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span
                  style={{
                    fontFamily: "'JetBrains Mono', monospace",
                    fontSize: '0.8rem',
                    color: '#00ff41',
                  }}
                >
                  {getEnvironmentUrl(env.orgSlug || 'default', env.workspaceSlug || '', env.slug)}
                </span>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!env.workspaceSlug || !env.orgSlug) return;
                    const url = `https://${getEnvironmentUrl(env.orgSlug, env.workspaceSlug, env.slug)}`;
                    navigator.clipboard.writeText(url);
                    toast.success('URL copied!');
                  }}
                  style={{
                    padding: '0.25rem 0.5rem',
                    background: 'transparent',
                    border: 'none',
                    color: '#9a9ab5',
                    cursor: 'pointer',
                    fontSize: '0.75rem',
                  }}
                  title="Copy URL"
                >
                  📋
                </button>
              </div>
            ) : null}

            <div
              style={{
                display: 'flex',
                gap: '1.5rem',
                marginBottom: '1rem',
                fontSize: '0.85rem',
                color: '#9a9ab5',
              }}
            >
              <div>
                <span style={{ color: '#9a9ab5' }}>Credentials: </span>
                <span style={{ color: '#f2f2ff', fontWeight: 600 }}>{env.credentialCount}</span>
              </div>
              <div>
                <span style={{ color: '#9a9ab5' }}>Deployments: </span>
                <span style={{ color: '#f2f2ff', fontWeight: 600 }}>{env.deploymentCount}</span>
              </div>
            </div>

            {env.lastDeployment && (
              <div
                style={{
                  fontSize: '0.75rem',
                  color: '#9a9ab5',
                  marginTop: '0.5rem',
                }}
              >
                Last deployment: {format(env.lastDeployment, 'MMM dd, yyyy HH:mm')}
              </div>
            )}

            <div
              style={{
                marginTop: '1rem',
                paddingTop: '1rem',
                borderTop: '1px solid rgba(255,255,255,0.05)',
              }}
            >
              <button
                onClick={() => router.push(`/environments/${env.id}`)}
                style={{
                  width: '100%',
                  padding: '0.5rem 1rem',
                  background: 'transparent',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '8px',
                  color: '#f2f2ff',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = '#00ff41';
                  e.currentTarget.style.color = '#00ff41';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)';
                  e.currentTarget.style.color = '#f2f2ff';
                }}
              >
                Manage Environment
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

