export interface DashboardMetrics {
  runs24h: {
    total: number;
    successful: number;
    failed: number;
  };
  propheciesActive: {
    active: number;
    paused: number;
    total: number;
  };
  integrationsHealthy: {
    healthy: number;
    total: number;
    warning?: string;
  };
  successRate: {
    rate: number; // 0-100
    trend: 'up' | 'down' | 'stable';
    runsAnalyzed: number;
  };
  // Admin-only: Template evaluation metrics
  templateEvaluation?: {
    totalCount: number;
    passCount: number;
    failCount: number;
    averageScore: number;
    lastUpdated?: string;
  };
}

export interface UpcomingRun {
  prophecyId: string;
  name: string;
  nextRun: string;
  triggerType?: 'schedule' | 'webhook' | 'api' | 'event';
}

export interface RecentAlert {
  message: string;
  status: 'resolved' | 'action' | 'watch';
  type: 'run_failed' | 'integration_issue' | 'system_ok';
  // For run failures
  runId?: string;
  prophecyId?: string;
  prophecyName?: string;
  errorMessage?: string;
  // For integration issues
  integrationId?: string;
  provider?: string;
}

export interface RecentActivity {
  message: string;
  timestamp: string;
  type: 'run_success' | 'run_failed' | 'prophecy_created' | 'integration_added' | 'other';
  // For navigation
  prophecyId?: string;
  runId?: string;
  integrationId?: string;
}

export interface DashboardData {
  metrics: DashboardMetrics;
  upcomingRuns: UpcomingRun[];
  recentAlerts: RecentAlert[];
  recentActivity: RecentActivity[];
}

