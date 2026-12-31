import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

/**
 * Helper to verify system admin access
 * Bug management is a system-level function - only System Admins can access
 */
async function verifySystemAdmin(auth: Awaited<ReturnType<typeof authenticateRequest>>): Promise<{ allowed: boolean; error?: string }> {
  if (!auth.authenticated || !auth.userId) {
    return { allowed: false, error: 'Unauthorized' };
  }

  // Always check the user's isSystemAdmin flag
  const user = await prisma.user.findUnique({
    where: { id: auth.userId },
    select: { isSystemAdmin: true },
  });

  if (!user?.isSystemAdmin) {
    return { allowed: false, error: 'Forbidden - System Admin access required' };
  }

  // For API key auth, also verify the key has the bugs permission
  if (auth.apiKey) {
    const hasBugsPermission = auth.apiKey.permissions.some(
      p => p === 'api:*' || p === 'api:bugs' || p === 'api:admin'
    );
    if (!hasBugsPermission) {
      return { allowed: false, error: 'API key lacks bugs permission' };
    }
  }

  return { allowed: true };
}

// GET bugs with optional filters
// Requires System Admin access (via session or API key)
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    
    if (!auth.authenticated) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const adminCheck = await verifySystemAdmin(auth);
    if (!adminCheck.allowed) {
      return NextResponse.json({ error: adminCheck.error }, { status: 403 });
    }

    // Parse query params
    const { searchParams } = new URL(req.url);
    const status = searchParams.get('status'); // open, in_progress, fixed, wont_fix
    const priority = searchParams.get('priority'); // low, medium, high, critical
    const autoFix = searchParams.get('autoFix'); // true, false
    const limit = parseInt(searchParams.get('limit') || '100');
    const offset = parseInt(searchParams.get('offset') || '0');

    // Build where clause
    const where: any = {};
    
    if (status) {
      where.status = status;
    }
    
    if (priority) {
      where.priority = priority;
    }
    
    if (autoFix !== null && autoFix !== undefined && autoFix !== '') {
      where.autoFix = autoFix === 'true';
    }

    // Fetch bugs
    const [bugs, total] = await Promise.all([
      prisma.bug.findMany({
        where,
        orderBy: [
          { status: 'asc' },
          { priority: 'desc' },
          { createdAt: 'desc' },
        ],
        include: {
          createdBy: {
            select: {
              id: true,
              email: true,
            },
          },
        },
        take: limit,
        skip: offset,
      }),
      prisma.bug.count({ where }),
    ]);

    return NextResponse.json({
      bugs,
      pagination: {
        total,
        limit,
        offset,
        hasMore: offset + bugs.length < total,
      },
    });
  } catch (error) {
    console.error('Error fetching bugs:', error);
    return NextResponse.json({ error: 'Failed to fetch bugs' }, { status: 500 });
  }
}

// PATCH update a bug
// Requires System Admin access (via session or API key)
export async function PATCH(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    
    if (!auth.authenticated) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const adminCheck = await verifySystemAdmin(auth);
    if (!adminCheck.allowed) {
      return NextResponse.json({ error: adminCheck.error }, { status: 403 });
    }

    const { id, status, priority, autoFix, fixNotes, title, description } = await req.json();

    if (!id) {
      return NextResponse.json({ error: 'Bug ID is required' }, { status: 400 });
    }

    const updateData: any = {};
    
    if (status !== undefined) updateData.status = status;
    if (priority !== undefined) updateData.priority = priority;
    if (autoFix !== undefined) updateData.autoFix = autoFix;
    if (fixNotes !== undefined) updateData.fixNotes = fixNotes;
    if (title !== undefined) updateData.title = title;
    if (description !== undefined) updateData.description = description;
    
    // If marking as fixed, set fixedAt
    if (status === 'fixed') {
      updateData.fixedAt = new Date();
    }

    const bug = await prisma.bug.update({
      where: { id },
      data: updateData,
      include: {
        createdBy: {
          select: {
            id: true,
            email: true,
          },
        },
      },
    });

    return NextResponse.json({ bug });
  } catch (error: any) {
    console.error('Error updating bug:', error);
    if (error.code === 'P2025') {
      return NextResponse.json({ error: 'Bug not found' }, { status: 404 });
    }
    return NextResponse.json({ error: 'Failed to update bug' }, { status: 500 });
  }
}

