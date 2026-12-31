/**
 * Template Tracking
 * 
 * Tracks template usage and execution metrics.
 */

import { prisma } from '@/lib/db/prisma';

/**
 * Track when a prophecy is created from a template
 */
export async function trackTemplateUsage(templateId: string): Promise<void> {
  try {
    await prisma.dynamicTemplate.updateMany({
      where: { templateId },
      data: { usageCount: { increment: 1 } },
    });
  } catch (error) {
    console.error('[Tracking] Failed to track template usage:', error);
  }
}

/**
 * Track when a prophecy created from a template is executed
 */
export async function trackTemplateExecution(templateId: string): Promise<void> {
  try {
    await prisma.dynamicTemplate.updateMany({
      where: { templateId },
      data: { executionCount: { increment: 1 } },
    });
  } catch (error) {
    console.error('[Tracking] Failed to track template execution:', error);
  }
}

/**
 * Track when a template is shared
 */
export async function trackTemplateShare(templateId: string): Promise<void> {
  try {
    await prisma.dynamicTemplate.updateMany({
      where: { templateId },
      data: { shareCount: { increment: 1 } },
    });
  } catch (error) {
    console.error('[Tracking] Failed to track template share:', error);
  }
}

/**
 * Get popularity stats for templates
 */
export async function getTemplatePopularityStats() {
  const stats = await prisma.dynamicTemplate.aggregate({
    _sum: {
      usageCount: true,
      executionCount: true,
      shareCount: true,
    },
    _avg: {
      averageRating: true,
    },
    _count: {
      id: true,
    },
  });

  const topByExecution = await prisma.dynamicTemplate.findMany({
    where: { isActive: true },
    orderBy: { executionCount: 'desc' },
    take: 10,
    select: {
      templateId: true,
      name: true,
      executionCount: true,
      usageCount: true,
      averageRating: true,
    },
  });

  const topByRating = await prisma.dynamicTemplate.findMany({
    where: { 
      isActive: true,
      ratingCount: { gte: 5 }, // At least 5 ratings
    },
    orderBy: { averageRating: 'desc' },
    take: 10,
    select: {
      templateId: true,
      name: true,
      averageRating: true,
      ratingCount: true,
    },
  });

  return {
    totals: {
      templates: stats._count.id,
      usages: stats._sum.usageCount || 0,
      executions: stats._sum.executionCount || 0,
      shares: stats._sum.shareCount || 0,
      avgRating: stats._avg.averageRating || 0,
    },
    topByExecution,
    topByRating,
  };
}
