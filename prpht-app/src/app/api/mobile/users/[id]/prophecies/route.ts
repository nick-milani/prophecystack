import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/mobile/users/:id/prophecies
 * Get a user's public prophecies
 */
export async function GET(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: userId } = await params;

    // Get user's public prophecies
    const prophecies = await prisma.prophecy.findMany({
      where: {
        createdByUserId: userId,
        visibility: 'public',
        deletedAt: null,
      },
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        createdAt: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
      take: 20,
    });

    // Add icons from metadata or use default
    const propheciesWithIcons = prophecies.map(p => ({
      ...p,
      icon: '🔮', // Default icon - in real app you'd get this from metadata
    }));

    return NextResponse.json({ prophecies: propheciesWithIcons });
  } catch (error) {
    console.error('Error fetching user prophecies:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
