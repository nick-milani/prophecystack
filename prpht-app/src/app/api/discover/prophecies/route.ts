/**
 * GET /api/discover/prophecies
 * Search and discover public prophecies
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    const currentUserId = session?.user?.id;

    const { searchParams } = new URL(req.url);
    const query = searchParams.get('q') || '';
    const page = parseInt(searchParams.get('page') || '1');
    const limit = parseInt(searchParams.get('limit') || '20');
    const sortBy = searchParams.get('sort') || 'popular'; // popular, recent, active
    const category = searchParams.get('category'); // Optional category filter
    const offset = (page - 1) * limit;

    // Build where clause - only public prophecies are discoverable
    const whereClause: Record<string, unknown> = {
      visibility: 'public',
      deletedAt: null,
      status: { in: ['active', 'paused'] },
    };

    // Add search filter if query provided
    if (query) {
      whereClause.OR = [
        { name: { contains: query, mode: 'insensitive' } },
        { description: { contains: query, mode: 'insensitive' } },
      ];
    }

    // Add category filter if provided
    if (category) {
      whereClause.settings = {
        path: ['category'],
        equals: category,
      };
    }

    // Build order by clause
    let orderBy: Record<string, unknown> = { createdAt: 'desc' };
    if (sortBy === 'popular') {
      // Most shared prophecies
      orderBy = { shares: { _count: 'desc' } };
    } else if (sortBy === 'active') {
      orderBy = { updatedAt: 'desc' };
    }

    const [prophecies, total] = await Promise.all([
      prisma.prophecy.findMany({
        where: whereClause,
        include: {
          createdBy: {
            select: {
              id: true,
              profileSlug: true,
              displayName: true,
              profilePictureUrl: true,
            },
          },
          runs: {
            where: { status: 'success' },
            orderBy: { completedAt: 'desc' },
            take: 1,
            select: {
              id: true,
              status: true,
              completedAt: true,
            },
          },
          _count: {
            select: {
              runs: true,
              shares: true,
            },
          },
        },
        orderBy,
        skip: offset,
        take: limit,
      }),
      prisma.prophecy.count({ where: whereClause }),
    ]);

    // Format response
    const formattedProphecies = prophecies.map(p => {
      const settings = p.settings as Record<string, unknown> | null;
      return {
        id: p.id,
        name: p.name,
        description: p.description,
        icon: settings?.icon as string || '🔮',
        category: settings?.category as string || null,
        status: p.status,
        visibility: p.visibility,
        isReshareable: p.isReshareable,
        isOwnProphecy: p.createdByUserId === currentUserId,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        lastRun: p.runs[0] || null,
        runCount: p._count.runs,
        shareCount: p._count.shares,
        creator: p.createdBy,
      };
    });

    return NextResponse.json({
      prophecies: formattedProphecies,
      total,
      page,
      limit,
      hasMore: offset + prophecies.length < total,
    });
  } catch (error) {
    console.error('Error discovering prophecies:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
