'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import toast from 'react-hot-toast';
import { OrganizationSelector } from '@/components/admin/OrganizationSelector';

interface TriggerInfo {
  id: string;
  type: string;
  name: string;
  isEnabled: boolean;
  environment: {
    id: string;
    name: string;
    slug: string;
  } | null;
  webhookUrl: string | null;
  apiPath: string | null;
  cronExpression: string | null;
  intervalMinutes: number | null;
  eventSource: string | null;
  lastTriggeredAt: string | null;
  triggerCount: number;
  samplePayload: Record<string, unknown>;
}

interface Prophecy {
  id: string;
  name: string;
  description: string | null;
  status: string;
  workspace: {
    id: string;
    name: string;
    slug: string;
  };
  stepCount: number;
  steps: { id: string; name: string; order: number }[];
  triggers: TriggerInfo[];
  canTriggerManually: boolean;
  samplePayload: Record<string, unknown>;
}

interface TriggerResult {
  success: boolean;
  runId?: string;
  status?: string;
  prophecyName?: string;
  totalDurationMs?: number;
  stepResults?: {
    stepId: string;
    stepName: string;
    status: string;
    durationMs: number;
    error?: string;
  }[];
  error?: string;
}

export default function AdminTriggersPage() {
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const [prophecies, setProphecies] = useState<Prophecy[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedProphecy, setSelectedProphecy] = useState<Prophecy | null>(null);
  const [selectedTrigger, setSelectedTrigger] = useState<TriggerInfo | null>(null);
  const [payload, setPayload] = useState('{}');
  const [payloadError, setPayloadError] = useState<string | null>(null);
  const [executing, setExecuting] = useState(false);
  const [result, setResult] = useState<TriggerResult | null>(null);
  const [showCurl, setShowCurl] = useState(false);
  const [filterWorkspace, setFilterWorkspace] = useState<string>('all');
  const [workspaces, setWorkspaces] = useState<{ id: string; name: string; slug: string }[]>([]);
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);

  // Load selected org from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem('admin_selected_org_id');
    if (stored) {
      setSelectedOrgId(stored);
    }
  }, []);

  useEffect(() => {
    if (sessionStatus === 'unauthenticated') {
      router.push('/');
      return;
    }

    if (sessionStatus === 'authenticated') {
      fetchProphecies();
    }
  }, [sessionStatus, router]);

  const fetchProphecies = async () => {
    try {
      const response = await fetch('/api/admin/trigger');
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          toast.error('Admin access required');
          router.push('/dashboard');
          return;
        }
        throw new Error('Failed to fetch');
      }
      const data = await response.json();
      setProphecies(data.prophecies || []);
      setWorkspaces(data.workspaces || []);
    } catch (error) {
      console.error('Failed to fetch prophecies:', error);
      toast.error('Failed to load prophecies');
    } finally {
      setLoading(false);
    }
  };

  const selectProphecy = (prophecy: Prophecy) => {
    setSelectedProphecy(prophecy);
    setSelectedTrigger(null);
    setResult(null);
    // Set default payload
    setPayload(JSON.stringify(prophecy.samplePayload, null, 2));
    setPayloadError(null);
  };

  const selectTrigger = (trigger: TriggerInfo) => {
    setSelectedTrigger(trigger);
    setResult(null);
    setPayload(JSON.stringify(trigger.samplePayload, null, 2));
    setPayloadError(null);
  };

  const generatePayload = () => {
    if (selectedTrigger) {
      setPayload(JSON.stringify(selectedTrigger.samplePayload, null, 2));
    } else if (selectedProphecy) {
      setPayload(JSON.stringify(selectedProphecy.samplePayload, null, 2));
    }
    setPayloadError(null);
  };

  const validatePayload = (text: string): boolean => {
    try {
      JSON.parse(text);
      setPayloadError(null);
      return true;
    } catch {
      setPayloadError('Invalid JSON');
      return false;
    }
  };

  const executeTrigger = async () => {
    if (!selectedProphecy) return;
    if (!validatePayload(payload)) return;

    setExecuting(true);
    setResult(null);

    try {
      const response = await fetch('/api/admin/trigger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prophecyId: selectedProphecy.id,
          triggerId: selectedTrigger?.id,
          payload: JSON.parse(payload),
          triggerType: selectedTrigger?.type || 'manual',
        }),
      });

      const data = await response.json();
      setResult(data);

      if (data.success) {
        toast.success(`Prophecy triggered! Run ID: ${data.runId}`);
      } else {
        toast.error(data.error || 'Trigger failed');
      }
    } catch (error) {
      console.error('Trigger error:', error);
      toast.error('Failed to trigger prophecy');
      setResult({ success: false, error: 'Network error' });
    } finally {
      setExecuting(false);
    }
  };

  const getCurlCommand = (): string => {
    if (!selectedProphecy) return '';

    const baseUrl = typeof window !== 'undefined' ? window.location.origin : 'https://prophecystack.ai';

    // If there's a webhook trigger, use its URL
    if (selectedTrigger?.webhookUrl) {
      return `curl -X POST '${selectedTrigger.webhookUrl}' \\
  -H 'Content-Type: application/json' \\
  -d '${payload.replace(/\n/g, '').replace(/'/g, "\\'")}'`;
    }

    // Otherwise use the admin API
    return `curl -X POST '${baseUrl}/api/admin/trigger' \\
  -H 'Content-Type: application/json' \\
  -H 'Cookie: <your-session-cookie>' \\
  -d '{
    "prophecyId": "${selectedProphecy.id}",
    ${selectedTrigger ? `"triggerId": "${selectedTrigger.id}",` : ''}
    "payload": ${payload.replace(/\n/g, '').replace(/'/g, "\\'")}
  }'`;
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast.success('Copied to clipboard');
  };

  const filteredProphecies = filterWorkspace === 'all'
    ? prophecies
    : prophecies.filter((p) => p.workspace.id === filterWorkspace);

  if (loading) {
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
    <div style={{ padding: '2rem', minHeight: '100%', boxSizing: 'border-box' }}>
      {/* Breadcrumbs */}
      <nav
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          fontSize: '0.85rem',
          color: '#9a9ab5',
          marginBottom: '1.25rem',
        }}
      >
        <Link
          href="/settings"
          style={{ color: '#9a9ab5', textDecoration: 'none' }}
          onMouseEnter={(e) => (e.currentTarget.style.color = '#f2f2ff')}
          onMouseLeave={(e) => (e.currentTarget.style.color = '#9a9ab5')}
        >
          Settings
        </Link>
        <span style={{ color: '#6b6b80' }}>/</span>
        <span style={{ color: '#f2f2ff' }}>Admin</span>
        <span style={{ color: '#6b6b80' }}>/</span>
        <span style={{ color: '#ffba0a', fontWeight: 500 }}>Triggers</span>
      </nav>

      {/* Admin Nav Tabs */}
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          marginBottom: '1.5rem',
          borderBottom: '1px solid rgba(255,255,255,0.1)',
          paddingBottom: '1rem',
        }}
      >
        <Link
          href="/admin/waitlist"
          style={{
            color: '#9a9ab5',
            textDecoration: 'none',
            fontSize: '0.9rem',
            padding: '0.5rem 1rem',
            borderRadius: '8px',
            background: 'transparent',
            transition: 'all 0.15s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
            e.currentTarget.style.color = '#f2f2ff';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent';
            e.currentTarget.style.color = '#9a9ab5';
          }}
        >
          📋 Waitlist
        </Link>
        <Link
          href="/admin/users"
          style={{
            color: '#9a9ab5',
            textDecoration: 'none',
            fontSize: '0.9rem',
            padding: '0.5rem 1rem',
            borderRadius: '8px',
            background: 'transparent',
            transition: 'all 0.15s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
            e.currentTarget.style.color = '#f2f2ff';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent';
            e.currentTarget.style.color = '#9a9ab5';
          }}
        >
          👥 Users
        </Link>
        <span
          style={{
            color: '#ffba0a',
            fontSize: '0.9rem',
            padding: '0.5rem 1rem',
            borderRadius: '8px',
            background: 'rgba(255,186,10,0.1)',
            fontWeight: 500,
          }}
        >
          🎯 Triggers
        </span>
      </div>

      {/* Organization Selector */}
      <OrganizationSelector 
        selectedOrgId={selectedOrgId} 
        onOrgChange={setSelectedOrgId} 
      />

      {/* Header */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h1
          style={{
            fontSize: '1.8rem',
            fontWeight: 600,
            color: '#f2f2ff',
            margin: 0,
          }}
        >
          Manual Trigger Console
        </h1>
        <p style={{ color: '#9a9ab5', marginTop: '0.5rem', fontSize: '0.95rem' }}>
          Manually trigger any prophecy with custom payloads for testing and demos.
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1.5rem' }}>
        {/* Left Panel - Prophecy Selection */}
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            padding: '1.25rem',
            maxHeight: 'calc(100vh - 200px)',
            overflowY: 'auto',
          }}
        >
          <div style={{ marginBottom: '1rem' }}>
            <label
              style={{
                display: 'block',
                fontSize: '0.8rem',
                color: '#9a9ab5',
                marginBottom: '0.5rem',
              }}
            >
              Filter by Workspace
            </label>
            <select
              value={filterWorkspace}
              onChange={(e) => setFilterWorkspace(e.target.value)}
              style={{
                width: '100%',
                padding: '0.6rem',
                borderRadius: '8px',
                background: 'rgba(0,0,0,0.3)',
                border: '1px solid rgba(255,255,255,0.1)',
                color: '#f2f2ff',
                fontSize: '0.9rem',
              }}
            >
              <option key="all" value="all">All Workspaces</option>
              {workspaces.map((ws, idx) => (
                <option key={`ws-${ws.id}-${idx}`} value={ws.id}>
                  {ws.name}
                </option>
              ))}
            </select>
          </div>

          <h3
            style={{
              fontSize: '0.9rem',
              fontWeight: 600,
              color: '#f2f2ff',
              marginBottom: '0.75rem',
            }}
          >
            Select Prophecy ({filteredProphecies.length})
          </h3>

          {filteredProphecies.length === 0 ? (
            <div style={{ color: '#9a9ab5', fontSize: '0.9rem', padding: '1rem 0' }}>
              No prophecies found. Create one first or check your admin permissions.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {filteredProphecies.map((prophecy) => (
                <div
                  key={prophecy.id}
                  onClick={() => selectProphecy(prophecy)}
                  style={{
                    padding: '0.75rem',
                    borderRadius: '8px',
                    background:
                      selectedProphecy?.id === prophecy.id
                        ? 'rgba(0,255,65,0.15)'
                        : 'rgba(255,255,255,0.03)',
                    border:
                      selectedProphecy?.id === prophecy.id
                        ? '1px solid rgba(0,255,65,0.5)'
                        : '1px solid rgba(255,255,255,0.05)',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    if (selectedProphecy?.id !== prophecy.id) {
                      e.currentTarget.style.background = 'rgba(255,255,255,0.06)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (selectedProphecy?.id !== prophecy.id) {
                      e.currentTarget.style.background = 'rgba(255,255,255,0.03)';
                    }
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                        <span style={{ fontWeight: 500, color: '#f2f2ff' }}>
                          {prophecy.name}
                        </span>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            router.push(`/prophecies/${prophecy.id}`);
                          }}
                          style={{
                            background: 'none',
                            border: 'none',
                            padding: '0.15rem 0.3rem',
                            cursor: 'pointer',
                            color: '#6b6b80',
                            fontSize: '0.7rem',
                            borderRadius: '4px',
                            transition: 'all 0.15s ease',
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.color = '#00bfff';
                            e.currentTarget.style.background = 'rgba(0,191,255,0.1)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.color = '#6b6b80';
                            e.currentTarget.style.background = 'none';
                          }}
                          title="Open in Builder"
                        >
                          ↗
                        </button>
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#9a9ab5' }}>
                        {prophecy.workspace.name} · {prophecy.stepCount} steps
                      </div>
                    </div>
                    <div style={{ display: 'flex', gap: '0.25rem', flexWrap: 'wrap', maxWidth: '100px' }}>
                      {prophecy.triggers.length > 0 ? (
                        prophecy.triggers.map((t) => (
                          <span
                            key={t.id}
                            style={{
                              padding: '0.15rem 0.4rem',
                              borderRadius: '4px',
                              fontSize: '0.65rem',
                              fontWeight: 600,
                              textTransform: 'uppercase',
                              background:
                                t.type === 'webhook'
                                  ? 'rgba(0,191,255,0.2)'
                                  : t.type === 'schedule'
                                    ? 'rgba(255,186,10,0.2)'
                                    : t.type === 'api'
                                      ? 'rgba(0,255,65,0.2)'
                                      : 'rgba(255,77,109,0.2)',
                              color:
                                t.type === 'webhook'
                                  ? '#00bfff'
                                  : t.type === 'schedule'
                                    ? '#ffba0a'
                                    : t.type === 'api'
                                      ? '#00ff41'
                                      : '#ff4d6d',
                            }}
                          >
                            {t.type}
                          </span>
                        ))
                      ) : (
                        <span
                          style={{
                            padding: '0.15rem 0.4rem',
                            borderRadius: '4px',
                            fontSize: '0.65rem',
                            fontWeight: 600,
                            background: 'rgba(255,255,255,0.1)',
                            color: '#9a9ab5',
                          }}
                        >
                          NO TRIGGER
                        </span>
                      )}
                    </div>
                  </div>
                  {prophecy.triggers.length > 0 && selectedProphecy?.id === prophecy.id && (
                    <div style={{ marginTop: '0.75rem', paddingTop: '0.75rem', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
                      <div style={{ fontSize: '0.75rem', color: '#9a9ab5', marginBottom: '0.5rem' }}>
                        Select trigger to simulate:
                      </div>
                      <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedTrigger(null);
                            setPayload(JSON.stringify(prophecy.samplePayload, null, 2));
                          }}
                          style={{
                            padding: '0.35rem 0.6rem',
                            borderRadius: '6px',
                            fontSize: '0.75rem',
                            fontWeight: 500,
                            cursor: 'pointer',
                            background: !selectedTrigger ? 'rgba(0,255,65,0.2)' : 'rgba(255,255,255,0.05)',
                            border: !selectedTrigger ? '1px solid #00ff41' : '1px solid rgba(255,255,255,0.1)',
                            color: !selectedTrigger ? '#00ff41' : '#9a9ab5',
                          }}
                        >
                          Manual
                        </button>
                        {prophecy.triggers.map((t) => (
                          <button
                            key={t.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              selectTrigger(t);
                            }}
                            style={{
                              padding: '0.35rem 0.6rem',
                              borderRadius: '6px',
                              fontSize: '0.75rem',
                              fontWeight: 500,
                              cursor: 'pointer',
                              background:
                                selectedTrigger?.id === t.id ? 'rgba(0,191,255,0.2)' : 'rgba(255,255,255,0.05)',
                              border:
                                selectedTrigger?.id === t.id
                                  ? '1px solid #00bfff'
                                  : '1px solid rgba(255,255,255,0.1)',
                              color: selectedTrigger?.id === t.id ? '#00bfff' : '#9a9ab5',
                            }}
                          >
                            {t.type}
                            {t.environment && ` (${t.environment.name})`}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Panel - Payload & Execution */}
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '12px',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
          }}
        >
          {!selectedProphecy ? (
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#9a9ab5',
              }}
            >
              Select a prophecy to trigger
            </div>
          ) : (
            <>
              {/* Selected prophecy info */}
              <div
                style={{
                  padding: '1rem',
                  background: 'rgba(0,255,65,0.05)',
                  border: '1px solid rgba(0,255,65,0.3)',
                  borderRadius: '8px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                  <div>
                    <div style={{ fontWeight: 600, color: '#f2f2ff', marginBottom: '0.25rem' }}>
                      {selectedProphecy.name}
                    </div>
                    <div style={{ fontSize: '0.8rem', color: '#9a9ab5' }}>
                      {selectedTrigger ? `Simulating ${selectedTrigger.type} trigger` : 'Manual trigger'}
                      {selectedTrigger?.environment && ` in ${selectedTrigger.environment.name}`}
                    </div>
                  </div>
                  <button
                    onClick={() => router.push(`/prophecies/${selectedProphecy.id}`)}
                    style={{
                      padding: '0.35rem 0.6rem',
                      borderRadius: '6px',
                      fontSize: '0.75rem',
                      fontWeight: 500,
                      cursor: 'pointer',
                      background: 'rgba(0,191,255,0.1)',
                      border: '1px solid rgba(0,191,255,0.3)',
                      color: '#00bfff',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    Open Builder ↗
                  </button>
                </div>
              </div>

              {/* Payload Editor */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <label style={{ fontSize: '0.8rem', color: '#9a9ab5' }}>Payload (JSON)</label>
                  <button
                    onClick={generatePayload}
                    style={{
                      padding: '0.3rem 0.6rem',
                      borderRadius: '6px',
                      fontSize: '0.75rem',
                      fontWeight: 500,
                      cursor: 'pointer',
                      background: 'rgba(0,191,255,0.1)',
                      border: '1px solid rgba(0,191,255,0.3)',
                      color: '#00bfff',
                    }}
                  >
                    Generate Payload
                  </button>
                </div>
                <textarea
                  value={payload}
                  onChange={(e) => {
                    setPayload(e.target.value);
                    validatePayload(e.target.value);
                  }}
                  style={{
                    width: '100%',
                    height: '180px',
                    padding: '0.75rem',
                    borderRadius: '8px',
                    background: 'rgba(0,0,0,0.4)',
                    border: payloadError ? '1px solid #ff4d6d' : '1px solid rgba(255,255,255,0.1)',
                    color: '#f2f2ff',
                    fontFamily: 'monospace',
                    fontSize: '0.85rem',
                    resize: 'vertical',
                  }}
                />
                {payloadError && (
                  <div style={{ fontSize: '0.75rem', color: '#ff4d6d', marginTop: '0.25rem' }}>
                    {payloadError}
                  </div>
                )}
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', gap: '0.75rem' }}>
                <button
                  onClick={executeTrigger}
                  disabled={executing || !!payloadError}
                  style={{
                    flex: 1,
                    padding: '0.75rem',
                    borderRadius: '8px',
                    fontSize: '0.9rem',
                    fontWeight: 600,
                    cursor: executing || payloadError ? 'not-allowed' : 'pointer',
                    background: executing ? 'rgba(255,186,10,0.2)' : 'rgba(0,255,65,0.2)',
                    border: executing ? '1px solid #ffba0a' : '1px solid #00ff41',
                    color: executing ? '#ffba0a' : '#00ff41',
                    opacity: payloadError ? 0.5 : 1,
                  }}
                >
                  {executing ? '⏳ Executing...' : '▶ Trigger Now'}
                </button>
                <button
                  onClick={() => setShowCurl(!showCurl)}
                  style={{
                    padding: '0.75rem 1rem',
                    borderRadius: '8px',
                    fontSize: '0.9rem',
                    fontWeight: 500,
                    cursor: 'pointer',
                    background: showCurl ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: '#f2f2ff',
                  }}
                >
                  {showCurl ? 'Hide' : 'Show'} curl
                </button>
              </div>

              {/* Curl Command */}
              {showCurl && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <label style={{ fontSize: '0.8rem', color: '#9a9ab5' }}>curl command</label>
                    <button
                      onClick={() => copyToClipboard(getCurlCommand())}
                      style={{
                        padding: '0.3rem 0.6rem',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: 500,
                        cursor: 'pointer',
                        background: 'rgba(255,255,255,0.05)',
                        border: '1px solid rgba(255,255,255,0.1)',
                        color: '#9a9ab5',
                      }}
                    >
                      Copy
                    </button>
                  </div>
                  <pre
                    style={{
                      padding: '0.75rem',
                      borderRadius: '8px',
                      background: 'rgba(0,0,0,0.4)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: '#00ff41',
                      fontFamily: 'monospace',
                      fontSize: '0.75rem',
                      overflow: 'auto',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-all',
                    }}
                  >
                    {getCurlCommand()}
                  </pre>
                </div>
              )}

              {/* Execution Result */}
              {result && (
                <div
                  style={{
                    padding: '1rem',
                    borderRadius: '8px',
                    background: result.success ? 'rgba(0,255,65,0.05)' : 'rgba(255,77,109,0.05)',
                    border: result.success ? '1px solid rgba(0,255,65,0.3)' : '1px solid rgba(255,77,109,0.3)',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      marginBottom: '0.5rem',
                    }}
                  >
                    <span style={{ fontSize: '1.2rem' }}>{result.success ? '✅' : '❌'}</span>
                    <span style={{ fontWeight: 600, color: result.success ? '#00ff41' : '#ff4d6d' }}>
                      {result.success ? 'Triggered Successfully' : 'Trigger Failed'}
                    </span>
                  </div>

                  {result.runId && (
                    <div style={{ fontSize: '0.8rem', color: '#9a9ab5', marginBottom: '0.5rem' }}>
                      Run ID: <code style={{ color: '#00bfff' }}>{result.runId}</code>
                    </div>
                  )}

                  {result.totalDurationMs && (
                    <div style={{ fontSize: '0.8rem', color: '#9a9ab5', marginBottom: '0.5rem' }}>
                      Duration: {result.totalDurationMs}ms
                    </div>
                  )}

                  {result.error && (
                    <div style={{ fontSize: '0.8rem', color: '#ff4d6d', marginTop: '0.5rem' }}>
                      Error: {result.error}
                    </div>
                  )}

                  {result.stepResults && result.stepResults.length > 0 && (
                    <div style={{ marginTop: '0.75rem' }}>
                      <div style={{ fontSize: '0.75rem', color: '#9a9ab5', marginBottom: '0.5rem' }}>
                        Step Results:
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        {result.stepResults.map((sr, i) => (
                          <div
                            key={sr.stepId}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '0.5rem',
                              fontSize: '0.8rem',
                            }}
                          >
                            <span>
                              {sr.status === 'success' ? '✓' : sr.status === 'failed' ? '✕' : '○'}
                            </span>
                            <span style={{ color: '#f2f2ff' }}>
                              {i + 1}. {sr.stepName}
                            </span>
                            <span style={{ color: '#9a9ab5' }}>{sr.durationMs}ms</span>
                            {sr.error && (
                              <span style={{ color: '#ff4d6d', fontSize: '0.7rem' }}>
                                ({sr.error})
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {result.runId && (
                    <button
                      onClick={() => router.push(`/monitoring?runId=${result.runId}`)}
                      style={{
                        marginTop: '0.75rem',
                        padding: '0.5rem 0.75rem',
                        borderRadius: '6px',
                        fontSize: '0.8rem',
                        fontWeight: 500,
                        cursor: 'pointer',
                        background: 'rgba(0,191,255,0.1)',
                        border: '1px solid rgba(0,191,255,0.3)',
                        color: '#00bfff',
                      }}
                    >
                      View in Monitoring →
                    </button>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
