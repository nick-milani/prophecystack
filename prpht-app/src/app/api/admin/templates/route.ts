/**
 * GET /api/admin/templates - List all templates with evaluation data
 * 
 * Query params:
 * - status: 'all' | 'active' | 'inactive' | 'passed' | 'failed'
 * - category: filter by category
 * - search: search in name/description
 * - sort: 'score' | 'name' | 'created' | 'executions'
 * - order: 'asc' | 'desc'
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is admin
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isSystemAdmin: true },
    });

    if (!user?.isSystemAdmin) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    const searchParams = req.nextUrl.searchParams;
    const status = searchParams.get('status') || 'all';
    const category = searchParams.get('category');
    const search = searchParams.get('search');
    const sort = searchParams.get('sort') || 'created';
    const order = (searchParams.get('order') || 'desc') as 'asc' | 'desc';

    // Build where clause
    const where: Record<string, unknown> = {};
    
    if (status === 'active') {
      where.isActive = true;
    } else if (status === 'inactive') {
      where.isActive = false;
    } else if (status === 'passed') {
      where.evaluationPassed = true;
    } else if (status === 'failed') {
      where.evaluationPassed = false;
    }

    if (category) {
      where.category = category;
    }

    if (search) {
      where.OR = [
        { name: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    // Build order by
    const orderBy: Record<string, 'asc' | 'desc'> = {};
    if (sort === 'score') {
      orderBy.evaluationScore = order;
    } else if (sort === 'name') {
      orderBy.name = order;
    } else if (sort === 'executions') {
      orderBy.executionCount = order;
    } else {
      orderBy.createdAt = order;
    }

    const templates = await prisma.dynamicTemplate.findMany({
      where,
      orderBy,
      select: {
        id: true,
        templateId: true,
        name: true,
        description: true,
        category: true,
        icon: true,
        sfSymbol: true,
        viralAngle: true,
        isActive: true,
        isBuiltIn: true,
        generatedByAi: true,
        generatedAt: true,
        // Metrics
        usageCount: true,
        shareCount: true,
        executionCount: true,
        averageRating: true,
        ratingCount: true,
        // Evaluation
        evaluationScore: true,
        evaluationPassed: true,
        evaluationAttempts: true,
        evaluationBreakdown: true,
        evaluationIssues: true,
        evaluationSuggestions: true,
        evaluationMockOutput: true,
        evaluatedAt: true,
        evaluatedBy: true,
        // Dates
        createdAt: true,
        updatedAt: true,
      },
    });

    // Get aggregate stats
    const stats = await prisma.dynamicTemplate.aggregate({
      _count: { id: true },
      _avg: { evaluationScore: true },
    });

    const passedCount = await prisma.dynamicTemplate.count({
      where: { evaluationPassed: true },
    });

    const failedCount = await prisma.dynamicTemplate.count({
      where: { evaluationPassed: false },
    });

    const unevaluatedCount = await prisma.dynamicTemplate.count({
      where: { evaluationScore: null },
    });

    return NextResponse.json({
      templates,
      stats: {
        total: stats._count.id,
        avgScore: Math.round((stats._avg.evaluationScore || 0) * 10) / 10,
        passed: passedCount,
        failed: failedCount,
        unevaluated: unevaluatedCount,
      },
    });
  } catch (error) {
    console.error('Error fetching templates:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
