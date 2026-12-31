'use client';

import { useEffect, useState } from 'react';
import { Button, Input } from '@/components/atoms';
import { apiRequest } from '@/lib/api/client';
import toast from 'react-hot-toast';

interface ApiKey {
  id: string;
  name: string;
  keyPrefix: string;
  permissions: string[];
  rateLimit: number | null;
  expiresAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  createdByUserId: string | null;
  createdBy?: {
    id: string;
    email: string;
  };
}

interface Workspace {
  id: string;
  name: string;
}

interface ApiKeysManagerProps {
  workspaces: Workspace[];
  initialWorkspaceId?: string;
}

export function ApiKeysManager({ workspaces, initialWorkspaceId }: ApiKeysManagerProps) {
  const [selectedWorkspaceId, setSelectedWorkspaceId] = useState<string>(
    initialWorkspaceId || (workspaces.length > 0 ? workspaces[0].id : '')
  );
  const [apiKeys, setApiKeys] = useState<ApiKey[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newKeyName, setNewKeyName] = useState('');
  const [newKeyPermissions, setNewKeyPermissions] = useState<string[]>(['api:*']);
  const [newKeyExpiresAt, setNewKeyExpiresAt] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);

  const cardStyle = {
    background: 'rgba(31, 41, 55, 0.95)',
    border: '1px solid rgba(0, 255, 65, 0.3)',
    borderRadius: '16px',
    padding: '1.75rem',
    boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
  };

  const sectionTitleStyle = {
    fontSize: '1.25rem',
    fontWeight: 600,
    color: '#00ff41',
    marginBottom: '1.25rem',
  };

  const fetchApiKeys = async () => {
    if (!selectedWorkspaceId) return;
    try {
      setIsLoading(true);
      const data = await apiRequest<ApiKey[]>(`/api/workspace/api-keys?workspaceId=${selectedWorkspaceId}`);
      setApiKeys(data);
    } catch (error) {
      console.error('Failed to fetch API keys:', error);
      toast.error('Failed to load API keys');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (selectedWorkspaceId) {
      fetchApiKeys();
    }
  }, [selectedWorkspaceId]);

  const handleCreateKey = async () => {
    if (!newKeyName.trim()) {
      toast.error('Key name is required');
      return;
    }
    if (!selectedWorkspaceId) {
      toast.error('Please select a workspace');
      return;
    }
    setIsSubmitting(true);
    try {
      const response = await apiRequest<ApiKey & { key: string; message: string }>('/api/workspace/api-keys', {
        method: 'POST',
        body: JSON.stringify({
          workspaceId: selectedWorkspaceId,
          name: newKeyName,
          permissions: newKeyPermissions,
          expiresAt: newKeyExpiresAt || null,
        }),
      });
      
      toast.success('API key created! Save it now - it won\'t be shown again.');
      setNewlyCreatedKey(response.key);
      setNewKeyName('');
      setNewKeyExpiresAt('');
      setShowCreateModal(false);
      fetchApiKeys();
    } catch (error: any) {
      toast.error(error.message || 'Failed to create API key');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteKey = async (keyId: string) => {
    if (!confirm('Are you sure you want to delete this API key? This action cannot be undone.')) {
      return;
    }
    try {
      await apiRequest(`/api/workspace/api-keys/${keyId}`, {
        method: 'DELETE',
      });
      toast.success('API key deleted');
      fetchApiKeys();
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete API key');
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard!');
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return 'Never';
    return new Date(dateStr).toLocaleDateString();
  };

  const permissionLabels: Record<string, string> = {
    'api:*': 'Full API Access',
    'api:read': 'Read Only',
    'api:write': 'Write Access',
    'api:prophecies': 'Prophecy Management',
    'api:integrations': 'Integration Management',
    'api:agent': 'Agent Access',
    'api:runs': 'Run Monitoring',
    'api:bugs': 'Bug Management',
    'trigger:*': 'Trigger All Prophecies',
  };

  const selectedWorkspace = workspaces.find(ws => ws.id === selectedWorkspaceId);

  return (
    <div style={cardStyle}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <h2 style={{ ...sectionTitleStyle, marginBottom: 0 }}>API Keys</h2>
          {workspaces.length > 1 && (
            <select
              value={selectedWorkspaceId}
              onChange={(e) => setSelectedWorkspaceId(e.target.value)}
              style={{
                padding: '0.5rem 0.75rem',
                background: 'rgba(0, 0, 0, 0.3)',
                border: '1px solid rgba(0, 255, 65, 0.3)',
                borderRadius: '8px',
                color: '#f2f2ff',
                fontSize: '0.875rem',
                cursor: 'pointer',
              }}
            >
              {workspaces.map((ws) => (
                <option key={ws.id} value={ws.id}>
                  {ws.name}
                </option>
              ))}
            </select>
          )}
          {workspaces.length === 1 && selectedWorkspace && (
            <span style={{ color: '#9a9ab5', fontSize: '0.875rem' }}>
              ({selectedWorkspace.name})
            </span>
          )}
        </div>
        <Button
          variant="primary"
          onClick={() => setShowCreateModal(true)}
          style={{
            background: 'rgba(0, 255, 65, 0.15)',
            border: '1px solid rgba(0, 255, 65, 0.4)',
            color: '#00ff41',
            padding: '0.6rem 1.25rem',
            fontWeight: 500,
          }}
        >
          + Create API Key
        </Button>
      </div>

      {isLoading ? (
        <p style={{ color: '#9a9ab5' }}>Loading API keys...</p>
      ) : apiKeys.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '2rem', color: '#9a9ab5' }}>
          <p style={{ marginBottom: '1rem' }}>No API keys yet</p>
          <p style={{ fontSize: '0.875rem' }}>Create an API key to use the CLI or integrate with external services</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {apiKeys.map((key) => (
            <div
              key={key.id}
              style={{
                padding: '1rem',
                background: 'rgba(0, 0, 0, 0.3)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '8px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'start', marginBottom: '0.75rem' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem' }}>
                    <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#f2f2ff' }}>{key.name}</h3>
                    <span
                      style={{
                        fontSize: '0.75rem',
                        padding: '0.25rem 0.5rem',
                        background: 'rgba(0, 255, 65, 0.15)',
                        color: '#00ff41',
                        borderRadius: '4px',
                      }}
                    >
                      {key.keyPrefix}
                    </span>
                  </div>
                  <div style={{ fontSize: '0.875rem', color: '#9a9ab5', marginBottom: '0.5rem' }}>
                    <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
                      <span>Created: {formatDate(key.createdAt)}</span>
                      {key.lastUsedAt && <span>Last used: {formatDate(key.lastUsedAt)}</span>}
                      {key.expiresAt && (
                        <span style={new Date(key.expiresAt) < new Date() ? { color: '#ff4444' } : {}}>
                          Expires: {formatDate(key.expiresAt)}
                        </span>
                      )}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                    {key.permissions.map((perm) => (
                      <span
                        key={perm}
                        style={{
                          fontSize: '0.75rem',
                          padding: '0.25rem 0.5rem',
                          background: 'rgba(154, 154, 181, 0.1)',
                          color: '#9a9ab5',
                          borderRadius: '4px',
                        }}
                      >
                        {permissionLabels[perm] || perm}
                      </span>
                    ))}
                  </div>
                </div>
                <Button
                  variant="ghost"
                  onClick={() => handleDeleteKey(key.id)}
                  style={{
                    border: '1px solid rgba(255, 68, 68, 0.3)',
                    color: '#ff4444',
                    padding: '0.5rem 1rem',
                    fontSize: '0.875rem',
                  }}
                >
                  Delete
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create Modal */}
      {showCreateModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
          onClick={() => setShowCreateModal(false)}
        >
          <div
            style={{
              background: '#1f2937',
              border: '1px solid rgba(0, 255, 65, 0.4)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '500px',
              width: '90%',
              maxHeight: '90vh',
              overflow: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#00ff41', marginBottom: '1.5rem' }}>
              Create API Key
            </h3>
            
            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', marginBottom: '0.5rem', color: '#f2f2ff', fontSize: '0.875rem' }}>
                Key Name
              </label>
              <Input
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
                placeholder="e.g., Production CLI Key"
                style={{ width: '100%' }}
              />
            </div>

            <div style={{ marginBottom: '1rem' }}>
              <label style={{ display: 'block', marginBottom: '0.5rem', color: '#f2f2ff', fontSize: '0.875rem' }}>
                Permissions
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {Object.entries(permissionLabels).map(([value, label]) => (
                  <label key={value} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#f2f2ff', fontSize: '0.875rem' }}>
                    <input
                      type="checkbox"
                      checked={newKeyPermissions.includes(value)}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setNewKeyPermissions([...newKeyPermissions, value]);
                        } else {
                          setNewKeyPermissions(newKeyPermissions.filter((p) => p !== value));
                        }
                      }}
                      style={{ accentColor: '#00ff41' }}
                    />
                    {label}
                  </label>
                ))}
              </div>
            </div>

            <div style={{ marginBottom: '1.5rem' }}>
              <label style={{ display: 'block', marginBottom: '0.5rem', color: '#f2f2ff', fontSize: '0.875rem' }}>
                Expiration Date (optional)
              </label>
              <Input
                type="date"
                value={newKeyExpiresAt}
                onChange={(e) => setNewKeyExpiresAt(e.target.value)}
                style={{ width: '100%' }}
              />
            </div>

            <div style={{ display: 'flex', gap: '1rem', justifyContent: 'flex-end' }}>
              <Button
                variant="ghost"
                onClick={() => {
                  setShowCreateModal(false);
                  setNewKeyName('');
                  setNewKeyExpiresAt('');
                }}
                style={{
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#9a9ab5',
                  padding: '0.6rem 1.25rem',
                }}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                onClick={handleCreateKey}
                disabled={isSubmitting || !newKeyName.trim()}
                style={{
                  background: 'rgba(0, 255, 65, 0.15)',
                  border: '1px solid rgba(0, 255, 65, 0.4)',
                  color: '#00ff41',
                  padding: '0.6rem 1.25rem',
                  opacity: isSubmitting || !newKeyName.trim() ? 0.5 : 1,
                }}
              >
                {isSubmitting ? 'Creating...' : 'Create Key'}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Show newly created key */}
      {newlyCreatedKey && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1001,
          }}
          onClick={() => setNewlyCreatedKey(null)}
        >
          <div
            style={{
              background: '#1f2937',
              border: '2px solid #00ff41',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '600px',
              width: '90%',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#00ff41', marginBottom: '1rem' }}>
              ⚠️ Save Your API Key
            </h3>
            <p style={{ color: '#ffba0a', marginBottom: '1.5rem', fontSize: '0.875rem' }}>
              This is the only time you'll see this key. Copy it now and store it securely.
            </p>
            <div
              style={{
                background: 'rgba(0, 0, 0, 0.5)',
                border: '1px solid rgba(0, 255, 65, 0.3)',
                borderRadius: '8px',
                padding: '1rem',
                marginBottom: '1.5rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '1rem',
              }}
            >
              <code
                style={{
                  color: '#00ff41',
                  fontSize: '0.875rem',
                  wordBreak: 'break-all',
                  flex: 1,
                }}
              >
                {newlyCreatedKey}
              </code>
              <Button
                variant="primary"
                onClick={() => copyToClipboard(newlyCreatedKey)}
                style={{
                  background: 'rgba(0, 255, 65, 0.15)',
                  border: '1px solid rgba(0, 255, 65, 0.4)',
                  color: '#00ff41',
                  padding: '0.5rem 1rem',
                  whiteSpace: 'nowrap',
                }}
              >
                Copy
              </Button>
            </div>
            <Button
              variant="primary"
              onClick={() => setNewlyCreatedKey(null)}
              style={{
                width: '100%',
                background: 'rgba(0, 255, 65, 0.15)',
                border: '1px solid rgba(0, 255, 65, 0.4)',
                color: '#00ff41',
                padding: '0.75rem',
              }}
            >
              I've Saved It
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

