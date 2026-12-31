'use client';

import { useState, useEffect, useCallback } from 'react';
import { Button, Toggle, Modal, Badge } from '@/components/atoms';
import { useBuilderStore, useAgentStore } from '@/lib/store';
import { cronToHumanReadable } from '@/lib/cron-utils';

interface Environment {
  id: string;
  name: string;
  slug: string;
  isProduction: boolean;
}

interface Trigger {
  id: string;
  prophecyId: string;
  environmentId: string;
  environment: Environment;
  triggerType: 'schedule' | 'webhook' | 'event' | 'api';
  name: string | null;
  isEnabled: boolean;
  // Schedule fields
  cronExpression: string | null;
  timezone: string | null;
  intervalMinutes: number | null;
  // Webhook fields
  webhookPath: string | null;
  webhookUrl: string | null;
  authType: string | null;
  // Event fields
  eventSource: string | null;
  eventTypes: string[];
  // API fields
  apiPath: string | null;
  apiKeyRequired: boolean;
  responseMode: string | null;
  // Metadata
  lastTriggeredAt: string | null;
  triggerCount: number;
  createdAt: string;
}

interface TriggerModalProps {
  isOpen: boolean;
  onClose: () => void;
  prophecyId: string;
  environments: Environment[];
  onSave: () => void;
  editTrigger?: Trigger | null; // If provided, we're in edit mode
  existingTriggers: Trigger[]; // All existing triggers for conflict detection
}

const TriggerTypeIcon = ({ type }: { type: string }) => {
  const icons: Record<string, string> = {
    schedule: '⏰',
    webhook: '🔗',
    event: '🔔',
    api: '🔌',
  };
  return <span className="text-base leading-none">{icons[type] || '📋'}</span>;
};

const formatLastTriggered = (date: string | null): string => {
  if (!date) return 'Never';
  const d = new Date(date);
  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return d.toLocaleDateString();
};

