import { NextRequest, NextResponse } from 'next/server';
import { getSession, isSystemAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is system admin
    const userIsAdmin = await isSystemAdmin(session.user.id);
    if (!userIsAdmin) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    // Get filters from query params
    const orgId = req.nextUrl.searchParams.get('orgId');
    const includeDeleted = req.nextUrl.searchParams.get('includeDeleted') === 'true';

    // Build where clause - filter by org if specified, and deleted status
    const where: any = {};
    if (orgId) {
      where.orgMemberships = {
        some: { organizationId: orgId },
      };
    }
    // Filter out deleted users unless explicitly requested
    if (!includeDeleted) {
      where.deletedAt = null;
    }

    // Get all users (optionally filtered by organization and deleted status)
    const users = await prisma.user.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        agentContext: true,
        emailVerified: true,
        isTestAccount: true,
        isSystemAdmin: true,
        lastSeededAt: true,
        createdAt: true,
        deletedAt: true,
        passwordHash: true, // Include to check if user has signed up
        googleId: true, // Include to check if user signed up via Google OAuth
        orgMemberships: {
          select: {
            organization: {
              select: {
                id: true,
                name: true,
                slug: true,
              },
            },
            role: true,
          },
        },
      },
    });

    return NextResponse.json(users);
  } catch (error: any) {
    console.error('Error fetching users:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
