'use client';

import { useEffect, useState, useMemo, useCallback, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useNavigationStore, useAgentStore, useAlertStore } from '@/lib/store';
import { getProphecyRuns } from '@/lib/api';
import { ProphecyRun } from '@/lib/types/monitoring';
import { apiRequest } from '@/lib/api/client';

interface RunDetails {
  id: string;
  prophecyId: string;
  prophecyName: string;
  environmentName: string;
  status: string;
  trigger: string;
  isTestRun: boolean;
  startedAt: string;
  completedAt: string | null;
  durationMs: number | null;
  error: string | null;
  stepsCompleted: number;
  stepsTotal: number;
  steps: Array<{
    id: string;
    name: string;
    order: number;
    status: string;
    durationMs: number | null;
    error: string | null;
    logs: Array<{ level: string; message: string; timestamp: string }>;
    outputData: unknown;
  }>;
}

interface FilterOption {
  value: string;
  label: string;
}

function MonitoringPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setCurrentView, setBreadcrumbs } = useNavigationStore();
  const { setMode, setContextChips, setPendingMessage } = useAgentStore();
  const { alerts: storedAlerts, acknowledgeAlert, acknowledgeAll, unacknowledgedCount } = useAlertStore();
  const [runs, setRuns] = useState<ProphecyRun[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [runDetails, setRunDetails] = useState<RunDetails | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState(false);
  const [activeTab, setActiveTab] = useState<'runs' | 'alerts'>('runs');
  const [serverUnacknowledgedCount, setServerUnacknowledgedCount] = useState(0);

  // Fetch unacknowledged count from server
  const fetchUnacknowledgedCount = async () => {
    try {
      const response = await fetch('/api/runs/acknowledge');
      if (response.ok) {
        const data = await response.json();
        setServerUnacknowledgedCount(data.unacknowledgedCount || 0);
      }
    } catch (error) {
      console.error('Failed to fetch unacknowledged count:', error);
    }
  };

  // Handle marking all as read - persists to server
  const handleMarkAllAsRead = async () => {
    try {
      const response = await fetch('/api/runs/acknowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ acknowledgeAll: true }),
      });
      if (response.ok) {
        // Update local state as well for immediate feedback
        acknowledgeAll();
        setServerUnacknowledgedCount(0);
      }
    } catch (error) {
      console.error('Failed to mark all as read:', error);
    }
  };

  // Filter states
  const [environmentFilter, setEnvironmentFilter] = useState<string>('all');
  const [prophecyFilter, setProphecyFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  // Extract unique filter options from runs
  const filterOptions = useMemo(() => {
    const environments: FilterOption[] = [{ value: 'all', label: 'All Environments' }];
    const prophecies: FilterOption[] = [{ value: 'all', label: 'All Prophecies' }];
    const statuses: FilterOption[] = [
      { value: 'all', label: 'All Statuses' },
      { value: 'success', label: 'Success' },
      { value: 'failed', label: 'Failed' },
      { value: 'running', label: 'Running' },
    ];

    const envSet = new Set<string>();
    const prophecySet = new Set<string>();

    runs.forEach((run) => {
      if (run.environmentName && !envSet.has(run.environmentName)) {
        envSet.add(run.environmentName);
        environments.push({ value: run.environmentName, label: run.environmentName });
      }
      if (run.prophecyName && !prophecySet.has(run.prophecyId)) {
        prophecySet.add(run.prophecyId);
        prophecies.push({ value: run.prophecyId, label: run.prophecyName });
      }
    });

    return { environments, prophecies, statuses };
  }, [runs]);

  // Apply filters to runs
  const filteredRuns = useMemo(() => {
    return runs.filter((run) => {
      if (environmentFilter !== 'all' && run.environmentName !== environmentFilter) return false;
      if (prophecyFilter !== 'all' && run.prophecyId !== prophecyFilter) return false;
      if (statusFilter !== 'all' && run.status !== statusFilter) return false;
      return true;
    });
  }, [runs, environmentFilter, prophecyFilter, statusFilter]);

  // Filter failed runs as alerts (ignore status filter, but apply other filters)
  const alerts = useMemo(() => {
    return runs.filter((run) => {
      // Must be a failed run
      if (run.status !== 'failed') return false;
      // Apply environment and prophecy filters (but NOT status filter)
      if (environmentFilter !== 'all' && run.environmentName !== environmentFilter) return false;
      if (prophecyFilter !== 'all' && run.prophecyId !== prophecyFilter) return false;
      return true;
    });
  }, [runs, environmentFilter, prophecyFilter]);

  // Check if any filters are active
  const hasActiveFilters = environmentFilter !== 'all' || prophecyFilter !== 'all' || statusFilter !== 'all';

  const clearFilters = () => {
    setEnvironmentFilter('all');
    setProphecyFilter('all');
    setStatusFilter('all');
  };

  useEffect(() => {
    setCurrentView('monitoring');
    setBreadcrumbs([{ label: 'Monitoring' }]);

    getProphecyRuns()
      .then(setRuns)
      .catch((error) => console.error('Failed to load runs:', error))
      .finally(() => setIsLoading(false));
    
    // Fetch server-side unacknowledged count (persists across logins)
    fetchUnacknowledgedCount();
  }, [setCurrentView, setBreadcrumbs]);

  const handleRunClick = useCallback(async (runId: string) => {
    setSelectedRunId(runId);
    setIsLoadingDetails(true);
    
    // Mark the alert as acknowledged/read - both locally and on server
    acknowledgeAlert(runId);
    try {
      await fetch('/api/runs/acknowledge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ runIds: [runId] }),
      });
      // Refresh count
      fetchUnacknowledgedCount();
    } catch (error) {
      // Don't block UI if acknowledge fails
    }
    
    try {
      const details = await apiRequest<RunDetails>(`/api/runs/${runId}`);
      setRunDetails(details);
    } catch (error) {
      console.error('Failed to load run details:', error);
    } finally {
      setIsLoadingDetails(false);
    }
  }, [acknowledgeAlert, fetchUnacknowledgedCount]);

  // Auto-open run details if runId is in query params (e.g., from notification click)
  useEffect(() => {
    const runIdFromQuery = searchParams.get('runId');
    if (runIdFromQuery && !selectedRunId && !isLoading && runs.length > 0) {
      // Open the run details
      handleRunClick(runIdFromQuery);
      // Clean up the query param from URL
      router.replace('/monitoring');
    }
  }, [searchParams, runs, isLoading, selectedRunId, router, handleRunClick]);
  
  // Check if an alert is unread (unacknowledged)
  const isAlertUnread = (runId: string) => {
    const alert = storedAlerts.find(a => a.runId === runId || a.id === runId);
    return alert && !alert.acknowledged;
  };

  const closeSlideOver = () => {
    setSelectedRunId(null);
    setRunDetails(null);
  };

  // Check if run has any issues (errors or warnings)
  const getRunIssues = (details: RunDetails | null) => {
    if (!details) return { hasErrors: false, hasWarnings: false, errorSteps: [], warningSteps: [] };
    
    const errorSteps = details.steps.filter(s => s.status === 'failed' || s.error);
    const warningSteps = details.steps.filter(s => 
      s.logs.some(log => log.level === 'warn' || log.level === 'warning')
    );
    
    return {
      hasErrors: details.status === 'failed' || errorSteps.length > 0 || !!details.error,
      hasWarnings: warningSteps.length > 0,
      errorSteps,
      warningSteps,
    };
  };

  // Handle "Get AI Help" - sends context to agent and navigates to builder
  const handleGetAIHelp = () => {
    if (!runDetails) return;
    
    const issues = getRunIssues(runDetails);
    
    // Collect error logs from failed steps
    const allErrorLogs: string[] = [];
    issues.errorSteps.forEach((step) => {
      if (step.error) {
        allErrorLogs.push(`Step ${step.order + 1} (${step.name}): ${step.error}`);
      }
      step.logs.filter(l => l.level === 'error').forEach(log => {
        allErrorLogs.push(`Step ${step.order + 1}: ${log.message}`);
      });
    });
    
    // Build context chips
    const now = new Date();
    const chips: Parameters<typeof setContextChips>[0] = [
      {
        type: 'prophecy',
        label: runDetails.prophecyName,
        addedAt: now,
        data: {
          prophecyId: runDetails.prophecyId,
          prophecyName: runDetails.prophecyName,
        },
      },
      {
        type: 'run',
        label: `Run: ${runDetails.status}`,
        addedAt: now,
        data: {
          runId: runDetails.id,
          status: runDetails.status,
          environment: runDetails.environmentName,
        },
      },
    ];
    
    // Add error chip if there are errors
    if (issues.hasErrors) {
      chips.push({
        type: 'error',
        label: runDetails.error?.slice(0, 40) || `${issues.errorSteps.length} step(s) failed`,
        addedAt: now,
        data: {
          errorMessage: runDetails.error || `${issues.errorSteps.length} step(s) failed`,
          errorType: 'unknown',
          logs: allErrorLogs.slice(0, 10),
        },
      });
    }
    
    // Set pending message first (clears any old context)
    setPendingMessage('Help me troubleshoot this failed run.');
    
    // Then set the new context chips for this troubleshooting session
    setContextChips(chips);
    
    // Open agent panel
    setMode('agent');
    
    // Navigate to the prophecy builder
    router.push(`/prophecies/${runDetails.prophecyId}`);
  };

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
      <div style={{ marginBottom: '1.5rem' }}>
        <p
          style={{
            fontSize: '0.8rem',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            color: '#9a9ab5',
            marginBottom: '0.5rem',
          }}
        >
          Monitoring
        </p>
        <h1
          style={{
            fontSize: '1.8rem',
            fontWeight: 600,
            color: '#f2f2ff',
            marginTop: '0.25rem',
          }}
        >
          Track execution history and performance
        </h1>
      </div>

      {/* Filters */}
      <div
        style={{
          display: 'flex',
          gap: '0.75rem',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        <FilterSelect
          value={environmentFilter}
          onChange={setEnvironmentFilter}
          options={filterOptions.environments}
          icon="🌍"
        />
        <FilterSelect
          value={prophecyFilter}
          onChange={setProphecyFilter}
          options={filterOptions.prophecies}
          icon="🔮"
        />
        <FilterSelect
          value={statusFilter}
          onChange={setStatusFilter}
          options={filterOptions.statuses}
          icon="📊"
        />
        {hasActiveFilters && (
          <button
            onClick={clearFilters}
            style={{
              padding: '0.5rem 0.75rem',
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: '8px',
              color: '#9a9ab5',
              fontSize: '0.85rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            ✕ Clear filters
          </button>
        )}
        {hasActiveFilters && (
          <span style={{ color: '#9a9ab5', fontSize: '0.85rem', marginLeft: '0.5rem' }}>
            Showing {filteredRuns.length} of {runs.length} runs
          </span>
        )}
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', alignItems: 'center' }}>
        <button
          onClick={() => setActiveTab('runs')}
          style={{
            padding: '0.75rem 1.5rem',
            background: activeTab === 'runs' ? '#00ff41' : 'rgba(255,255,255,0.05)',
            color: activeTab === 'runs' ? '#050505' : '#f2f2ff',
            border: 'none',
            borderRadius: '8px',
            cursor: 'pointer',
            fontWeight: activeTab === 'runs' ? 600 : 400,
            fontSize: '0.9rem',
          }}
        >
          All Runs ({filteredRuns.length})
        </button>
        <button
          onClick={() => setActiveTab('alerts')}
          style={{
            padding: '0.75rem 1.5rem',
            background: activeTab === 'alerts' 
              ? serverUnacknowledgedCount > 0 ? '#ff4444' : '#00ff41'
              : serverUnacknowledgedCount > 0 ? 'rgba(255,68,68,0.1)' : 'rgba(255,255,255,0.05)',
            // Use dark text on green (poor contrast with white), white on red is fine
            color: activeTab === 'alerts' 
              ? serverUnacknowledgedCount > 0 ? '#fff' : '#0a0a0a'
              : serverUnacknowledgedCount > 0 ? '#ff4444' : '#f2f2ff',
            border: activeTab === 'alerts' ? 'none' : serverUnacknowledgedCount > 0 ? '1px solid rgba(255,68,68,0.3)' : 'none',
            borderRadius: '8px',
            cursor: 'pointer',
            fontWeight: activeTab === 'alerts' ? 600 : 400,
            fontSize: '0.9rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          {serverUnacknowledgedCount > 0 && <span>⚠️</span>}
          Alerts ({alerts.length})
          {serverUnacknowledgedCount > 0 && serverUnacknowledgedCount < alerts.length && (
            <span style={{
              background: 'rgba(255,255,255,0.2)',
              padding: '0.1rem 0.4rem',
              borderRadius: '4px',
              fontSize: '0.75rem',
            }}>
              {serverUnacknowledgedCount} new
            </span>
          )}
        </button>
        
        {/* Mark all as read button */}
        {activeTab === 'alerts' && serverUnacknowledgedCount > 0 && (
          <button
            onClick={handleMarkAllAsRead}
            style={{
              marginLeft: 'auto',
              padding: '0.5rem 1rem',
              background: 'rgba(255,255,255,0.05)',
              border: '1px solid rgba(255,255,255,0.15)',
              borderRadius: '8px',
              color: '#9a9ab5',
              fontSize: '0.85rem',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            ✓ Mark all as read
          </button>
        )}
      </div>

      {/* Main Content */}
      <div
        style={{
          background: 'rgba(10,10,16,0.95)',
          border: activeTab === 'alerts' && serverUnacknowledgedCount > 0 
            ? '1px solid rgba(255,68,68,0.3)' 
            : '1px solid rgba(255,255,255,0.1)',
          borderRadius: '12px',
          padding: '1.5rem',
        }}
      >
        <h2
          style={{
            fontSize: '1.25rem',
            fontWeight: 600,
            color: activeTab === 'alerts' && serverUnacknowledgedCount > 0 ? '#ff4444' : '#f2f2ff',
            marginBottom: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
          }}
        >
          {activeTab === 'alerts' && serverUnacknowledgedCount > 0 && <span>⚠️</span>}
          {activeTab === 'runs' ? 'Recent Runs' : 'Failed Runs (Alerts)'}
          {activeTab === 'alerts' && serverUnacknowledgedCount > 0 && (
            <span style={{ fontSize: '0.9rem', fontWeight: 400, color: '#ff6b6b' }}>
              — {serverUnacknowledgedCount} unread
            </span>
          )}
        </h2>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          {(activeTab === 'runs' ? filteredRuns : alerts).length > 0 ? (
            (activeTab === 'runs' ? filteredRuns : alerts).map((run) => {
              const isUnread = activeTab === 'alerts' && isAlertUnread(run.id);
              return (
              <div
                key={run.id}
                onClick={() => handleRunClick(run.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '1rem',
                  background: selectedRunId === run.id 
                    ? 'rgba(0,255,65,0.1)' 
                    : isUnread 
                    ? 'rgba(255,68,68,0.08)'
                    : 'rgba(0,0,0,0.3)',
                  borderRadius: '8px',
                  border: selectedRunId === run.id 
                    ? '1px solid rgba(0,255,65,0.3)' 
                    : isUnread
                    ? '1px solid rgba(255,68,68,0.25)'
                    : '1px solid rgba(255,255,255,0.05)',
                  transition: 'all 0.2s ease',
                  cursor: 'pointer',
                  position: 'relative',
                }}
                onMouseEnter={(e) => {
                  if (selectedRunId !== run.id) {
                    e.currentTarget.style.background = isUnread ? 'rgba(255,68,68,0.15)' : 'rgba(0,255,65,0.08)';
                    e.currentTarget.style.borderColor = isUnread ? 'rgba(255,68,68,0.4)' : 'rgba(0,255,65,0.2)';
                    e.currentTarget.style.transform = 'translateX(4px)';
                  }
                }}
                onMouseLeave={(e) => {
                  if (selectedRunId !== run.id) {
                    e.currentTarget.style.background = isUnread ? 'rgba(255,68,68,0.08)' : 'rgba(0,0,0,0.3)';
                    e.currentTarget.style.borderColor = isUnread ? 'rgba(255,68,68,0.25)' : 'rgba(255,255,255,0.05)';
                    e.currentTarget.style.transform = 'translateX(0)';
                  }
                }}
              >
                {/* Unread indicator dot */}
                {isUnread && (
                  <div
                    style={{
                      position: 'absolute',
                      left: '-4px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      width: '8px',
                      height: '8px',
                      borderRadius: '50%',
                      background: '#ff4444',
                      boxShadow: '0 0 8px rgba(255,68,68,0.6)',
                    }}
                  />
                )}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      marginBottom: '0.5rem',
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        padding: '0.25rem 0.6rem',
                        borderRadius: '6px',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        background:
                          run.status === 'success'
                            ? 'rgba(0,247,160,0.15)'
                            : run.status === 'running'
                            ? 'rgba(0,191,255,0.15)'
                            : 'rgba(255,68,68,0.15)',
                        color: 
                          run.status === 'success' 
                            ? '#00f7a0' 
                            : run.status === 'running'
                            ? '#00bfff'
                            : '#ff4444',
                        textTransform: 'capitalize',
                      }}
                    >
                      {run.status}
                    </span>
                    <h3
                      style={{
                        fontSize: '0.95rem',
                        fontWeight: 500,
                        color: '#f2f2ff',
                      }}
                    >
                      {run.prophecyName}
                    </h3>
                  </div>
                  {run.error && (
                    <p
                      style={{
                        fontSize: '0.85rem',
                        color: '#ff4444',
                        marginTop: '0.25rem',
                      }}
                    >
                      {run.error}
                    </p>
                  )}
                </div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '1.5rem',
                    fontSize: '0.85rem',
                    color: '#9a9ab5',
                  }}
                >
                  <span>{run.duration}</span>
                  <span>{formatTimestamp(run.timestamp)}</span>
                  <span style={{ color: '#00ff41' }}>→</span>
                </div>
              </div>
              );
            })
          ) : (
            <div
              style={{
                padding: '2rem',
                textAlign: 'center',
                color: '#9a9ab5',
              }}
            >
              <p>
                {activeTab === 'runs' 
                  ? 'No execution runs yet. Run a prophecy to see execution history here.'
                  : '🎉 No failed runs! All prophecies are running smoothly.'}
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Slide-over Panel */}
      {selectedRunId && (
        <>
          {/* Backdrop */}
          <div
            onClick={closeSlideOver}
            style={{
              position: 'fixed',
              top: '64px', // Below GlobalNav
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0,0,0,0.5)',
              zIndex: 40,
            }}
          />
          
          {/* Panel */}
          <div
            style={{
              position: 'fixed',
              right: 0,
              top: '64px', // Below GlobalNav
              bottom: 0,
              width: '500px',
              maxWidth: '100vw',
              background: '#0a0a0f',
              borderLeft: '1px solid rgba(255,255,255,0.1)',
              zIndex: 50,
              display: 'flex',
              flexDirection: 'column',
              animation: 'slideIn 0.2s ease-out',
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: '1.5rem',
                borderBottom: '1px solid rgba(255,255,255,0.1)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#f2f2ff' }}>
                Run Details
              </h2>
              <button
                onClick={closeSlideOver}
                style={{
                  background: 'rgba(255,255,255,0.08)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  color: '#f2f2ff',
                  padding: '0.5rem',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  fontSize: '1rem',
                }}
              >
                ✕
              </button>
            </div>

            {/* Content */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem' }}>
              {isLoadingDetails ? (
                <div style={{ textAlign: 'center', color: '#9a9ab5', padding: '2rem' }}>
                  Loading...
                </div>
              ) : runDetails ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                  {/* Summary */}
                  <div
                    style={{
                      background: 'rgba(0,0,0,0.3)',
                      borderRadius: '8px',
                      padding: '1rem',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1rem' }}>
                      <span
                        style={{
                          padding: '0.25rem 0.6rem',
                          borderRadius: '6px',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          background:
                            runDetails.status === 'success'
                              ? 'rgba(0,247,160,0.15)'
                              : 'rgba(255,68,68,0.15)',
                          color: runDetails.status === 'success' ? '#00f7a0' : '#ff4444',
                          textTransform: 'capitalize',
                        }}
                      >
                        {runDetails.status}
                      </span>
                      <span style={{ color: '#f2f2ff', fontWeight: 500 }}>
                        {runDetails.prophecyName}
                      </span>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.85rem' }}>
                      <div>
                        <span style={{ color: '#9a9ab5' }}>Environment:</span>
                        <span style={{ color: '#f2f2ff', marginLeft: '0.5rem' }}>{runDetails.environmentName}</span>
                      </div>
                      <div>
                        <span style={{ color: '#9a9ab5' }}>Trigger:</span>
                        <span style={{ color: '#f2f2ff', marginLeft: '0.5rem', textTransform: 'capitalize' }}>
                          {runDetails.trigger}
                          {runDetails.isTestRun && ' (Test)'}
                        </span>
                      </div>
                      <div>
                        <span style={{ color: '#9a9ab5' }}>Duration:</span>
                        <span style={{ color: '#f2f2ff', marginLeft: '0.5rem' }}>
                          {runDetails.durationMs ? `${(runDetails.durationMs / 1000).toFixed(2)}s` : '-'}
                        </span>
                      </div>
                      <div>
                        <span style={{ color: '#9a9ab5' }}>Steps:</span>
                        <span style={{ color: '#f2f2ff', marginLeft: '0.5rem' }}>
                          {runDetails.stepsCompleted}/{runDetails.stepsTotal}
                        </span>
                      </div>
                    </div>
                    {runDetails.error && (
                      <div style={{ marginTop: '1rem', padding: '0.75rem', background: 'rgba(255,68,68,0.1)', borderRadius: '6px', border: '1px solid rgba(255,68,68,0.2)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
                          <p style={{ color: '#ff4444', fontSize: '0.85rem', flex: 1 }}>{runDetails.error}</p>
                          <CopyButton 
                            text={`Run Error: ${runDetails.error}\nProphecy: ${runDetails.prophecyName}\nEnvironment: ${runDetails.environmentName || 'Default'}\nStatus: ${runDetails.status}\nSteps: ${runDetails.stepsCompleted}/${runDetails.stepsTotal}`}
                            small
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Retry Button - shows for failed runs */}
                  {runDetails.status === 'failed' && !runDetails.isTestRun && (
                    <button
                      onClick={async () => {
                        if (!runDetails) return;
                        try {
                          const response = await fetch(`/api/runs/${runDetails.id}/retry`, {
                            method: 'POST',
                          });
                          if (!response.ok) {
                            const error = await response.json();
                            throw new Error(error.error || 'Failed to retry');
                          }
                          const result = await response.json();
                          // Close panel and refresh runs
                          setSelectedRunId(null);
                          setRunDetails(null);
                          // Reload runs to show the new one
                          const updatedRuns = await getProphecyRuns();
                          setRuns(updatedRuns);
                          // Select the new run
                          if (result.newRunId) {
                            setSelectedRunId(result.newRunId);
                          }
                        } catch (error) {
                          console.error('Retry failed:', error);
                          alert(error instanceof Error ? error.message : 'Failed to retry run');
                        }
                      }}
                      style={{
                        width: '100%',
                        padding: '0.875rem 1rem',
                        background: 'linear-gradient(135deg, rgba(0,255,65,0.15), rgba(0,200,80,0.15))',
                        border: '1px solid rgba(0,255,65,0.4)',
                        borderRadius: '10px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.5rem',
                        color: '#00ff41',
                        fontWeight: 600,
                        fontSize: '0.9rem',
                        transition: 'all 0.2s ease',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.background = 'linear-gradient(135deg, rgba(0,255,65,0.25), rgba(0,200,80,0.25))';
                        e.currentTarget.style.transform = 'translateY(-1px)';
                        e.currentTarget.style.boxShadow = '0 4px 15px rgba(0,255,65,0.2)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.background = 'linear-gradient(135deg, rgba(0,255,65,0.15), rgba(0,200,80,0.15))';
                        e.currentTarget.style.transform = 'translateY(0)';
                        e.currentTarget.style.boxShadow = 'none';
                      }}
                    >
                      <span>🔄</span>
                      <span>Retry This Run</span>
                    </button>
                  )}

                  {/* Action Buttons - shows when there are errors or warnings */}
                  {(() => {
                    const issues = getRunIssues(runDetails);
                    if (!issues.hasErrors && !issues.hasWarnings) return null;
                    
                    // Build full error details for copying
                    const buildErrorDetails = () => {
                      const lines = [
                        `Prophecy: ${runDetails.prophecyName}`,
                        `Run ID: ${runDetails.id}`,
                        `Environment: ${runDetails.environmentName || 'Default'}`,
                        `Status: ${runDetails.status}`,
                        `Steps Completed: ${runDetails.stepsCompleted}/${runDetails.stepsTotal}`,
                        `Started: ${new Date(runDetails.startedAt).toLocaleString()}`,
                        runDetails.completedAt ? `Completed: ${new Date(runDetails.completedAt).toLocaleString()}` : '',
                        '',
                      ];
                      
                      if (runDetails.error) {
                        lines.push('--- Run Error ---', runDetails.error, '');
                      }
                      
                      lines.push('--- Step Details ---');
                      runDetails.steps.forEach((step, i) => {
                        lines.push(`\nStep ${i + 1}: ${step.name} (${step.status})`);
                        if (step.error) {
                          lines.push(`  Error: ${step.error}`);
                        }
                        if (step.logs.length > 0) {
                          step.logs.forEach(log => {
                            lines.push(`  [${log.level.toUpperCase()}] ${log.message}`);
                          });
                        }
                      });
                      
                      return lines.filter(Boolean).join('\n');
                    };
                    
                    return (
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        {/* Copy All Details Button */}
                        <CopyButton text={buildErrorDetails()} label="Copy All Details" />
                        
                        {/* Get AI Help Button */}
                        <button
                          onClick={handleGetAIHelp}
                          style={{
                            flex: 1,
                            padding: '1rem',
                            background: issues.hasErrors 
                              ? 'linear-gradient(135deg, rgba(255,68,68,0.2), rgba(255,120,68,0.2))'
                              : 'linear-gradient(135deg, rgba(255,186,10,0.2), rgba(255,220,100,0.2))',
                            border: issues.hasErrors 
                              ? '1px solid rgba(255,68,68,0.4)'
                              : '1px solid rgba(255,186,10,0.4)',
                            borderRadius: '10px',
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            gap: '0.75rem',
                            transition: 'all 0.2s ease',
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.transform = 'translateY(-1px)';
                            e.currentTarget.style.boxShadow = issues.hasErrors
                              ? '0 4px 20px rgba(255,68,68,0.3)'
                              : '0 4px 20px rgba(255,186,10,0.3)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.transform = 'translateY(0)';
                            e.currentTarget.style.boxShadow = 'none';
                          }}
                        >
                          <span style={{ fontSize: '1.25rem' }}>🤖</span>
                          <div style={{ textAlign: 'left' }}>
                            <div style={{ 
                              color: issues.hasErrors ? '#ff6b6b' : '#ffba0a', 
                              fontWeight: 600,
                              fontSize: '0.95rem',
                            }}>
                              Get AI Help
                            </div>
                            <div style={{ 
                              color: issues.hasErrors ? 'rgba(255,107,107,0.8)' : 'rgba(255,186,10,0.8)',
                              fontSize: '0.8rem',
                            }}>
                              {issues.hasErrors 
                                ? `Troubleshoot ${issues.errorSteps.length} failed step${issues.errorSteps.length !== 1 ? 's' : ''}`
                                : `Review ${issues.warningSteps.length} warning${issues.warningSteps.length !== 1 ? 's' : ''}`
                              }
                            </div>
                          </div>
                          <span style={{ 
                            color: issues.hasErrors ? '#ff6b6b' : '#ffba0a',
                            fontSize: '1.2rem',
                          }}>→</span>
                        </button>
                      </div>
                    );
                  })()}

                  {/* Steps */}
                  <div>
                    <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#f2f2ff', marginBottom: '0.75rem' }}>
                      Step Execution
                    </h3>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                      {runDetails.steps.map((step, index) => (
                        <StepCard key={step.id} step={step} index={index} />
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                <div style={{ textAlign: 'center', color: '#9a9ab5', padding: '2rem' }}>
                  Failed to load details
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <style>{`
        @keyframes slideIn {
          from { transform: translateX(100%); }
          to { transform: translateX(0); }
        }
      `}</style>
    </div>
  );
}

type StepItem = RunDetails['steps'][0];

function StepCard({ step, index }: { step: StepItem; index: number }) {
  const [isExpanded, setIsExpanded] = useState(false);
  
  // Extract logs with proper typing
  const logs = step.logs;

  return (
    <div
      style={{
        background: 'rgba(0,0,0,0.3)',
        borderRadius: '8px',
        border: '1px solid rgba(255,255,255,0.05)',
        overflow: 'hidden',
      }}
    >
      {/* Step Header */}
      <div
        onClick={() => setIsExpanded(!isExpanded)}
        style={{
          padding: '0.75rem 1rem',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span
            style={{
              width: '24px',
              height: '24px',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '0.75rem',
              fontWeight: 600,
              background:
                step.status === 'success'
                  ? 'rgba(0,247,160,0.2)'
                  : step.status === 'failed'
                  ? 'rgba(255,68,68,0.2)'
                  : 'rgba(255,255,255,0.1)',
              color:
                step.status === 'success'
                  ? '#00f7a0'
                  : step.status === 'failed'
                  ? '#ff4444'
                  : '#9a9ab5',
            }}
          >
            {step.status === 'success' ? '✓' : step.status === 'failed' ? '✕' : index + 1}
          </span>
          <span style={{ color: '#f2f2ff', fontSize: '0.9rem' }}>{step.name}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span style={{ color: '#9a9ab5', fontSize: '0.8rem' }}>
            {step.durationMs ? `${(step.durationMs / 1000).toFixed(2)}s` : '-'}
          </span>
          <span style={{ color: '#9a9ab5', transition: 'transform 0.2s', transform: isExpanded ? 'rotate(180deg)' : 'rotate(0)' }}>
            ▼
          </span>
        </div>
      </div>

      {/* Expanded Content */}
      {isExpanded && (
        <div
          style={{
            borderTop: '1px solid rgba(255,255,255,0.05)',
            padding: '1rem',
          }}
        >
          {step.error ? (
            <div style={{ marginBottom: '1rem', padding: '0.75rem', background: 'rgba(255,68,68,0.1)', borderRadius: '6px' }}>
              <p style={{ color: '#ff4444', fontSize: '0.85rem', fontFamily: 'monospace' }}>{step.error}</p>
            </div>
          ) : null}

          {/* Logs */}
          {logs.length > 0 ? (
            <div style={{ marginBottom: '1rem' }}>
              <h4 style={{ fontSize: '0.8rem', color: '#9a9ab5', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Logs
              </h4>
              <div
                style={{
                  background: '#0a0a0f',
                  borderRadius: '6px',
                  padding: '0.75rem',
                  fontFamily: 'monospace',
                  fontSize: '0.8rem',
                  maxHeight: '200px',
                  overflowY: 'auto',
                }}
              >
                {logs.map((log, i) => (
                  <div
                    key={i}
                    style={{
                      color:
                        log.level === 'error'
                          ? '#ff4444'
                          : log.level === 'warn'
                          ? '#ffba0a'
                          : '#c8c8d0',
                      marginBottom: '0.25rem',
                    }}
                  >
                    <span style={{ color: '#9a9ab5', marginRight: '0.5rem' }}>[{log.level}]</span>
                    {log.message}
                  </div>
                ))}
              </div>
            </div>
          ) : null}

          {/* Output */}
          {step.outputData != null ? (
            <div>
              <h4 style={{ fontSize: '0.8rem', color: '#9a9ab5', marginBottom: '0.5rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Output
              </h4>
              <pre
                style={{
                  background: '#0a0a0f',
                  borderRadius: '6px',
                  padding: '0.75rem',
                  fontFamily: 'monospace',
                  fontSize: '0.75rem',
                  color: '#00f7a0',
                  overflowX: 'auto',
                  margin: 0,
                }}
              >
                {JSON.stringify(step.outputData, null, 2)}
              </pre>
            </div>
          ) : null}

          {logs.length === 0 && step.outputData == null && !step.error ? (
            <p style={{ color: '#9a9ab5', fontSize: '0.85rem' }}>No logs or output for this step</p>
          ) : null}
        </div>
      )}
    </div>
  );
}

function formatTimestamp(date: Date): string {
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  
  if (minutes < 60) {
    return `${minutes}m ago`;
  } else if (hours < 24) {
    return `${hours}h ago`;
  } else {
    return date.toLocaleDateString();
  }
}

function FilterSelect({
  value,
  onChange,
  options,
  icon,
}: {
  value: string;
  onChange: (value: string) => void;
  options: FilterOption[];
  icon?: string;
}) {
  return (
    <div style={{ position: 'relative' }}>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        style={{
          appearance: 'none',
          background: value !== 'all' ? 'rgba(0,255,65,0.15)' : 'rgba(10,10,16,0.95)',
          border: value !== 'all' ? '1px solid rgba(0,255,65,0.4)' : '1px solid rgba(255,255,255,0.15)',
          borderRadius: '8px',
          padding: '0.6rem 2.5rem 0.6rem 2.25rem',
          color: value !== 'all' ? '#00ff41' : '#f2f2ff',
          fontSize: '0.85rem',
          cursor: 'pointer',
          minWidth: '160px',
        }}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} style={{ background: '#0a0a0f', color: '#f2f2ff' }}>
            {option.label}
          </option>
        ))}
      </select>
      {icon && (
        <span
          style={{
            position: 'absolute',
            left: '0.75rem',
            top: '50%',
            transform: 'translateY(-50%)',
            pointerEvents: 'none',
            fontSize: '0.9rem',
          }}
        >
          {icon}
        </span>
      )}
      <span
        style={{
          position: 'absolute',
          right: '0.75rem',
          top: '50%',
          transform: 'translateY(-50%)',
          pointerEvents: 'none',
          color: '#9a9ab5',
          fontSize: '0.7rem',
        }}
      >
        ▼
      </span>
    </div>
  );
}

// Copy button component with feedback
function CopyButton({ text, label, small }: { text: string; label?: string; small?: boolean }) {
  const [copied, setCopied] = useState(false);
  
  const handleCopy = () => {
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };
  
  if (small) {
    return (
      <button
        onClick={handleCopy}
        style={{
          background: 'rgba(255,255,255,0.1)',
          border: '1px solid rgba(255,255,255,0.2)',
          borderRadius: '4px',
          padding: '0.35rem 0.5rem',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '0.25rem',
          color: copied ? '#00ff41' : '#9a9ab5',
          fontSize: '0.7rem',
          transition: 'all 0.15s ease',
          flexShrink: 0,
        }}
        title="Copy to clipboard"
      >
        <span>{copied ? '✓' : '📋'}</span>
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>
    );
  }
  
  return (
    <button
      onClick={handleCopy}
      style={{
        padding: '1rem',
        background: 'rgba(255,255,255,0.05)',
        border: '1px solid rgba(255,255,255,0.2)',
        borderRadius: '10px',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.5rem',
        transition: 'all 0.2s ease',
        color: copied ? '#00ff41' : '#f2f2ff',
        flexShrink: 0,
      }}
      onMouseEnter={(e) => {
        if (!copied) {
          e.currentTarget.style.background = 'rgba(255,255,255,0.1)';
          e.currentTarget.style.borderColor = 'rgba(255,255,255,0.3)';
        }
      }}
      onMouseLeave={(e) => {
        if (!copied) {
          e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
          e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)';
        }
      }}
      title="Copy error details to clipboard"
    >
      <span style={{ fontSize: '1rem' }}>{copied ? '✓' : '📋'}</span>
      <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>
        {copied ? 'Copied!' : (label || 'Copy')}
      </span>
    </button>
  );
}

export default function MonitoringPage() {
  return (
    <Suspense fallback={<div style={{ padding: '2rem', color: '#9a9a9a' }}>Loading...</div>}>
      <MonitoringPageContent />
    </Suspense>
  );
}
