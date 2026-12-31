import { DashboardData } from '../types/dashboard';

export const mockDashboardData: DashboardData = {
  metrics: {
    runs24h: {
      total: 127,
      successful: 120,
      failed: 7,
    },
    propheciesActive: {
      active: 8,
      paused: 2,
      total: 12,
    },
    integrationsHealthy: {
      healthy: 14,
      total: 15,
      warning: 'Salesforce token expires in 3 days',
    },
    successRate: {
      rate: 94,
      trend: 'up',
      runsAnalyzed: 127,
    },
  },
  upcomingRuns: [
    { prophecyId: 'prop-1', name: 'Stripe Daily Summary', nextRun: 'Runs in 3m', triggerType: 'schedule' },
    { prophecyId: 'prop-2', name: 'HubSpot → Notion Deal Rooms', nextRun: 'Runs in 12m', triggerType: 'schedule' },
    { prophecyId: 'prop-3', name: 'Renewal Risk Alerts', nextRun: 'Runs in 1h', triggerType: 'schedule' },
  ],
  recentAlerts: [
    { message: 'Stripe API latency spike', status: 'resolved', type: 'system_ok' },
    { message: 'Salesforce token expiring', status: 'action', type: 'integration_issue' },
    { message: 'Gemini quota at 70%', status: 'watch', type: 'system_ok' },
  ],
  recentActivity: [
    { message: 'demo@prophecystack edited Daily Stripe Prophet', timestamp: '2m ago', type: 'prophecy_created' },
    { message: 'Sales Ops workspace activated', timestamp: '15m ago', type: 'other' },
    { message: 'Gemini summary fallback triggered', timestamp: '1h ago', type: 'other' },
  ],
};

