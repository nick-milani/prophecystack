'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import toast from 'react-hot-toast';
import { useNavigationStore, useAgentStore } from '@/lib/store';
import { getDashboardData } from '@/lib/api';
import { DashboardData, RecentAlert } from '@/lib/types/dashboard';
import { OnboardingModal } from '@/components/onboarding';

export default function DashboardPage() {
  const router = useRouter();
  const { data: session, status } = useSession();
  const { setCurrentView, setBreadcrumbs } = useNavigationStore();
  const { setMode } = useAgentStore();
  const [data, setData] = useState<DashboardData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setCurrentView('dashboard');
    setBreadcrumbs([{ label: 'Dashboard' }]);

    // Wait for session to load
    if (status === 'loading') {
      return;
    }

    // Redirect to landing page if not authenticated
    if (status === 'unauthenticated') {
      router.push('/');
      return;
    }

    // Only fetch data if authenticated
    if (status === 'authenticated' && session) {
      // First check if user needs setup (org/workspace)
      fetch('/api/user/me')
        .then(res => res.json())
        .then(userData => {
          if (userData.needsSetup) {
            // User needs to complete setup - redirect to setup page
            router.push('/setup');
            return;
          }
          // User is set up - fetch dashboard data
          return getDashboardData();
        })
        .then((dashboardData) => {
          if (dashboardData) {
            setData(dashboardData);
          }
        })
        .catch((error) => {
          console.error('Failed to load dashboard:', error);
          // If 401, redirect to landing page
          if (error.message?.includes('Unauthorized') || error.message?.includes('401')) {
            router.push('/');
          } else {
            toast.error('Failed to load dashboard data');
          }
        })
        .finally(() => setIsLoading(false));
    }
  }, [status, session, setCurrentView, setBreadcrumbs, router]);

  const handleCreateProphecy = () => {
    setMode('agent');
  };

  // Show loading while checking auth or fetching data
  if (status === 'loading' || isLoading) {
    return (
      <div className="h-[calc(100vh-4rem)] flex items-center justify-center">
        <div style={{ color: '#9a9ab5' }}>Loading...</div>
      </div>
    );
  }

  // If not authenticated, don't render (redirect will happen)
  if (status === 'unauthenticated') {
    return null;
  }

  if (!data) {
    return (
      <div className="h-[calc(100vh-4rem)] flex items-center justify-center">
        <div style={{ color: '#ff4d6d' }}>Failed to load dashboard data</div>
      </div>
    );
  }

  return (
    <>
      <OnboardingModal />
      <div 
        className="dashboard-container"
        style={{
          padding: '2rem',
          minHeight: '100%',
          boxSizing: 'border-box',
        }}
      >
        {/* Hero Section */}
      <div 
        className="dashboard-hero flex justify-between items-start"
        style={{ marginBottom: '1.5rem' }}
      >
        <div>
          <p 
            className="uppercase"
            style={{
              fontSize: '0.8rem',
              letterSpacing: '0.12em',
              color: '#9a9ab5',
              marginBottom: '0',
            }}
          >
            Today
          </p>
          <h1 
            style={{
              fontSize: '1.8rem',
              marginTop: '0.5rem',
              fontWeight: 600,
              color: '#f2f2ff',
            }}
          >
            Prophecies across your workspaces
          </h1>
        </div>
        <button
          onClick={handleCreateProphecy}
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
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(0,255,65,0.9)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = '#00ff41';
          }}
        >
          Create Prophecy
        </button>
      </div>

      {/* Metrics Grid */}
      <div 
        className="grid"
        style={{
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1rem',
          marginBottom: '1.75rem',
        }}
      >
        {/* Runs (24h) */}
        <MetricCard
          title="Runs (24h)"
          value={data.metrics.runs24h.total.toString()}
          subtitle={`${data.metrics.runs24h.successful} successful · ${data.metrics.runs24h.failed} failed`}
          onClick={() => router.push('/monitoring')}
          accentColor={data.metrics.runs24h.failed > 0 ? '#ff4d6d' : '#00ff41'}
        />

        {/* Active Prophecies */}
        <MetricCard
          title="Active Prophecies"
          value={data.metrics.propheciesActive.active.toString()}
          subtitle={`${data.metrics.propheciesActive.paused} paused · ${data.metrics.propheciesActive.total} total`}
          onClick={() => router.push('/prophecies')}
        />

        {/* Integrations */}
        <MetricCard
          title="Integrations"
          value={`${data.metrics.integrationsHealthy.healthy}/${data.metrics.integrationsHealthy.total}`}
          subtitle={data.metrics.integrationsHealthy.warning || 'All healthy'}
          onClick={() => router.push('/integrations')}
          accentColor={data.metrics.integrationsHealthy.warning ? '#ffba0a' : '#00ff41'}
        />

        {/* Success Rate */}
        <MetricCard
          title="Success Rate"
          value={`${data.metrics.successRate.rate}%`}
          subtitle={`${data.metrics.successRate.trend === 'up' ? '↑' : data.metrics.successRate.trend === 'down' ? '↓' : '→'} ${data.metrics.successRate.runsAnalyzed} runs analyzed`}
          onClick={() => router.push('/monitoring')}
          accentColor={data.metrics.successRate.rate >= 90 ? '#00ff41' : data.metrics.successRate.rate >= 70 ? '#ffba0a' : '#ff4d6d'}
        />
      </div>

      {/* Dashboard Panels */}
      <div 
        className="grid"
        style={{
          gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
          gap: '1.25rem',
        }}
      >
        {/* Upcoming Runs */}
        <div 
          style={{
            background: 'rgba(5,5,12,0.9)',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: '16px',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.8rem',
          }}
        >
          <h3 
            style={{
              fontSize: '1rem',
              fontWeight: 600,
              color: '#f2f2ff',
              margin: '0',
            }}
          >
            Scheduled Prophecies
          </h3>
          <ul style={{ listStyle: 'none', margin: '0', padding: '0' }}>
            {data.upcomingRuns.length === 0 ? (
              <li style={{ padding: '0.6rem 0', color: '#9a9ab5', fontSize: '0.9rem' }}>
                No scheduled prophecies yet
              </li>
            ) : (
              data.upcomingRuns.map((item, i) => (
                <li
                  key={i}
                  onClick={() => router.push(`/prophecies/${item.prophecyId}`)}
                  style={{
                    padding: '0.6rem 0.5rem',
                    marginLeft: '-0.5rem',
                    marginRight: '-0.5rem',
                    borderBottom: i < data.upcomingRuns.length - 1 ? '1px solid rgba(255,255,255,0.06)' : 'none',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '0.9rem',
                    cursor: 'pointer',
                    borderRadius: '6px',
                    transition: 'background 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(0,255,65,0.08)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <span style={{ color: '#f2f2ff', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span style={{ fontSize: '0.8rem' }}>
                      {item.triggerType === 'schedule' ? '⏰' : item.triggerType === 'webhook' ? '🔗' : item.triggerType === 'api' ? '🔌' : '🔔'}
                    </span>
                    {item.name}
                  </span>
                  <span style={{ color: '#9a9ab5', fontSize: '0.8rem' }}>{item.nextRun}</span>
                </li>
              ))
            )}
          </ul>
        </div>

        {/* Recent Alerts */}
        <div 
          style={{
            background: 'rgba(5,5,12,0.9)',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: '16px',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.8rem',
          }}
        >
          <h3 
            style={{
              fontSize: '1rem',
              fontWeight: 600,
              color: '#f2f2ff',
              margin: '0',
            }}
          >
            Recent alerts
          </h3>
          <ul style={{ listStyle: 'none', margin: '0', padding: '0' }}>
            {data.recentAlerts.map((item, i) => (
              <AlertItem 
                key={i} 
                alert={item} 
                isLast={i === data.recentAlerts.length - 1}
                onAskAI={(alert) => {
                  // Build context message for AI
                  let message = '';
                  if (alert.type === 'run_failed') {
                    message = `Help me fix the failed run for "${alert.prophecyName}". ${alert.errorMessage ? `Error: ${alert.errorMessage}` : ''}`;
                  } else if (alert.type === 'integration_issue') {
                    message = `Help me fix my ${alert.provider} integration - it needs attention.`;
                  }
                  
                  // Switch to agent mode with the message
                  if (message) {
                    useAgentStore.getState().setPendingMessage(message);
                    setMode('agent');
                  }
                }}
                onViewDetails={(alert) => {
                  if (alert.type === 'run_failed' && alert.runId) {
                    router.push(`/monitoring?runId=${alert.runId}`);
                  } else if (alert.type === 'integration_issue' && alert.integrationId) {
                    router.push(`/integrations/${alert.integrationId}`);
                  }
                }}
              />
            ))}
          </ul>
        </div>

        {/* Recent Activity */}
        <div 
          style={{
            background: 'rgba(5,5,12,0.9)',
            border: '1px solid rgba(255,255,255,0.06)',
            borderRadius: '16px',
            padding: '1.25rem',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.8rem',
          }}
        >
          <h3 
            style={{
              fontSize: '1rem',
              fontWeight: 600,
              color: '#f2f2ff',
              margin: '0',
            }}
          >
            Recent Activity
          </h3>
          <ul style={{ listStyle: 'none', margin: '0', padding: '0' }}>
            {data.recentActivity.length === 0 ? (
              <li style={{ padding: '0.6rem 0', color: '#9a9ab5', fontSize: '0.9rem' }}>
                No recent activity
              </li>
            ) : (
              data.recentActivity.map((item, i) => (
                <li
                  key={i}
                  onClick={() => {
                    if (item.type === 'run_failed' && item.runId) {
                      router.push(`/monitoring?runId=${item.runId}`);
                    } else if (item.prophecyId) {
                      router.push(`/prophecies/${item.prophecyId}`);
                    }
                  }}
                  style={{
                    padding: '0.6rem 0.5rem',
                    marginLeft: '-0.5rem',
                    marginRight: '-0.5rem',
                    borderBottom: i < data.recentActivity.length - 1 ? '1px solid rgba(255,255,255,0.06)' : 'none',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '0.9rem',
                    cursor: item.prophecyId || item.runId ? 'pointer' : 'default',
                    borderRadius: '6px',
                    transition: 'background 0.15s ease',
                  }}
                  onMouseEnter={(e) => {
                    if (item.prophecyId || item.runId) {
                      e.currentTarget.style.background = 'rgba(0,255,65,0.08)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'transparent';
                  }}
                >
                  <span style={{ 
                    color: '#f2f2ff', 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: '0.5rem' 
                  }}>
                    <span style={{ 
                      fontSize: '0.75rem',
                      color: item.type === 'run_success' ? '#00ff41' : item.type === 'run_failed' ? '#ff4d6d' : '#9a9ab5',
                    }}>
                      {item.type === 'run_success' ? '✓' : item.type === 'run_failed' ? '✕' : '•'}
                    </span>
                    {item.message}
                  </span>
                  <span style={{ color: '#9a9ab5', fontSize: '0.8rem' }}>{item.timestamp}</span>
                </li>
              ))
            )}
          </ul>
        </div>
      </div>
    </div>
    </>
  );
}

// Metric Card Component
function MetricCard({
  title,
  value,
  subtitle,
  onClick,
  accentColor = '#00ff41',
}: {
  title: string;
  value: string;
  subtitle: string;
  onClick: () => void;
  accentColor?: string;
}) {
  return (
    <div 
      onClick={onClick}
      style={{
        background: 'rgba(10,10,16,0.85)',
        border: '1px solid rgba(255,255,255,0.05)',
        borderRadius: '16px',
        padding: '1.2rem',
        boxShadow: '0 20px 60px rgba(0,0,0,0.6)',
        cursor: 'pointer',
        transition: 'all 0.2s ease',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.borderColor = `${accentColor}40`;
        e.currentTarget.style.boxShadow = `0 20px 60px rgba(0,0,0,0.6), 0 0 20px ${accentColor}20`;
        e.currentTarget.style.transform = 'translateY(-2px)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.borderColor = 'rgba(255,255,255,0.05)';
        e.currentTarget.style.boxShadow = '0 20px 60px rgba(0,0,0,0.6)';
        e.currentTarget.style.transform = 'translateY(0)';
      }}
    >
      <h3 
        className="uppercase"
        style={{
          fontSize: '0.85rem',
          color: '#9a9ab5',
          letterSpacing: '0.08em',
          marginBottom: '0',
        }}
      >
        {title}
      </h3>
      <p 
        style={{
          fontSize: '1.8rem',
          marginTop: '0.5rem',
          fontWeight: 600,
          color: '#f2f2ff',
        }}
      >
        {value}
      </p>
      <small 
        style={{
          display: 'block',
          marginTop: '0.35rem',
          color: accentColor !== '#00ff41' ? accentColor : '#9a9ab5',
          fontSize: '0.8rem',
        }}
      >
        {subtitle}
      </small>
    </div>
  );
}

// Alert Item Component with actions
function AlertItem({ 
  alert, 
  isLast, 
  onAskAI, 
  onViewDetails 
}: { 
  alert: RecentAlert; 
  isLast: boolean;
  onAskAI: (alert: RecentAlert) => void;
  onViewDetails: (alert: RecentAlert) => void;
}) {
  const [isHovered, setIsHovered] = useState(false);
  
  const statusColors = {
    resolved: { bg: 'rgba(0, 255, 65, 0.15)', text: '#00ff41', label: '✓ OK' },
    action: { bg: 'rgba(255, 77, 109, 0.15)', text: '#ff4d6d', label: '⚠ Action' },
    watch: { bg: 'rgba(255, 186, 10, 0.15)', text: '#ffba0a', label: '👁 Watch' },
  };
  const colors = statusColors[alert.status] || statusColors.watch;
  const isActionable = alert.type !== 'system_ok';
  
  return (
    <li
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      style={{
        padding: '0.75rem 0.5rem',
        marginLeft: '-0.5rem',
        marginRight: '-0.5rem',
        borderBottom: isLast ? 'none' : '1px solid rgba(255,255,255,0.06)',
        borderRadius: '8px',
        background: isHovered && isActionable ? 'rgba(255,255,255,0.03)' : 'transparent',
        transition: 'background 0.15s ease',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          fontSize: '0.9rem',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', flex: 1 }}>
          <span style={{ color: '#f2f2ff' }}>{alert.message}</span>
          {alert.errorMessage && (
            <span style={{ color: '#9a9ab5', fontSize: '0.75rem' }}>
              {alert.errorMessage.length > 60 
                ? alert.errorMessage.substring(0, 60) + '...' 
                : alert.errorMessage}
            </span>
          )}
        </div>
        <span 
          style={{ 
            color: colors.text, 
            background: colors.bg,
            padding: '0.2rem 0.5rem',
            borderRadius: '4px',
            fontSize: '0.75rem',
            fontWeight: 500,
            flexShrink: 0,
            marginLeft: '0.5rem',
          }}
        >
          {colors.label}
        </span>
      </div>
      
      {/* Action buttons - show on hover for actionable alerts */}
      {isActionable && (
        <div
          style={{
            display: 'flex',
            gap: '0.5rem',
            marginTop: '0.5rem',
            opacity: isHovered ? 1 : 0,
            height: isHovered ? 'auto' : 0,
            overflow: 'hidden',
            transition: 'opacity 0.15s ease',
          }}
        >
          <button
            onClick={() => onAskAI(alert)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.35rem 0.65rem',
              background: 'rgba(0, 255, 65, 0.15)',
              border: '1px solid rgba(0, 255, 65, 0.4)',
              borderRadius: '6px',
              color: '#00ff41',
              fontSize: '0.75rem',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(0, 255, 65, 0.25)';
              e.currentTarget.style.borderColor = '#00ff41';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(0, 255, 65, 0.15)';
              e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.4)';
            }}
          >
            🤖 Ask AI to fix
          </button>
          <button
            onClick={() => onViewDetails(alert)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.35rem',
              padding: '0.35rem 0.65rem',
              background: 'rgba(255, 255, 255, 0.05)',
              border: '1px solid rgba(255, 255, 255, 0.15)',
              borderRadius: '6px',
              color: '#9a9ab5',
              fontSize: '0.75rem',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(255, 255, 255, 0.1)';
              e.currentTarget.style.color = '#f2f2ff';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(255, 255, 255, 0.05)';
              e.currentTarget.style.color = '#9a9ab5';
            }}
          >
            📋 View details
          </button>
        </div>
      )}
    </li>
  );
}
