'use client';

import { useState, useEffect, useCallback, useImperativeHandle, forwardRef } from 'react';
import { Button, Modal, Badge } from '@/components/atoms';

interface Environment {
  id: string;
  name: string;
  slug: string;
  isProduction: boolean;
}

interface VariableEntry {
  key: string;
  value: string;
  isSecret: boolean;
  isNew?: boolean;
}

interface EnvironmentVariablesPanelProps {
  workspaceId?: string;
  onChangesChange?: (hasChanges: boolean) => void;
  hideSaveButtons?: boolean;
}

export interface EnvironmentVariablesPanelRef {
  save: () => Promise<void>;
  discard: () => void;
}

interface VariableCardProps {
  entry: VariableEntry;
  onUpdate: (field: 'key' | 'value', value: string) => void;
  onDelete: () => void;
  onCopyTo: (targetEnvId: string) => void;
  otherEnvironments: Environment[];
}

const VariableCard: React.FC<VariableCardProps> = ({ entry, onUpdate, onDelete, onCopyTo, otherEnvironments }) => {
  const [isHovered, setIsHovered] = useState(false);
  const [showCopyMenu, setShowCopyMenu] = useState(false);

  return (
    <div
      style={{
        padding: '1.25rem',
        background: 'rgba(10,10,16,0.95)',
        borderRadius: '10px',
        border: `1px solid ${isHovered ? 'rgba(0,255,65,0.3)' : 'rgba(255,255,255,0.1)'}`,
        transition: 'all 0.2s ease',
        position: 'relative',
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        setShowCopyMenu(false);
      }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.75rem' }}>
            <code
              style={{
                fontSize: '0.9rem',
                fontFamily: 'monospace',
                color: '#00ff41',
                fontWeight: 600,
              }}
            >
              {entry.key}
            </code>
            {entry.isSecret && (
              <span
                style={{
                  padding: '0.15rem 0.4rem',
                  borderRadius: '4px',
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  background: 'rgba(255,186,10,0.2)',
                  color: '#ffba0a',
                  border: '1px solid rgba(255,186,10,0.3)',
                }}
              >
                Secret
              </span>
            )}
            {entry.isNew && (
              <span
                style={{
                  padding: '0.15rem 0.4rem',
                  borderRadius: '4px',
                  fontSize: '0.7rem',
                  fontWeight: 600,
                  background: 'rgba(0,191,255,0.2)',
                  color: '#00bfff',
                  border: '1px solid rgba(0,191,255,0.3)',
                }}
              >
                New
              </span>
            )}
          </div>
          <input
            type={entry.isSecret ? 'password' : 'text'}
            value={entry.value}
            onChange={(e) => onUpdate('value', e.target.value)}
            placeholder={entry.isSecret ? 'Enter new value to update' : 'Enter value'}
            style={{
              width: '100%',
              padding: '0.65rem 0.85rem',
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '8px',
              color: '#f2f2ff',
              fontFamily: 'monospace',
              fontSize: '0.85rem',
              outline: 'none',
              boxSizing: 'border-box',
            }}
          />
        </div>
        
        {/* Copy to environment button */}
        {otherEnvironments.length > 0 && !entry.isSecret && (
          <div style={{ position: 'relative' }}>
            <button
              onClick={() => setShowCopyMenu(!showCopyMenu)}
              title="Copy to another environment"
              style={{
                padding: '0.6rem',
                background: 'transparent',
                border: 'none',
                color: '#6b6b80',
                cursor: 'pointer',
                borderRadius: '6px',
                flexShrink: 0,
                transition: 'all 0.2s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.color = '#00bfff';
                e.currentTarget.style.background = 'rgba(0,191,255,0.1)';
              }}
              onMouseLeave={(e) => {
                if (!showCopyMenu) {
                  e.currentTarget.style.color = '#6b6b80';
                  e.currentTarget.style.background = 'transparent';
                }
              }}
            >
              <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
              </svg>
            </button>
            
            {/* Copy dropdown menu */}
            {showCopyMenu && (
              <div
                style={{
                  position: 'absolute',
                  top: '100%',
                  right: 0,
                  marginTop: '0.25rem',
                  background: 'rgba(10,10,16,0.98)',
                  border: '1px solid rgba(0,191,255,0.3)',
                  borderRadius: '8px',
                  padding: '0.5rem',
                  zIndex: 10,
                  minWidth: '150px',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                }}
              >
                <div style={{ fontSize: '0.7rem', color: '#9a9ab5', padding: '0.25rem 0.5rem', marginBottom: '0.25rem' }}>
                  Copy to:
                </div>
                {otherEnvironments.map((env) => (
                  <button
                    key={env.id}
                    onClick={() => {
                      onCopyTo(env.id);
                      setShowCopyMenu(false);
                    }}
                    style={{
                      display: 'block',
                      width: '100%',
                      padding: '0.5rem 0.75rem',
                      background: 'transparent',
                      border: 'none',
                      borderRadius: '4px',
                      color: '#f2f2ff',
                      fontSize: '0.85rem',
                      textAlign: 'left',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(0,191,255,0.15)';
                      e.currentTarget.style.color = '#00bfff';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                      e.currentTarget.style.color = '#f2f2ff';
                    }}
                  >
                    {env.name}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        
        <button
          onClick={onDelete}
          title="Delete variable"
          style={{
            padding: '0.6rem',
            background: 'transparent',
            border: 'none',
            color: '#6b6b80',
            cursor: 'pointer',
            borderRadius: '6px',
            flexShrink: 0,
            transition: 'all 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = '#ff4444';
            e.currentTarget.style.background = 'rgba(255,68,68,0.1)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = '#6b6b80';
            e.currentTarget.style.background = 'transparent';
          }}
        >
          <svg width="18" height="18" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
          </svg>
        </button>
      </div>
    </div>
  );
};

export const EnvironmentVariablesPanel = forwardRef<EnvironmentVariablesPanelRef, EnvironmentVariablesPanelProps>(
  ({ workspaceId, onChangesChange, hideSaveButtons = false }, ref) => {
    const [environments, setEnvironments] = useState<Environment[]>([]);
    const [selectedEnvId, setSelectedEnvId] = useState<string | null>(null);
    const [variables, setVariables] = useState<Record<string, string>>({});
    const [secrets, setSecrets] = useState<Record<string, { exists: boolean; masked: string }>>({});
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [editingEntries, setEditingEntries] = useState<VariableEntry[]>([]);
    const [hasChanges, setHasChanges] = useState(false);
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [newEntry, setNewEntry] = useState<VariableEntry>({ key: '', value: '', isSecret: false });

    // Fetch environments (filtered by workspace if provided)
  useEffect(() => {
    const fetchEnvironments = async () => {
      try {
        const url = workspaceId 
          ? `/api/environments?workspaceId=${workspaceId}`
          : '/api/environments';
        const response = await fetch(url, {
          credentials: 'include',
        });
        if (response.ok) {
          const data = await response.json();
          setEnvironments(data);
          if (data.length > 0 && !selectedEnvId) {
            setSelectedEnvId(data[0].id);
          }
        }
      } catch (err) {
        console.error('Failed to fetch environments:', err);
      }
    };
    fetchEnvironments();
  }, [workspaceId]);

  // Fetch variables for selected environment
  const fetchVariables = useCallback(async () => {
    if (!selectedEnvId) return;

    setIsLoading(true);
    setError(null);

    try {
      const response = await fetch(`/api/environments/${selectedEnvId}/variables`, {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Failed to fetch variables');
      }

      const data = await response.json();
      setVariables(data.variables || {});
      setSecrets(data.secrets || {});

      // Convert to editable entries
      const entries: VariableEntry[] = [
        ...Object.entries(data.variables || {}).map(([key, value]) => ({
          key,
          value: value as string,
          isSecret: false,
        })),
        ...Object.keys(data.secrets || {}).map((key) => ({
          key,
          value: '••••••••',
          isSecret: true,
        })),
      ];
      setEditingEntries(entries);
      setHasChanges(false);
      onChangesChange?.(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load variables');
    } finally {
      setIsLoading(false);
    }
  }, [selectedEnvId, onChangesChange]);

  useEffect(() => {
    fetchVariables();
  }, [fetchVariables]);

  const handleAddEntry = () => {
    if (!newEntry.key.trim()) return;

    // Validate key format (alphanumeric + underscore, must start with letter)
    const keyRegex = /^[A-Z][A-Z0-9_]*$/;
    if (!keyRegex.test(newEntry.key.toUpperCase())) {
      setError('Variable names must start with a letter and contain only letters, numbers, and underscores');
      return;
    }

    // Check for duplicate
    if (editingEntries.some((e) => e.key.toUpperCase() === newEntry.key.toUpperCase())) {
      setError('A variable with this name already exists');
      return;
    }

    setEditingEntries((prev) => [
      ...prev,
      { ...newEntry, key: newEntry.key.toUpperCase(), isNew: true },
    ]);
    setNewEntry({ key: '', value: '', isSecret: false });
    setIsAddModalOpen(false);
    setHasChanges(true);
    onChangesChange?.(true);
    setError(null);
  };

  const handleUpdateEntry = (index: number, field: 'key' | 'value', value: string) => {
    setEditingEntries((prev) => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: field === 'key' ? value.toUpperCase() : value };
      return updated;
    });
    setHasChanges(true);
    onChangesChange?.(true);
  };

  const handleDeleteEntry = (index: number) => {
    setEditingEntries((prev) => prev.filter((_, i) => i !== index));
    setHasChanges(true);
    onChangesChange?.(true);
  };

  const handleSave = async () => {
    if (!selectedEnvId) return;

    setIsSaving(true);
    setError(null);

    try {
      // Separate variables and secrets
      const newVariables: Record<string, string> = {};
      const newSecrets: Record<string, string> = {};

      editingEntries.forEach((entry) => {
        if (entry.isSecret) {
          // Only update secret if value was changed (not masked)
          if (entry.value !== '••••••••') {
            newSecrets[entry.key] = entry.value;
          }
        } else {
          newVariables[entry.key] = entry.value;
        }
      });

      // Find deleted keys
      const currentVarKeys = Object.keys(variables);
      const currentSecretKeys = Object.keys(secrets);
      const newVarKeys = editingEntries.filter((e) => !e.isSecret).map((e) => e.key);
      const newSecretKeys = editingEntries.filter((e) => e.isSecret).map((e) => e.key);

      const deletedVarKeys = currentVarKeys.filter((k) => !newVarKeys.includes(k));
      const deletedSecretKeys = currentSecretKeys.filter((k) => !newSecretKeys.includes(k));

      // Delete removed entries first
      if (deletedVarKeys.length > 0 || deletedSecretKeys.length > 0) {
        await fetch(`/api/environments/${selectedEnvId}/variables`, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            variableKeys: deletedVarKeys,
            secretKeys: deletedSecretKeys,
          }),
        });
      }

      // Update/add entries
      const response = await fetch(`/api/environments/${selectedEnvId}/variables`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          variables: newVariables,
          secrets: newSecrets,
        }),
      });

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to save variables');
      }

      await fetchVariables();
      setHasChanges(false);
      onChangesChange?.(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save variables');
      throw err; // Re-throw so parent can handle error
    } finally {
      setIsSaving(false);
    }
  };

  const handleCopyToEnv = async (targetEnvId: string) => {
    if (!selectedEnvId || targetEnvId === selectedEnvId) return;

    try {
      // Get current variables (not secrets - those need to be set manually)
      const varsToClone = editingEntries
        .filter((e) => !e.isSecret)
        .reduce((acc, e) => {
          acc[e.key] = e.value;
          return acc;
        }, {} as Record<string, string>);

      const response = await fetch(`/api/environments/${targetEnvId}/variables`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ variables: varsToClone }),
      });

      if (!response.ok) {
        throw new Error('Failed to copy variables');
      }

      // Show success (you could use toast here)
      alert(`✅ All variables copied to ${environments.find((e) => e.id === targetEnvId)?.name || 'target environment'}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to copy variables');
    }
  };

  // Copy a single variable to another environment
  const handleCopySingleToEnv = async (entry: VariableEntry, targetEnvId: string) => {
    if (!selectedEnvId || targetEnvId === selectedEnvId || entry.isSecret) return;

    try {
      const response = await fetch(`/api/environments/${targetEnvId}/variables`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ variables: { [entry.key]: entry.value } }),
      });

      if (!response.ok) {
        throw new Error('Failed to copy variable');
      }

      const targetEnv = environments.find((e) => e.id === targetEnvId);
      alert(`✅ ${entry.key} copied to ${targetEnv?.name || 'target environment'}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to copy variable');
    }
  };

  // Get environments other than the selected one
  const otherEnvironments = environments.filter((e) => e.id !== selectedEnvId);

  const selectedEnv = environments.find((e) => e.id === selectedEnvId);

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Toolbar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '1rem',
          padding: '1rem 1.5rem',
          borderBottom: '1px solid rgba(255,255,255,0.1)',
          background: 'rgba(10,10,16,0.5)',
        }}
      >
        {/* Environment Selector */}
        <div style={{ flex: 1 }}>
          <select
            value={selectedEnvId || ''}
            onChange={(e) => setSelectedEnvId(e.target.value || null)}
            style={{
              width: '100%',
              padding: '0.6rem 1rem',
              background: 'rgba(10,10,16,0.95)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '8px',
              color: '#f2f2ff',
              fontSize: '0.9rem',
              cursor: 'pointer',
              outline: 'none',
            }}
          >
            {environments.map((env) => (
              <option key={env.id} value={env.id}>
                {env.name} {env.isProduction ? '(Production)' : ''}
              </option>
            ))}
          </select>
        </div>
        
        {/* Add Variable Button */}
        <button
          onClick={() => setIsAddModalOpen(true)}
          style={{
            background: '#00ff41',
            color: '#050505',
            padding: '0.6rem 1.25rem',
            borderRadius: '8px',
            border: 'none',
            fontSize: '0.9rem',
            fontWeight: 600,
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            whiteSpace: 'nowrap',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = '#39ff14';
            e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,255,65,0.3)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = '#00ff41';
            e.currentTarget.style.boxShadow = 'none';
          }}
        >
          + Add Variable
        </button>
      </div>

      {/* Content */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '1.5rem',
        }}
      >
        {error && (
          <div
            style={{
              marginBottom: '1rem',
              padding: '0.75rem 1rem',
              background: 'rgba(255,68,68,0.1)',
              border: '1px solid rgba(255,68,68,0.3)',
              borderRadius: '8px',
              color: '#ff4444',
              fontSize: '0.9rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
            }}
          >
            <span>{error}</span>
            <button
              onClick={() => setError(null)}
              style={{
                background: 'none',
                border: 'none',
                color: '#ff6666',
                cursor: 'pointer',
                padding: '0.25rem',
              }}
            >
              ✕
            </button>
          </div>
        )}

        {isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <div style={{ height: '80px', background: 'rgba(10,10,16,0.95)', borderRadius: '10px' }} />
            <div style={{ height: '80px', background: 'rgba(10,10,16,0.95)', borderRadius: '10px' }} />
            <div style={{ height: '80px', background: 'rgba(10,10,16,0.95)', borderRadius: '10px' }} />
          </div>
        ) : editingEntries.length === 0 ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '4rem 2rem',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                width: '64px',
                height: '64px',
                borderRadius: '16px',
                background: 'rgba(10,10,16,0.95)',
                border: '1px solid rgba(255,255,255,0.1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '1.5rem',
              }}
            >
              <span style={{ fontSize: '2rem' }}>⚙️</span>
            </div>
            <h4 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#f2f2ff', marginBottom: '0.5rem' }}>
              No variables configured
            </h4>
            <p style={{ color: '#9a9ab5', fontSize: '0.9rem', marginBottom: '2rem', maxWidth: '320px' }}>
              Add environment variables and secrets to use in your prophecies
            </p>
            <button
              onClick={() => setIsAddModalOpen(true)}
              style={{
                background: '#00ff41',
                color: '#050505',
                padding: '0.65rem 1.5rem',
                borderRadius: '8px',
                border: 'none',
                fontSize: '0.9rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Add First Variable
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {editingEntries.map((entry, index) => (
              <VariableCard
                key={`${entry.key}-${index}`}
                entry={entry}
                onUpdate={(field, value) => handleUpdateEntry(index, field, value)}
                onDelete={() => handleDeleteEntry(index)}
                onCopyTo={(targetEnvId) => handleCopySingleToEnv(entry, targetEnvId)}
                otherEnvironments={otherEnvironments}
              />
            ))}
          </div>
        )}
      </div>

      {/* Footer Actions */}
      {editingEntries.length > 0 && (
        <div
          style={{
            padding: '1rem 1.5rem',
            borderTop: '1px solid rgba(255,255,255,0.1)',
            background: 'rgba(10,10,16,0.5)',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          {/* Copy All Variables Section */}
          {otherEnvironments.length > 0 && editingEntries.some(e => !e.isSecret) && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.75rem 1rem',
                background: 'rgba(0,191,255,0.05)',
                border: '1px solid rgba(0,191,255,0.2)',
                borderRadius: '8px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <svg width="18" height="18" fill="none" stroke="#00bfff" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 16H6a2 2 0 01-2-2V6a2 2 0 012-2h8a2 2 0 012 2v2m-6 12h8a2 2 0 002-2v-8a2 2 0 00-2-2h-8a2 2 0 00-2 2v8a2 2 0 002 2z" />
                </svg>
                <span style={{ fontSize: '0.85rem', color: '#00bfff', fontWeight: 500 }}>
                  Copy All Variables to Another Environment
                </span>
                <span style={{ fontSize: '0.75rem', color: '#6b6b80' }}>
                  ({editingEntries.filter(e => !e.isSecret).length} variable{editingEntries.filter(e => !e.isSecret).length !== 1 ? 's' : ''}, secrets excluded)
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                {otherEnvironments.map((env) => (
                  <button
                    key={env.id}
                    onClick={() => handleCopyToEnv(env.id)}
                    style={{
                      padding: '0.4rem 0.75rem',
                      background: 'rgba(0,191,255,0.15)',
                      border: '1px solid rgba(0,191,255,0.3)',
                      borderRadius: '6px',
                      color: '#00bfff',
                      fontSize: '0.8rem',
                      fontWeight: 500,
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      whiteSpace: 'nowrap',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(0,191,255,0.25)';
                      e.currentTarget.style.borderColor = '#00bfff';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'rgba(0,191,255,0.15)';
                      e.currentTarget.style.borderColor = 'rgba(0,191,255,0.3)';
                    }}
                  >
                    → {env.name}
                  </button>
                ))}
              </div>
            </div>
          )}
          
          {/* Save actions - hidden when hideSaveButtons is true */}
          {!hideSaveButtons && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '0.75rem' }}>
              {hasChanges && (
                <span style={{ fontSize: '0.8rem', color: '#ffba0a', fontWeight: 500 }}>Unsaved changes</span>
              )}
              <button
                onClick={fetchVariables}
                disabled={!hasChanges || isSaving}
                style={{
                  padding: '0.5rem 1rem',
                  background: 'transparent',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '6px',
                  color: !hasChanges || isSaving ? '#6b6b80' : '#f2f2ff',
                  fontSize: '0.85rem',
                  fontWeight: 500,
                  cursor: !hasChanges || isSaving ? 'not-allowed' : 'pointer',
                  opacity: !hasChanges || isSaving ? 0.5 : 1,
                }}
              >
                Discard
              </button>
              <button
                onClick={handleSave}
                disabled={!hasChanges || isSaving}
                style={{
                  padding: '0.5rem 1rem',
                  background: !hasChanges || isSaving ? 'rgba(0,255,65,0.3)' : '#00ff41',
                  border: 'none',
                  borderRadius: '6px',
                  color: '#050505',
                  fontSize: '0.85rem',
                  fontWeight: 600,
                  cursor: !hasChanges || isSaving ? 'not-allowed' : 'pointer',
                  opacity: !hasChanges || isSaving ? 0.5 : 1,
                }}
              >
                {isSaving ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Add Variable Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => {
          setIsAddModalOpen(false);
          setNewEntry({ key: '', value: '', isSecret: false });
        }}
        title="Add Variable"
        size="small"
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 500, color: '#9a9ab5', marginBottom: '0.5rem' }}>
              Variable Name
            </label>
            <input
              type="text"
              value={newEntry.key}
              onChange={(e) => setNewEntry({ ...newEntry, key: e.target.value.toUpperCase() })}
              placeholder="API_BASE_URL"
              style={{
                width: '100%',
                padding: '0.65rem 0.85rem',
                background: 'rgba(10,10,16,0.95)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '8px',
                color: '#f2f2ff',
                fontFamily: 'monospace',
                fontSize: '0.9rem',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
            <p style={{ fontSize: '0.8rem', color: '#6b6b80', marginTop: '0.5rem' }}>
              Use in steps as: <code style={{ color: '#00ff41', background: 'rgba(10,10,16,0.95)', padding: '0.15rem 0.4rem', borderRadius: '4px' }}>env.{newEntry.key || 'VARIABLE_NAME'}</code>
            </p>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.9rem', fontWeight: 500, color: '#9a9ab5', marginBottom: '0.5rem' }}>
              Value
            </label>
            <input
              type={newEntry.isSecret ? 'password' : 'text'}
              value={newEntry.value}
              onChange={(e) => setNewEntry({ ...newEntry, value: e.target.value })}
              placeholder={newEntry.isSecret ? '••••••••' : 'https://api.example.com'}
              style={{
                width: '100%',
                padding: '0.65rem 0.85rem',
                background: 'rgba(10,10,16,0.95)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '8px',
                color: '#f2f2ff',
                fontFamily: 'monospace',
                fontSize: '0.9rem',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={newEntry.isSecret}
              onChange={(e) => setNewEntry({ ...newEntry, isSecret: e.target.checked })}
              style={{ width: '16px', height: '16px', marginTop: '2px' }}
            />
            <div>
              <span style={{ fontSize: '0.9rem', color: '#f2f2ff' }}>This is a secret</span>
              <p style={{ fontSize: '0.8rem', color: '#6b6b80', marginTop: '0.25rem' }}>Will be encrypted and masked in the UI</p>
            </div>
          </label>

          {selectedEnv && (
            <div
              style={{
                padding: '0.75rem',
                background: 'rgba(10,10,16,0.95)',
                borderRadius: '8px',
                border: '1px solid rgba(255,255,255,0.1)',
              }}
            >
              <p style={{ fontSize: '0.8rem', color: '#9a9ab5', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                Adding to: 
                <span style={{ color: '#f2f2ff', fontWeight: 500 }}>{selectedEnv.name}</span>
                {selectedEnv.isProduction && (
                  <span
                    style={{
                      padding: '0.15rem 0.4rem',
                      borderRadius: '4px',
                      fontSize: '0.7rem',
                      fontWeight: 600,
                      background: 'rgba(255,186,10,0.2)',
                      color: '#ffba0a',
                      border: '1px solid rgba(255,186,10,0.3)',
                    }}
                  >
                    Production
                  </span>
                )}
              </p>
            </div>
          )}

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '0.75rem',
              paddingTop: '1rem',
              borderTop: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <button
              onClick={() => {
                setIsAddModalOpen(false);
                setNewEntry({ key: '', value: '', isSecret: false });
              }}
              style={{
                padding: '0.6rem 1rem',
                background: 'transparent',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '8px',
                color: '#f2f2ff',
                fontSize: '0.9rem',
                fontWeight: 500,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              onClick={handleAddEntry}
              disabled={!newEntry.key.trim()}
              style={{
                padding: '0.6rem 1rem',
                background: !newEntry.key.trim() ? 'rgba(0,255,65,0.3)' : '#00ff41',
                border: 'none',
                borderRadius: '8px',
                color: '#050505',
                fontSize: '0.9rem',
                fontWeight: 600,
                cursor: !newEntry.key.trim() ? 'not-allowed' : 'pointer',
                opacity: !newEntry.key.trim() ? 0.5 : 1,
              }}
            >
              Add Variable
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
  }
);

EnvironmentVariablesPanel.displayName = 'EnvironmentVariablesPanel';

export default EnvironmentVariablesPanel;
