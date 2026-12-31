import { NextRequest, NextResponse } from 'next/server';
import { getSession, isSystemAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { cronToHumanReadable } from '@/lib/cron-utils';
import { getSystemSetting } from '@/lib/templates/rotation';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get user's workspaces
    const userWorkspaces = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      select: { workspaceId: true },
    });

    const workspaceIds = userWorkspaces.map((wm) => wm.workspaceId);

    // Calculate 24h window
    const twentyFourHoursAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);

    // Get metrics
    const [
      totalProphecies,
      activeProphecies,
      pausedProphecies,
      totalRuns,
      runs24h,
      successfulRuns24h,
      failedRuns24h,
      recentRuns,
      propheciesWithTriggers,
    ] = await Promise.all([
      prisma.prophecy.count({
        where: { workspaceId: { in: workspaceIds } },
      }),
      prisma.prophecy.count({
        where: {
          workspaceId: { in: workspaceIds },
          status: 'active',
        },
      }),
      prisma.prophecy.count({
        where: {
          workspaceId: { in: workspaceIds },
          status: 'paused',
        },
      }),
      prisma.prophecyRun.count({
        where: { workspaceId: { in: workspaceIds } },
      }),
      prisma.prophecyRun.count({
        where: {
          workspaceId: { in: workspaceIds },
          startedAt: { gte: twentyFourHoursAgo },
        },
      }),
      prisma.prophecyRun.count({
        where: {
          workspaceId: { in: workspaceIds },
          startedAt: { gte: twentyFourHoursAgo },
          status: 'success',
        },
      }),
      prisma.prophecyRun.count({
        where: {
          workspaceId: { in: workspaceIds },
          startedAt: { gte: twentyFourHoursAgo },
          status: 'failed',
        },
      }),
      prisma.prophecyRun.findMany({
        where: { workspaceId: { in: workspaceIds } },
        orderBy: { startedAt: 'desc' },
        take: 10,
        include: {
          prophecy: {
            select: { id: true, name: true },
          },
        },
      }),
      prisma.prophecy.findMany({
        where: {
          workspaceId: { in: workspaceIds },
          status: 'active',
        },
        include: {
          triggers: {
            where: { isEnabled: true },
            take: 1,
          },
        },
        take: 5,
      }),
    ]);

    // Calculate success rate (all time)
    const successRuns = await prisma.prophecyRun.count({
      where: {
        workspaceId: { in: workspaceIds },
        status: 'success',
      },
    });
    const successRate = totalRuns > 0 ? Math.round((successRuns / totalRuns) * 100) : 100;
    
    // Determine trend (compare last 7 days to previous 7 days)
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    
    const [recentSuccessCount, recentTotalCount, previousSuccessCount, previousTotalCount] = await Promise.all([
      prisma.prophecyRun.count({
        where: { workspaceId: { in: workspaceIds }, status: 'success', startedAt: { gte: sevenDaysAgo } },
      }),
      prisma.prophecyRun.count({
        where: { workspaceId: { in: workspaceIds }, startedAt: { gte: sevenDaysAgo } },
      }),
      prisma.prophecyRun.count({
        where: { workspaceId: { in: workspaceIds }, status: 'success', startedAt: { gte: fourteenDaysAgo, lt: sevenDaysAgo } },
      }),
      prisma.prophecyRun.count({
        where: { workspaceId: { in: workspaceIds }, startedAt: { gte: fourteenDaysAgo, lt: sevenDaysAgo } },
      }),
    ]);
    
    const recentRate = recentTotalCount > 0 ? recentSuccessCount / recentTotalCount : 1;
    const previousRate = previousTotalCount > 0 ? previousSuccessCount / previousTotalCount : 1;
    const trend: 'up' | 'down' | 'stable' = recentRate > previousRate + 0.05 ? 'up' : recentRate < previousRate - 0.05 ? 'down' : 'stable';

    // Get integrations status
    const integrations = await prisma.integrationAccount.findMany({
      where: { workspaceId: { in: workspaceIds } },
      include: {
        credentials: true,
        workspace: { select: { name: true, slug: true } },
      },
    });

    const totalIntegrations = integrations.length;
    const healthyIntegrations = integrations.filter(
      (int) => int.isActive && int.credentials.some((c) => c.status === 'active')
    ).length;

    // Build alerts from failed runs and unhealthy integrations
    const alerts: {
      message: string;
      status: 'resolved' | 'action' | 'watch';
      type: 'run_failed' | 'integration_issue' | 'system_ok';
      runId?: string;
      prophecyId?: string;
      prophecyName?: string;
      errorMessage?: string;
      integrationId?: string;
      provider?: string;
    }[] = [];
    
    // Add failed run alerts
    const failedRuns = recentRuns.filter((run) => run.status === 'failed' || run.status === 'partial');
    failedRuns.slice(0, 3).forEach((run) => {
      alerts.push({
        message: `${run.prophecy.name} ${run.status}`,
        status: 'action',
        type: 'run_failed',
        runId: run.id,
        prophecyId: run.prophecyId,
        prophecyName: run.prophecy.name,
        errorMessage: run.errorMessage || undefined,
      });
    });
    
    // Add integration alerts if any are unhealthy
    const healthyProviders = new Set(
      integrations
        .filter((int) => int.isActive && int.credentials.some((c) => c.status === 'active'))
        .map((int) => `${int.provider}:${int.workspaceId}`)
    );
    
    const unhealthyIntegrations = integrations.filter((int) => {
      const isUnhealthy = !int.isActive || !int.credentials.some((c) => c.status === 'active');
      const hasHealthyVersion = healthyProviders.has(`${int.provider}:${int.workspaceId}`);
      return isUnhealthy && !hasHealthyVersion;
    });
    
    unhealthyIntegrations.slice(0, 2).forEach((int) => {
      const workspaceSuffix = workspaceIds.length > 1 ? ` (${int.workspace.name})` : '';
      alerts.push({
        message: `${int.provider} integration needs attention${workspaceSuffix}`,
        status: 'watch',
        type: 'integration_issue',
        integrationId: int.id,
        provider: int.provider,
      });
    });
    
    // If no alerts, show a positive message
    if (alerts.length === 0) {
      alerts.push({
        message: 'All systems operational',
        status: 'resolved',
        type: 'system_ok',
      });
    }

    // Build upcoming runs from prophecies with triggers
    const upcomingRuns = propheciesWithTriggers
      .filter((p) => p.triggers.length > 0)
      .slice(0, 4)
      .map((p) => {
        const trigger = p.triggers[0];
        return {
          prophecyId: p.id,
          name: p.name,
          nextRun: trigger?.triggerType === 'schedule'
            ? cronToHumanReadable(trigger.cronExpression, trigger.intervalMinutes)
            : 'On trigger',
          triggerType: trigger?.triggerType as 'schedule' | 'webhook' | 'api' | 'event' | undefined,
        };
      });

    // Build recent activity with navigation info
    const recentActivity = recentRuns.slice(0, 5).map((run) => ({
      message: `${run.prophecy.name} ${run.status === 'success' ? 'completed' : run.status}`,
      timestamp: formatTimeAgo(run.startedAt),
      type: run.status === 'success' ? 'run_success' as const : 'run_failed' as const,
      prophecyId: run.prophecy.id,
      runId: run.id,
    }));

    // Get template evaluation metrics for system admins
    let templateEvaluationMetrics;
    const isAdmin = await isSystemAdmin(session.user.id);
    if (isAdmin) {
      const totalCount = await getSystemSetting('template_evaluation_total_count', 0);
      const passCount = await getSystemSetting('template_evaluation_pass_count', 0);
      const failCount = await getSystemSetting('template_evaluation_fail_count', 0);
      const lastUpdated = await getSystemSetting('template_evaluation_last_updated', null);
      const averageScore = totalCount > 0 
        ? (await prisma.dynamicTemplate.aggregate({
            where: { 
              evaluationPassed: true,
              evaluationScore: { not: null },
            },
            _avg: { evaluationScore: true },
          }))._avg.evaluationScore || 0
        : 0;

      templateEvaluationMetrics = {
        totalCount,
        passCount,
        failCount,
        averageScore: Math.round(averageScore * 10) / 10, // Round to 1 decimal
        lastUpdated: lastUpdated || undefined,
      };
    }

    // Format response to match DashboardData interface
    return NextResponse.json({
      metrics: {
        runs24h: {
          total: runs24h,
          successful: successfulRuns24h,
          failed: failedRuns24h,
        },
        propheciesActive: {
          active: activeProphecies,
          paused: pausedProphecies,
          total: totalProphecies,
        },
        integrationsHealthy: {
          healthy: healthyIntegrations,
          total: totalIntegrations,
          warning:
            totalIntegrations > healthyIntegrations
              ? `${totalIntegrations - healthyIntegrations} need attention`
              : undefined,
        },
        successRate: {
          rate: successRate,
          trend,
          runsAnalyzed: totalRuns,
        },
        ...(templateEvaluationMetrics && { templateEvaluation: templateEvaluationMetrics }),
      },
      upcomingRuns,
      recentAlerts: alerts.slice(0, 3),
      recentActivity,
    });
  } catch (error) {
    console.error('Error fetching dashboard:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// Helper to format time ago
function formatTimeAgo(date: Date): string {
  const seconds = Math.floor((Date.now() - date.getTime()) / 1000);
  
  if (seconds < 60) return 'Just now';
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return date.toLocaleDateString();
}