const TriggerModal: React.FC<TriggerModalProps> = ({
  isOpen,
  onClose,
  prophecyId,
  environments,
  onSave,
  editTrigger,
  existingTriggers,
}) => {
  const isEditMode = !!editTrigger;
  
  const [triggerType, setTriggerType] = useState<string>('webhook');
  const [selectedEnvironmentIds, setSelectedEnvironmentIds] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Schedule options
  const [scheduleType, setScheduleType] = useState<'interval' | 'cron'>('interval');
  const [intervalMinutes, setIntervalMinutes] = useState(15);
  const [cronExpression, setCronExpression] = useState('0 9 * * *');
  const [timezone, setTimezone] = useState('UTC');

  // Webhook options
  const [authType, setAuthType] = useState<'none' | 'hmac'>('none');
  const [webhookSecret, setWebhookSecret] = useState('');
  
  // Event options
  const [eventSource, setEventSource] = useState('stripe');
  
  // API options
  const [apiKeyRequired, setApiKeyRequired] = useState(true);

  // Initialize form when opening
  useEffect(() => {
    if (isOpen) {
      if (editTrigger) {
        // Edit mode: populate from existing trigger
        setTriggerType(editTrigger.triggerType);
        setName(editTrigger.name || '');
        setSelectedEnvironmentIds([editTrigger.environmentId]);
        
        // Schedule settings
        if (editTrigger.intervalMinutes) {
          setScheduleType('interval');
          setIntervalMinutes(editTrigger.intervalMinutes);
        } else if (editTrigger.cronExpression) {
          setScheduleType('cron');
          setCronExpression(editTrigger.cronExpression);
        }
        setTimezone(editTrigger.timezone || 'UTC');
        
        // Webhook settings
        setAuthType((editTrigger.authType as 'none' | 'hmac') || 'none');
        setWebhookSecret(''); // Don't show existing secret for security
        
        // Event settings
        if (editTrigger.eventSource) {
          setEventSource(editTrigger.eventSource);
        }
        
        // API settings
        setApiKeyRequired(editTrigger.apiKeyRequired ?? true);
      } else {
        // Create mode: reset to defaults
        setTriggerType('webhook');
        setName('');
        setSelectedEnvironmentIds(environments.map(e => e.id)); // All environments by default
        setScheduleType('interval');
        setIntervalMinutes(15);
        setCronExpression('0 9 * * *');
        setTimezone('UTC');
        setAuthType('none');
        setWebhookSecret('');
        setEventSource('stripe');
        setApiKeyRequired(true);
      }
      setError(null);
    }
  }, [isOpen, editTrigger, environments]);

  const toggleEnvironment = (envId: string) => {
    setSelectedEnvironmentIds(prev => {
      if (prev.includes(envId)) {
        // Don't allow deselecting all in edit mode
        if (prev.length === 1 && isEditMode) return prev;
        return prev.filter(id => id !== envId);
      }
      return [...prev, envId];
    });
  };

  const selectAllEnvironments = () => {
    setSelectedEnvironmentIds(environments.map(e => e.id));
  };

  // Check for conflicts with existing triggers
  const getConflicts = (): { envName: string; type: string }[] => {
    const conflicts: { envName: string; type: string }[] = [];
    
    for (const envId of selectedEnvironmentIds) {
      // Skip the original environment if we're editing and type hasn't changed
      if (isEditMode && editTrigger && envId === editTrigger.environmentId && triggerType === editTrigger.triggerType) {
        continue;
      }
      
      // Check if there's already a trigger of this type in this environment
      const existingTrigger = existingTriggers.find(t => 
        t.environmentId === envId && 
        t.triggerType === triggerType &&
        // Exclude the trigger we're editing
        (!editTrigger || t.id !== editTrigger.id)
      );
      
      if (existingTrigger) {
        const env = environments.find(e => e.id === envId);
        conflicts.push({ envName: env?.name || 'Unknown', type: triggerType });
      }
    }
    
    return conflicts;
  };

  const handleSubmit = async () => {
    if (selectedEnvironmentIds.length === 0) {
      setError('Please select at least one environment');
      return;
    }

    // Check for conflicts
    const conflicts = getConflicts();
    if (conflicts.length > 0) {
      const conflictList = conflicts.map(c => `${c.envName} (${c.type})`).join(', ');
      setError(`Conflict: A ${triggerType} trigger already exists in: ${conflictList}. Please delete the existing trigger first or choose a different type.`);
      return;
    }

    setIsSubmitting(true);
    setError(null);

    try {
      const baseBody: Record<string, unknown> = {
        triggerType,
        name: name || undefined,
      };

      if (triggerType === 'schedule') {
        if (scheduleType === 'interval') {
          baseBody.intervalMinutes = intervalMinutes;
          baseBody.cronExpression = null;
        } else {
          baseBody.cronExpression = cronExpression;
          baseBody.intervalMinutes = null;
        }
        baseBody.timezone = timezone;
      }

      if (triggerType === 'webhook') {
        baseBody.authType = authType;
        if (authType === 'hmac' && webhookSecret) {
          baseBody.webhookSecret = webhookSecret;
        } else {
          baseBody.webhookSecret = null;
        }
      }

      if (triggerType === 'event') {
        baseBody.eventSource = eventSource;
        baseBody.eventTypes = [];
      }

      if (triggerType === 'api') {
        baseBody.apiKeyRequired = apiKeyRequired;
      }

      if (isEditMode && editTrigger) {
        // Edit mode: update original trigger + optionally create/update for other environments
        const originalEnvId = editTrigger.environmentId;
        
        // Update the original trigger
        const updateResponse = await fetch(
          `/api/prophecies/${prophecyId}/triggers/${editTrigger.id}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(baseBody),
          }
        );

        if (!updateResponse.ok) {
          const data = await updateResponse.json();
          throw new Error(data.error || 'Failed to update trigger');
        }

        // For other selected environments, create new triggers with same settings
        const otherEnvIds = selectedEnvironmentIds.filter(id => id !== originalEnvId);
        
        if (otherEnvIds.length > 0) {
          await Promise.all(
            otherEnvIds.map(async (envId) => {
              const body = { ...baseBody, environmentId: envId };
              const response = await fetch(`/api/prophecies/${prophecyId}/triggers`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify(body),
              });

              if (!response.ok) {
                const env = environments.find(e => e.id === envId);
                const data = await response.json();
                console.warn(`Failed to create trigger for ${env?.name}: ${data.error}`);
              }
            })
          );
        }
      } else {
        // Create mode: create for all selected environments
        await Promise.all(
          selectedEnvironmentIds.map(async (envId) => {
            const body = { ...baseBody, environmentId: envId };
            const response = await fetch(`/api/prophecies/${prophecyId}/triggers`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify(body),
            });

            if (!response.ok) {
              const env = environments.find(e => e.id === envId);
              const data = await response.json();
              throw new Error(`${env?.name}: ${data.error || 'Failed to create trigger'}`);
            }
          })
        );
      }

      onSave();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save trigger');
    } finally {
      setIsSubmitting(false);
    }
  };

  const inputStyle: React.CSSProperties = {
    width: '100%',
    padding: '0.625rem 0.75rem',
    background: 'rgba(10,10,16,0.95)',
    border: '1px solid rgba(255,255,255,0.1)',
    borderRadius: '8px',
    color: '#f2f2ff',
    fontSize: '0.875rem',
    outline: 'none',
  };

  const selectStyle: React.CSSProperties = {
    ...inputStyle,
    cursor: 'pointer',
  };

  const labelStyle: React.CSSProperties = {
    display: 'block',
    fontSize: '0.875rem',
    fontWeight: 500,
    color: '#9a9ab5',
    marginBottom: '0.5rem',
  };

  const sectionStyle: React.CSSProperties = {
    padding: '1rem',
    background: 'rgba(255,255,255,0.03)',
    borderRadius: '10px',
    border: '1px solid rgba(255,255,255,0.08)',
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={isEditMode ? "Edit Trigger" : "Create Trigger"} size="medium">
      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {error && (
          <div style={{
            padding: '0.75rem 1rem',
            background: 'rgba(255,68,68,0.1)',
            border: '1px solid rgba(255,68,68,0.3)',
            borderRadius: '8px',
            color: '#ff6666',
            fontSize: '0.875rem',
          }}>
            {error}
          </div>
        )}

        {/* Environments Section */}
        <div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
            <label style={labelStyle}>
              {isEditMode ? 'Apply to Environments' : 'Environments'}
            </label>
            {selectedEnvironmentIds.length < environments.length && (
              <button
                type="button"
                onClick={selectAllEnvironments}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: '0.75rem',
                  color: '#00ff41',
                  cursor: 'pointer',
                }}
              >
                Select All
              </button>
            )}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
              {environments.map((env) => {
                const isSelected = selectedEnvironmentIds.includes(env.id);
                const isOriginalEnv = isEditMode && editTrigger?.environmentId === env.id;
                return (
                  <button
                    key={env.id}
                    type="button"
                    onClick={() => toggleEnvironment(env.id)}
                    disabled={isOriginalEnv && selectedEnvironmentIds.length === 1}
                    style={{
                      padding: '0.5rem 0.75rem',
                      borderRadius: '8px',
                      fontSize: '0.875rem',
                      fontWeight: 500,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      cursor: isOriginalEnv && selectedEnvironmentIds.length === 1 ? 'not-allowed' : 'pointer',
                      transition: 'all 0.2s ease',
                      background: isSelected ? 'rgba(0,255,65,0.15)' : 'rgba(10,10,16,0.95)',
                      color: isSelected ? '#00ff41' : '#9a9ab5',
                      border: `1px solid ${isSelected ? 'rgba(0,255,65,0.4)' : 'rgba(255,255,255,0.1)'}`,
                      boxShadow: isOriginalEnv ? '0 0 0 2px rgba(0,255,65,0.2)' : 'none',
                    }}
                    title={isOriginalEnv ? 'Original environment (cannot deselect)' : undefined}
                  >
                    <span style={{
                      width: '14px',
                      height: '14px',
                      borderRadius: '3px',
                      border: `1px solid ${isSelected ? '#00ff41' : '#9a9ab5'}`,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      background: isSelected ? '#00ff41' : 'transparent',
                      fontSize: '10px',
                      color: '#050505',
                      fontWeight: 700,
                    }}>
                      {isSelected && '✓'}
                    </span>
                    {env.name}
                    {env.isProduction && (
                      <span style={{
                        padding: '0.125rem 0.375rem',
                        borderRadius: '4px',
                        fontSize: '10px',
                        fontWeight: 600,
                        background: 'rgba(255,186,10,0.2)',
                        color: '#ffba0a',
                        border: '1px solid rgba(255,186,10,0.3)',
                      }}>
                        PROD
                      </span>
                    )}
                    {isOriginalEnv && (
                      <span style={{
                        padding: '0.125rem 0.375rem',
                        borderRadius: '4px',
                        fontSize: '10px',
                        fontWeight: 600,
                        background: 'rgba(0,255,65,0.15)',
                        color: '#00ff41',
                        border: '1px solid rgba(0,255,65,0.3)',
                      }}>
                        Current
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            
            {isEditMode && selectedEnvironmentIds.length > 1 && (
              <p style={{ fontSize: '0.75rem', color: '#9a9ab5', marginTop: '0.25rem' }}>
                ℹ️ Changes will be applied to the original trigger. New triggers will be created for {selectedEnvironmentIds.length - 1} other environment{selectedEnvironmentIds.length > 2 ? 's' : ''}.
              </p>
            )}
            {!isEditMode && selectedEnvironmentIds.length > 0 && (
              <p style={{ fontSize: '0.75rem', color: '#9a9ab5', marginTop: '0.25rem' }}>
                Trigger will be created for {selectedEnvironmentIds.length} environment{selectedEnvironmentIds.length !== 1 ? 's' : ''}: {environments.filter(e => selectedEnvironmentIds.includes(e.id)).map(e => e.name).join(', ')}
              </p>
            )}
          </div>
        </div>

        {/* Trigger Type Section */}
        <div>
          <label style={labelStyle}>Trigger Type</label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            {[
              { type: 'webhook', label: 'Webhook', icon: '🔗', desc: 'HTTP endpoint' },
              { type: 'schedule', label: 'Schedule', icon: '⏰', desc: 'Cron or interval' },
              { type: 'event', label: 'Event', icon: '🔔', desc: 'External events' },
              { type: 'api', label: 'API', icon: '🔌', desc: 'Direct API call' },
            ].map(({ type, label, icon, desc }) => {
              const isActive = triggerType === type;
              // Check if this type would cause a conflict in any selected environment
              const wouldConflict = selectedEnvironmentIds.some(envId => {
                // In edit mode, skip if checking the same type for the original environment
                if (isEditMode && editTrigger && envId === editTrigger.environmentId && type === editTrigger.triggerType) {
                  return false;
                }
                return existingTriggers.some(t => 
                  t.environmentId === envId && 
                  t.triggerType === type &&
                  (!editTrigger || t.id !== editTrigger.id)
                );
              });
              
              return (
                <button
                  key={type}
                  onClick={() => setTriggerType(type)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '0.375rem',
                    padding: '0.75rem 1rem',
                    borderRadius: '10px',
                    border: `1px solid ${isActive ? (wouldConflict ? '#ff6b35' : '#00ff41') : 'rgba(255,255,255,0.1)'}`,
                    background: isActive 
                      ? (wouldConflict ? 'rgba(255,107,53,0.15)' : 'rgba(0,255,65,0.15)') 
                      : 'rgba(10,10,16,0.95)',
                    color: isActive ? (wouldConflict ? '#ff6b35' : '#00ff41') : '#9a9ab5',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    position: 'relative',
                  }}
                >
                  <span style={{ fontSize: '1.25rem', lineHeight: 1 }}>{icon}</span>
                  <span style={{ fontSize: '0.875rem', fontWeight: 500 }}>{label}</span>
                  <span style={{ 
                    fontSize: '0.75rem', 
                    color: isActive 
                      ? (wouldConflict ? 'rgba(255,107,53,0.7)' : 'rgba(0,255,65,0.7)') 
                      : 'rgba(154,154,181,0.6)' 
                  }}>
                    {desc}
                  </span>
                  {wouldConflict && (
                    <span style={{
                      position: 'absolute',
                      top: '4px',
                      right: '4px',
                      fontSize: '10px',
                      padding: '2px 6px',
                      borderRadius: '4px',
                      background: 'rgba(255,107,53,0.2)',
                      color: '#ff6b35',
                      border: '1px solid rgba(255,107,53,0.3)',
                    }}>
                      Conflict
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Name Section */}
        <div>
          <label style={labelStyle}>Name (optional)</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={`${triggerType.charAt(0).toUpperCase() + triggerType.slice(1)} Trigger`}
            style={inputStyle}
          />
        </div>

        {/* Webhook Options */}
        {triggerType === 'webhook' && (
          <div style={sectionStyle}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ ...labelStyle, marginBottom: '0.375rem' }}>Authentication</label>
                <select
                  value={authType}
                  onChange={(e) => {
                    setAuthType(e.target.value as 'none' | 'hmac');
                    if (e.target.value === 'none') {
                      setWebhookSecret('');
                    }
                  }}
                  style={selectStyle}
                >
                  <option value="none">None (Public endpoint)</option>
                  <option value="hmac">HMAC Signature (Stripe, GitHub, etc.)</option>
                </select>
                <p style={{ fontSize: '0.75rem', color: '#9a9ab5', marginTop: '0.375rem' }}>
                  {authType === 'none' 
                    ? '⚠️ Anyone with the URL can trigger this prophecy'
                    : 'Requires valid signature header (Stripe-Signature, X-Hub-Signature-256, etc.)'}
                </p>
              </div>
              
              {authType === 'hmac' && (
                <div>
                  <label style={{ ...labelStyle, marginBottom: '0.375rem' }}>
                    Webhook Secret
                    {isEditMode && (
                      <span style={{ fontSize: '0.75rem', color: '#9a9ab5', fontWeight: 'normal', marginLeft: '0.5rem' }}>
                        (leave blank to keep existing)
                      </span>
                    )}
                  </label>
                  <input
                    type="password"
                    value={webhookSecret}
                    onChange={(e) => setWebhookSecret(e.target.value)}
                    placeholder={isEditMode ? "Enter new secret or leave blank" : "whsec_... or your secret key"}
                    style={inputStyle}
                  />
                  <p style={{ fontSize: '0.75rem', color: '#9a9ab5', marginTop: '0.375rem' }}>
                    For Stripe: Get from Dashboard → Webhooks → Signing secret (starts with whsec_)
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Schedule Options */}
        {triggerType === 'schedule' && (
          <div style={sectionStyle}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{ display: 'flex', gap: '1.5rem' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    checked={scheduleType === 'interval'}
                    onChange={() => setScheduleType('interval')}
                    style={{ accentColor: '#00ff41' }}
                  />
                  <span style={{ fontSize: '0.875rem', color: '#f2f2ff' }}>Interval</span>
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
                  <input
                    type="radio"
                    checked={scheduleType === 'cron'}
                    onChange={() => setScheduleType('cron')}
                    style={{ accentColor: '#00ff41' }}
                  />
                  <span style={{ fontSize: '0.875rem', color: '#f2f2ff' }}>Cron Expression</span>
                </label>
              </div>

              {scheduleType === 'interval' ? (
                <div>
                  <label style={{ ...labelStyle, marginBottom: '0.375rem' }}>Run every</label>
                  <select
                    value={intervalMinutes}
                    onChange={(e) => setIntervalMinutes(Number(e.target.value))}
                    style={selectStyle}
                  >
                    <option value={5}>5 minutes</option>
                    <option value={10}>10 minutes</option>
                    <option value={15}>15 minutes</option>
                    <option value={30}>30 minutes</option>
                    <option value={60}>1 hour</option>
                    <option value={360}>6 hours</option>
                    <option value={720}>12 hours</option>
                    <option value={1440}>Daily</option>
                  </select>
                </div>
              ) : (
                <div>
                  <label style={{ ...labelStyle, marginBottom: '0.375rem' }}>Cron Expression</label>
                  <input
                    type="text"
                    value={cronExpression}
                    onChange={(e) => setCronExpression(e.target.value)}
                    placeholder="0 9 * * *"
                    style={{ ...inputStyle, fontFamily: 'monospace' }}
                  />
                  <p style={{ fontSize: '0.75rem', color: '#9a9ab5', marginTop: '0.375rem' }}>
                    Example: "0 9 * * *" = Daily at 9 AM
                  </p>
                </div>
              )}

              <div>
                <label style={{ ...labelStyle, marginBottom: '0.375rem' }}>Timezone</label>
                <select
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                  style={selectStyle}
                >
                  <option value="UTC">UTC</option>
                  <option value="America/New_York">Eastern Time (ET)</option>
                  <option value="America/Chicago">Central Time (CT)</option>
                  <option value="America/Denver">Mountain Time (MT)</option>
                  <option value="America/Los_Angeles">Pacific Time (PT)</option>
                  <option value="Europe/London">London (GMT)</option>
                  <option value="Europe/Paris">Central European (CET)</option>
                  <option value="Asia/Tokyo">Japan (JST)</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Event Options */}
        {triggerType === 'event' && (
          <div style={sectionStyle}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ ...labelStyle, marginBottom: '0.375rem' }}>Event Source</label>
                <select
                  value={eventSource}
                  onChange={(e) => setEventSource(e.target.value)}
                  style={selectStyle}
                >
                  <option value="stripe">Stripe</option>
                  <option value="github">GitHub</option>
                  <option value="slack">Slack</option>
                  <option value="hubspot">HubSpot</option>
                </select>
              </div>
              <p style={{ fontSize: '0.75rem', color: '#9a9ab5' }}>
                Configure specific event types after creation
              </p>
            </div>
          </div>
        )}

        {/* API Options */}
        {triggerType === 'api' && (
          <div style={sectionStyle}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.875rem', color: '#f2f2ff', marginBottom: '0.25rem' }}>Require API Key</label>
                <p style={{ fontSize: '0.75rem', color: '#9a9ab5' }}>Requests must include a valid API key</p>
              </div>
              <Toggle checked={apiKeyRequired} onChange={setApiKeyRequired} />
            </div>
          </div>
        )}

        {/* Footer */}
        <div style={{
          display: 'flex',
          justifyContent: 'flex-end',
          gap: '0.75rem',
          paddingTop: '1.25rem',
          marginTop: '0.5rem',
          borderTop: '1px solid rgba(255,255,255,0.08)',
        }}>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={isSubmitting || selectedEnvironmentIds.length === 0}>
            {isSubmitting 
              ? (isEditMode ? 'Saving...' : 'Creating...') 
              : (isEditMode 
                  ? (selectedEnvironmentIds.length > 1 ? `Save & Apply to ${selectedEnvironmentIds.length} Environments` : 'Save Changes')
                  : (selectedEnvironmentIds.length > 1 ? `Create ${selectedEnvironmentIds.length} Triggers` : 'Create Trigger')
                )
            }
          </Button>
        </div>
      </div>
    </Modal>
  );
};

interface TriggerCardProps {
  trigger: Trigger;
  onToggle: (id: string, enabled: boolean) => void;
  onDelete: (id: string) => void;
  onEdit: (trigger: Trigger) => void;
}

const TriggerCard: React.FC<TriggerCardProps> = ({ trigger, onToggle, onDelete, onEdit }) => {
  const [copied, setCopied] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const getTriggerDescription = (): string => {
    switch (trigger.triggerType) {
      case 'schedule':
        return cronToHumanReadable(trigger.cronExpression, trigger.intervalMinutes);
      case 'webhook':
        return 'HTTP POST endpoint';
      case 'event':
        return `${trigger.eventSource || 'External'} events`;
      case 'api':
        return 'Direct API call';
      default:
        return 'Trigger';
    }
  };

  return (
    <div
      style={{
        padding: '1.25rem',
        borderRadius: '10px',
        border: `1px solid ${isHovered ? 'rgba(0,255,65,0.3)' : 'rgba(255,255,255,0.1)'}`,
        background: trigger.isEnabled ? 'rgba(10,10,16,0.95)' : 'rgba(10,10,16,0.5)',
        transition: 'all 0.2s ease',
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '1rem', minWidth: 0, flex: 1 }}>
          <div
            style={{
              width: '44px',
              height: '44px',
              borderRadius: '10px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              background: trigger.isEnabled ? 'rgba(0,255,65,0.1)' : 'rgba(255,255,255,0.05)',
            }}
          >
            <TriggerTypeIcon type={trigger.triggerType} />
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
              <span
                style={{
                  fontWeight: 600,
                  fontSize: '0.95rem',
                  color: trigger.isEnabled ? '#f2f2ff' : '#9a9ab5',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {trigger.name || `${trigger.triggerType.charAt(0).toUpperCase() + trigger.triggerType.slice(1)} Trigger`}
              </span>
            </div>
            <p style={{ fontSize: '0.8rem', color: '#9a9ab5', marginTop: '0.25rem' }}>
              {getTriggerDescription()}
            </p>
          </div>
        </div>
        <Toggle
          checked={trigger.isEnabled}
          onChange={(checked) => onToggle(trigger.id, checked)}
        />
      </div>

      {trigger.triggerType === 'webhook' && trigger.webhookUrl && (
        <div
          style={{
            marginTop: '0.75rem',
            padding: '0.65rem',
            background: 'rgba(255,255,255,0.05)',
            borderRadius: '8px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
            <code
              style={{
                fontSize: '0.75rem',
                color: '#9a9ab5',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                flex: 1,
                fontFamily: 'monospace',
              }}
            >
              {trigger.webhookUrl}
            </code>
            <button
              onClick={() => copyToClipboard(trigger.webhookUrl!)}
              style={{
                fontSize: '0.75rem',
                color: '#00ff41',
                padding: '0.35rem 0.6rem',
                borderRadius: '4px',
                border: '1px solid rgba(0,255,65,0.3)',
                background: 'transparent',
                cursor: 'pointer',
                flexShrink: 0,
                transition: 'all 0.2s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
                e.currentTarget.style.borderColor = '#00ff41';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent';
                e.currentTarget.style.borderColor = 'rgba(0,255,65,0.3)';
              }}
            >
              {copied ? '✓' : 'Copy'}
            </button>
          </div>
        </div>
      )}

      <div
        style={{
          marginTop: '1rem',
          paddingTop: '0.75rem',
          borderTop: '1px solid rgba(255,255,255,0.08)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          fontSize: '0.8rem',
        }}
      >
        <span style={{ color: '#6b6b80' }}>
          {trigger.lastTriggeredAt ? `Last: ${formatLastTriggered(trigger.lastTriggeredAt)}` : 'Never run'}
        </span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <span style={{ color: '#6b6b80', fontVariantNumeric: 'tabular-nums' }}>{trigger.triggerCount} runs</span>
          <button
            onClick={() => onEdit(trigger)}
            style={{
              background: 'none',
              border: 'none',
              color: '#9a9ab5',
              cursor: 'pointer',
              transition: 'color 0.2s ease',
            }}
            onMouseEnter={(e) => { e.currentTarget.style.color = '#00ff41'; }}
            onMouseLeave={(e) => { e.currentTarget.style.color = '#9a9ab5'; }}
          >
            Edit
          </button>
          {!showDeleteConfirm ? (
            <button
              onClick={() => setShowDeleteConfirm(true)}
              style={{
                background: 'none',
                border: 'none',
                color: '#6b6b80',
                cursor: 'pointer',
                transition: 'color 0.2s ease',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.color = '#ff4444'; }}
              onMouseLeave={(e) => { e.currentTarget.style.color = '#6b6b80'; }}
            >
              Delete
            </button>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                onClick={() => onDelete(trigger.id)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#ff4444',
                  cursor: 'pointer',
                  fontWeight: 500,
                }}
              >
                Confirm
              </button>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#9a9ab5',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export const TriggersPanel: React.FC = () => {
  const { prophecyId, workspaceId, prophecyTitle } = useBuilderStore();
  const { setMode, addContextChip, clearContextChips, clearChat } = useAgentStore();
  const [triggers, setTriggers] = useState<Trigger[]>([]);
  const [environments, setEnvironments] = useState<Environment[]>([]);
  const [selectedEnvId, setSelectedEnvId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingTrigger, setEditingTrigger] = useState<Trigger | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAskProphet = () => {
    // Clear context chips to start fresh (but keep chat history for context)
    clearContextChips();
    clearContextChips();
    
    // Add trigger context chip with prophecy info
    if (prophecyId && prophecyTitle) {
      addContextChip({
        type: 'triggers',
        label: `${prophecyTitle} Triggers`,
        addedAt: new Date(),
        data: {
          prophecyId,
          prophecyName: prophecyTitle,
          context: 'triggers',
          existingTriggers: triggers.map(t => ({
            type: t.triggerType,
            name: t.name,
            environment: t.environment?.name,
            isEnabled: t.isEnabled,
          })),
        },
      });
    }
    
    // Switch to agent mode
    setMode('agent');
  };

  const openCreateModal = () => {
    setEditingTrigger(null);
    setIsModalOpen(true);
  };

  const openEditModal = (trigger: Trigger) => {
    setEditingTrigger(trigger);
    setIsModalOpen(true);
  };

  const closeModal = () => {
    setIsModalOpen(false);
    setEditingTrigger(null);
  };

  const fetchTriggers = useCallback(async () => {
    if (!prophecyId) return;

    try {
      const url = selectedEnvId
        ? `/api/prophecies/${prophecyId}/triggers?environmentId=${selectedEnvId}`
        : `/api/prophecies/${prophecyId}/triggers`;

      const response = await fetch(url, {
        credentials: 'include',
      });

      if (!response.ok) {
        throw new Error('Failed to fetch triggers');
      }

      const data = await response.json();
      setTriggers(data);

      // Extract unique environments
      const envMap = new Map<string, Environment>();
      data.forEach((t: Trigger) => {
        if (t.environment) {
          envMap.set(t.environment.id, t.environment);
        }
      });
      
      // If we don't have environments yet, fetch them (filtered by workspace)
      if (environments.length === 0 && workspaceId) {
        const envResponse = await fetch(`/api/environments?workspaceId=${workspaceId}`, {
          credentials: 'include',
        });
        if (envResponse.ok) {
          const envData = await envResponse.json();
          setEnvironments(envData);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load triggers');
    } finally {
      setIsLoading(false);
    }
  }, [prophecyId, selectedEnvId, environments.length]);

  useEffect(() => {
    fetchTriggers();
  }, [fetchTriggers]);

  const handleToggle = async (triggerId: string, enabled: boolean) => {
    try {
      const response = await fetch(
        `/api/prophecies/${prophecyId}/triggers/${triggerId}`,
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ isEnabled: enabled }),
        }
      );

      if (!response.ok) {
        throw new Error('Failed to update trigger');
      }

      setTriggers((prev) =>
        prev.map((t) => (t.id === triggerId ? { ...t, isEnabled: enabled } : t))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update trigger');
    }
  };

  const handleDelete = async (triggerId: string) => {
    try {
      const response = await fetch(
        `/api/prophecies/${prophecyId}/triggers/${triggerId}`,
        {
          method: 'DELETE',
          credentials: 'include',
        }
      );

      if (!response.ok) {
        throw new Error('Failed to delete trigger');
      }

      setTriggers((prev) => prev.filter((t) => t.id !== triggerId));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete trigger');
    }
  };

  if (!prophecyId) {
    return (
      <div style={{ padding: '1.5rem', color: '#9a9ab5', fontSize: '0.9rem' }}>
        No prophecy selected
      </div>
    );
  }

  if (isLoading) {
    return (
      <div style={{ padding: '1.5rem' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ height: '44px', background: 'rgba(10,10,16,0.95)', borderRadius: '8px' }} />
          <div style={{ height: '100px', background: 'rgba(10,10,16,0.95)', borderRadius: '8px' }} />
          <div style={{ height: '100px', background: 'rgba(10,10,16,0.95)', borderRadius: '8px' }} />
        </div>
      </div>
    );
  }

  // Group triggers by environment
  const triggersByEnv = triggers.reduce((acc, trigger) => {
    const envId = trigger.environmentId;
    if (!acc[envId]) {
      acc[envId] = {
        environment: trigger.environment,
        triggers: [],
      };
    }
    acc[envId].triggers.push(trigger);
    return acc;
  }, {} as Record<string, { environment: Environment; triggers: Trigger[] }>);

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
        {/* Environment Filter */}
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
            <option value="">All Environments</option>
            {environments.map((env) => (
              <option key={env.id} value={env.id}>
                {env.name} {env.isProduction ? '(Production)' : ''}
              </option>
            ))}
          </select>
        </div>
        
        {/* Ask Prophet Button */}
        <button
          onClick={handleAskProphet}
          title="Ask The Prophet to help manage triggers"
          style={{
            background: 'rgba(0,255,65,0.1)',
            color: '#00ff41',
            padding: '0.6rem 1rem',
            borderRadius: '8px',
            border: '1px solid rgba(0,255,65,0.3)',
            fontSize: '0.9rem',
            fontWeight: 500,
            cursor: 'pointer',
            transition: 'all 0.2s ease',
            whiteSpace: 'nowrap',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(0,255,65,0.2)';
            e.currentTarget.style.borderColor = 'rgba(0,255,65,0.5)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
            e.currentTarget.style.borderColor = 'rgba(0,255,65,0.3)';
          }}
        >
          <span style={{ fontSize: '1rem' }}>🔮</span>
          Ask Prophet
        </button>

        {/* Add Trigger Button */}
        <button
          onClick={openCreateModal}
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
          + Add Trigger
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

        {triggers.length === 0 ? (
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
              <span style={{ fontSize: '2rem' }}>⏰</span>
            </div>
            <h4 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#f2f2ff', marginBottom: '0.5rem' }}>
              No triggers configured
            </h4>
            <p style={{ color: '#9a9ab5', fontSize: '0.9rem', marginBottom: '2rem', maxWidth: '320px' }}>
              Set up webhooks, schedules, or event triggers to automatically run your prophecy
            </p>
            <button
              onClick={openCreateModal}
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
              Create First Trigger
            </button>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
            {Object.entries(triggersByEnv).map(([envId, { environment, triggers: envTriggers }]) => (
              <div key={envId}>
                {/* Environment Header */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.75rem',
                    paddingBottom: '0.75rem',
                    marginBottom: '1rem',
                    borderBottom: '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  <div
                    style={{
                      width: '8px',
                      height: '8px',
                      borderRadius: '50%',
                      background: environment.isProduction ? '#ffba0a' : '#00ff41',
                    }}
                  />
                  <span style={{ fontSize: '0.95rem', fontWeight: 600, color: '#f2f2ff' }}>
                    {environment.name}
                  </span>
                  {environment.isProduction && (
                    <span
                      style={{
                        padding: '0.2rem 0.5rem',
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
                  <span style={{ fontSize: '0.8rem', color: '#6b6b80', marginLeft: 'auto' }}>
                    {envTriggers.length} trigger{envTriggers.length !== 1 ? 's' : ''}
                  </span>
                </div>
                
                {/* Trigger Cards */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  {envTriggers.map((trigger) => (
                    <TriggerCard
                      key={trigger.id}
                      trigger={trigger}
                      onToggle={handleToggle}
                      onDelete={handleDelete}
                      onEdit={openEditModal}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Create/Edit Modal */}
      <TriggerModal
        isOpen={isModalOpen}
        onClose={closeModal}
        prophecyId={prophecyId}
        environments={environments}
        onSave={fetchTriggers}
        editTrigger={editingTrigger}
        existingTriggers={triggers}
      />
    </div>
  );
};

export default TriggersPanel;
