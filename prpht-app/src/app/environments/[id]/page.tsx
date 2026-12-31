'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useNavigationStore, useAgentStore } from '@/lib/store';
import { getEnvironment, updateEnvironment, deleteEnvironment } from '@/lib/api/environments';
import { EnvironmentDetail, getEnvironmentUrl } from '@/lib/types/environment';
import { format } from 'date-fns';
import toast from 'react-hot-toast';

// Provider display info
const PROVIDER_INFO: Record<string, { name: string; icon: string; color: string }> = {
  stripe: { name: 'Stripe', icon: '💳', color: '#635bff' },
  notion: { name: 'Notion', icon: '📝', color: '#000000' },
  hubspot: { name: 'HubSpot', icon: '🧡', color: '#ff7a59' },
  slack: { name: 'Slack', icon: '💬', color: '#4a154b' },
  google_sheets: { name: 'Google Sheets', icon: '📊', color: '#34a853' },
  salesforce: { name: 'Salesforce', icon: '☁️', color: '#00a1e0' },
};

export default function EnvironmentDetailPage() {
  const params = useParams();
  const router = useRouter();
  const envId = params.id as string;
  
  const { setCurrentView, setBreadcrumbs } = useNavigationStore();
  const { setMode, addMessage } = useAgentStore();
  
  const [environment, setEnvironment] = useState<EnvironmentDetail | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [urlCopied, setUrlCopied] = useState(false);

  useEffect(() => {
    setCurrentView('environments');
    
    getEnvironment(envId)
      .then((env) => {
        setEnvironment(env);
        setEditName(env.name);
        setEditDescription(env.description || '');
        setBreadcrumbs([
          { label: 'Environments', href: '/environments' },
          { label: env.name },
        ]);
      })
      .catch((error) => {
        console.error('Failed to load environment:', error);
        toast.error('Failed to load environment');
      })
      .finally(() => setIsLoading(false));
  }, [envId, setCurrentView, setBreadcrumbs]);

  const handleSaveField = async (field: 'name' | 'description', value: string) => {
    if (!environment) return;
    
    // Skip if no change
    const currentValue = field === 'name' ? environment.name : (environment.description || '');
    if (value === currentValue) return;
    
    // Validate name
    if (field === 'name' && !value.trim()) {
      setEditName(environment.name);
      toast.error('Name cannot be empty');
      return;
    }
    
    setIsSaving(true);
    
    try {
      const updateData = field === 'name' 
        ? { name: value }
        : { description: value || undefined };
        
      const updated = await updateEnvironment(environment.id, updateData);
      
      setEnvironment({ ...environment, ...updated });
      toast.success('Saved');
      
      // Update breadcrumbs if name changed
      if (field === 'name' && updated.name !== environment.name) {
        setBreadcrumbs([
          { label: 'Environments', href: '/environments' },
          { label: updated.name },
        ]);
        // If slug changed, redirect
        if (updated.id !== environment.id) {
          router.replace(`/environments/${updated.id}`);
        }
      }
    } catch (error: any) {
      // Revert on error
      if (field === 'name') {
        setEditName(environment.name);
      } else {
        setEditDescription(environment.description || '');
      }
      toast.error(error.message || 'Failed to update');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!environment) return;
    
    try {
      await deleteEnvironment(environment.id);
      toast.success('Environment deleted');
      router.push('/environments');
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete');
      setShowDeleteConfirm(false);
    }
  };

  const handleAddCredential = (provider?: string) => {
    setMode('agent');
    setTimeout(() => {
      const message = provider
        ? `I want to add ${PROVIDER_INFO[provider]?.name || provider} credentials for the ${environment?.name} environment`
        : `I want to add credentials to the ${environment?.name} environment`;
      addMessage({ role: 'user', content: message });
    }, 300);
  };

  if (isLoading) {
    return (
      <div style={{ height: 'calc(100vh - 64px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: '#9a9ab5' }}>Loading...</div>
      </div>
    );
  }

  if (!environment) {
    return (
      <div style={{ height: 'calc(100vh - 64px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: '#9a9ab5' }}>Environment not found</div>
      </div>
    );
  }

  const coreEnvs = ['dev', 'test', 'prod'];
  const isCore = coreEnvs.includes(environment.id);

  return (
    <div
      style={{
        padding: '2rem',
        minHeight: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
          <button
            onClick={() => router.push('/environments')}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#9a9ab5',
              cursor: 'pointer',
              fontSize: '1.5rem',
              padding: '0.25rem',
              marginTop: '0.25rem',
            }}
          >
            ←
          </button>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                onBlur={(e) => handleSaveField('name', e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.currentTarget.blur();
                  } else if (e.key === 'Escape') {
                    setEditName(environment.name);
                    e.currentTarget.blur();
                  }
                }}
                style={{
                  fontSize: '1.8rem',
                  fontWeight: 600,
                  color: '#f2f2ff',
                  background: 'transparent',
                  border: 'none',
                  borderBottom: '2px solid transparent',
                  padding: '0 0 0.25rem 0',
                  margin: 0,
                  outline: 'none',
                  transition: 'border-color 0.2s ease',
                  width: 'auto',
                  minWidth: '200px',
                }}
                onFocus={(e) => {
                  e.currentTarget.style.borderBottomColor = 'rgba(0,255,65,0.5)';
                }}
                onMouseEnter={(e) => {
                  if (document.activeElement !== e.currentTarget) {
                    e.currentTarget.style.borderBottomColor = 'rgba(255,255,255,0.2)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (document.activeElement !== e.currentTarget) {
                    e.currentTarget.style.borderBottomColor = 'transparent';
                  }
                }}
              />
              {environment.isProduction && (
                <span
                  style={{
                    padding: '0.25rem 0.6rem',
                    borderRadius: '6px',
                    fontSize: '0.7rem',
                    fontWeight: 600,
                    background: 'rgba(255,68,68,0.15)',
                    color: '#ff4444',
                    border: '1px solid rgba(255,68,68,0.3)',
                    textTransform: 'uppercase',
                    flexShrink: 0,
                  }}
                >
                  Production
                </span>
              )}
              {isSaving && (
                <span style={{ color: '#9a9ab5', fontSize: '0.8rem' }}>Saving...</span>
              )}
            </div>
            <input
              type="text"
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              onBlur={(e) => handleSaveField('description', e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.currentTarget.blur();
                } else if (e.key === 'Escape') {
                  setEditDescription(environment.description || '');
                  e.currentTarget.blur();
                }
              }}
              placeholder="Add a description..."
              style={{
                color: '#9a9ab5',
                fontSize: '0.95rem',
                background: 'transparent',
                border: 'none',
                borderBottom: '1px solid transparent',
                padding: '0.25rem 0',
                margin: 0,
                outline: 'none',
                width: '100%',
                maxWidth: '500px',
                transition: 'border-color 0.2s ease',
              }}
              onFocus={(e) => {
                e.currentTarget.style.borderBottomColor = 'rgba(0,255,65,0.5)';
                e.currentTarget.style.color = '#f2f2ff';
              }}
              onMouseEnter={(e) => {
                if (document.activeElement !== e.currentTarget) {
                  e.currentTarget.style.borderBottomColor = 'rgba(255,255,255,0.15)';
                }
              }}
              onMouseLeave={(e) => {
                if (document.activeElement !== e.currentTarget) {
                  e.currentTarget.style.borderBottomColor = 'transparent';
                }
              }}
            />
          </div>
        </div>
        
        {!isCore && (
          <button
            onClick={() => setShowDeleteConfirm(true)}
            style={{
              padding: '0.6rem 1rem',
              background: 'transparent',
              border: '1px solid rgba(255,68,68,0.3)',
              borderRadius: '8px',
              color: '#ff4444',
              fontSize: '0.85rem',
              cursor: 'pointer',
            }}
          >
            Delete
          </button>
        )}
      </div>

      {/* Environment URL */}
      <div
        style={{
          background: 'rgba(10,10,16,0.95)',
          border: '1px solid rgba(0,255,65,0.2)',
          borderRadius: '12px',
          padding: '1.25rem',
          marginBottom: '2rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ color: '#9a9ab5', fontSize: '0.8rem', marginBottom: '0.5rem' }}>
              Environment URL
            </div>
            <div
              style={{
                color: '#00ff41',
                fontSize: '1rem',
                fontFamily: "'JetBrains Mono', monospace",
                fontWeight: 500,
              }}
            >
              https://{getEnvironmentUrl(environment.orgSlug || 'default', environment.workspaceSlug, environment.slug)}/
              <span style={{ color: '#9a9ab5' }}>{'{prophecy-slug}'}</span>
            </div>
            <div style={{ color: '#6b6b80', fontSize: '0.75rem', marginTop: '0.5rem' }}>
              Trigger prophecies at this base URL. Example: <code style={{ color: '#9a9ab5' }}>https://{getEnvironmentUrl(environment.orgSlug || 'default', environment.workspaceSlug, environment.slug)}/my-prophecy</code>
            </div>
          </div>
          <button
            onClick={() => {
              const url = `https://${getEnvironmentUrl(environment.orgSlug || 'default', environment.workspaceSlug, environment.slug)}`;
              navigator.clipboard.writeText(url);
              setUrlCopied(true);
              toast.success('URL copied!');
              setTimeout(() => setUrlCopied(false), 2000);
            }}
            style={{
              padding: '0.6rem 1rem',
              background: urlCopied ? 'rgba(0,247,160,0.15)' : 'transparent',
              border: urlCopied ? '1px solid rgba(0,247,160,0.4)' : '1px solid rgba(0,255,65,0.4)',
              borderRadius: '8px',
              color: urlCopied ? '#00f7a0' : '#00ff41',
              fontSize: '0.85rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              transition: 'all 0.2s ease',
            }}
          >
            {urlCopied ? '✓ Copied' : '📋 Copy URL'}
          </button>
        </div>
      </div>

      {/* Stats Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '1rem', marginBottom: '2rem' }}>
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            padding: '1.25rem',
          }}
        >
          <div style={{ color: '#9a9ab5', fontSize: '0.8rem', marginBottom: '0.5rem' }}>Credentials</div>
          <div style={{ color: '#f2f2ff', fontSize: '1.5rem', fontWeight: 600 }}>{environment.credentialCount}</div>
        </div>
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            padding: '1.25rem',
          }}
        >
          <div style={{ color: '#9a9ab5', fontSize: '0.8rem', marginBottom: '0.5rem' }}>Deployments</div>
          <div style={{ color: '#f2f2ff', fontSize: '1.5rem', fontWeight: 600 }}>{environment.deploymentCount}</div>
        </div>
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            padding: '1.25rem',
          }}
        >
          <div style={{ color: '#9a9ab5', fontSize: '0.8rem', marginBottom: '0.5rem' }}>Last Deployment</div>
          <div style={{ color: '#f2f2ff', fontSize: '0.95rem', fontWeight: 500 }}>
            {environment.lastDeployment ? format(new Date(environment.lastDeployment), 'MMM dd, HH:mm') : 'Never'}
          </div>
        </div>
      </div>

      {/* Two Column Layout */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
        {/* Credentials Section */}
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
            <h2 style={{ color: '#f2f2ff', fontSize: '1.1rem', fontWeight: 600, margin: 0 }}>
              Credentials
            </h2>
            <button
              onClick={() => handleAddCredential()}
              style={{
                padding: '0.4rem 0.75rem',
                background: 'transparent',
                border: '1px solid rgba(0,255,65,0.5)',
                borderRadius: '6px',
                color: '#00ff41',
                fontSize: '0.8rem',
                cursor: 'pointer',
              }}
            >
              + Add
            </button>
          </div>

          {Object.keys(environment.credentials).length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {Object.entries(environment.credentials).map(([provider, cred]) => {
                const info = PROVIDER_INFO[provider] || { name: provider, icon: '🔗', color: '#9a9ab5' };
                const statusColor = cred.status === 'active' ? '#00f7a0' : cred.status === 'expired' ? '#ff4444' : '#9a9ab5';
                
                return (
                  <div
                    key={provider}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.75rem',
                      background: 'rgba(0,0,0,0.2)',
                      borderRadius: '8px',
                      border: '1px solid rgba(255,255,255,0.05)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                      <span style={{ fontSize: '1.25rem' }}>{info.icon}</span>
                      <div>
                        <div style={{ color: '#f2f2ff', fontSize: '0.9rem', fontWeight: 500 }}>{info.name}</div>
                        {cred.lastUpdated && (
                          <div style={{ color: '#9a9ab5', fontSize: '0.75rem' }}>
                            Updated {format(new Date(cred.lastUpdated), 'MMM dd')}
                          </div>
                        )}
                      </div>
                    </div>
                    <span
                      style={{
                        padding: '0.2rem 0.5rem',
                        borderRadius: '4px',
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        background: `${statusColor}20`,
                        color: statusColor,
                        textTransform: 'uppercase',
                      }}
                    >
                      {cred.status}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <div style={{ color: '#9a9ab5', fontSize: '0.9rem', textAlign: 'center', padding: '2rem' }}>
              No credentials configured for this environment.
              <br />
              <button
                onClick={() => handleAddCredential()}
                style={{
                  marginTop: '1rem',
                  padding: '0.5rem 1rem',
                  background: '#00ff41',
                  border: 'none',
                  borderRadius: '8px',
                  color: '#050505',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Add Credentials
              </button>
            </div>
          )}
        </div>

        {/* Recent Deployments Section */}
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            padding: '1.5rem',
          }}
        >
          <h2 style={{ color: '#f2f2ff', fontSize: '1.1rem', fontWeight: 600, margin: '0 0 1rem 0' }}>
            Recent Deployments
          </h2>

          {environment.recentDeployments.length > 0 ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {environment.recentDeployments.map((deployment) => (
                <div
                  key={deployment.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '0.75rem',
                    background: 'rgba(0,0,0,0.2)',
                    borderRadius: '8px',
                    border: '1px solid rgba(255,255,255,0.05)',
                  }}
                >
                  <div>
                    <div style={{ color: '#f2f2ff', fontSize: '0.9rem', fontWeight: 500 }}>
                      {deployment.prophecyName || 'Unknown Prophecy'}
                    </div>
                    <div style={{ color: '#9a9ab5', fontSize: '0.75rem' }}>
                      v{deployment.version || '?'}
                    </div>
                  </div>
                  <div style={{ color: '#9a9ab5', fontSize: '0.8rem' }}>
                    {format(new Date(deployment.deployedAt), 'MMM dd, HH:mm')}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ color: '#9a9ab5', fontSize: '0.9rem', textAlign: 'center', padding: '2rem' }}>
              No deployments to this environment yet.
            </div>
          )}
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
          onClick={() => setShowDeleteConfirm(false)}
        >
          <div
            style={{
              background: '#0a0a10',
              border: '1px solid rgba(255,68,68,0.3)',
              borderRadius: '12px',
              padding: '2rem',
              maxWidth: '400px',
              width: '90%',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ color: '#f2f2ff', margin: '0 0 1rem 0' }}>Delete Environment?</h3>
            <p style={{ color: '#9a9ab5', margin: '0 0 1.5rem 0', fontSize: '0.9rem' }}>
              Are you sure you want to delete <strong style={{ color: '#f2f2ff' }}>{environment.name}</strong>?
              This will remove all credentials and cannot be undone.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                style={{
                  padding: '0.6rem 1rem',
                  background: 'transparent',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '8px',
                  color: '#f2f2ff',
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleDelete}
                style={{
                  padding: '0.6rem 1rem',
                  background: '#ff4444',
                  border: 'none',
                  borderRadius: '8px',
                  color: '#fff',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
