/**
 * PATCH /api/prophecies/:id/visibility
 * Update prophecy visibility settings
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';

const visibilitySchema = z.object({
  visibility: z.enum(['hidden', 'private', 'unlisted', 'shareable', 'public']),
  isReshareable: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId } = await params;
    const body = await req.json();
    const data = visibilitySchema.parse(body);

    // Get the prophecy and verify ownership
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      include: {
        workspace: {
          include: {
            memberships: {
              where: { userId: session.user.id },
            },
          },
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Check access - must be owner or workspace admin
    const membership = prophecy.workspace.memberships[0];
    const isOwner = prophecy.createdByUserId === session.user.id;
    const isAdmin = membership?.role === 'admin' || membership?.role === 'owner';

    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Determine isReshareable based on visibility if not explicitly set
    let isReshareable = data.isReshareable;
    if (isReshareable === undefined) {
      // Default reshareable rules:
      // - hidden, private, unlisted: not reshareable
      // - shareable, public: reshareable
      isReshareable = ['shareable', 'public'].includes(data.visibility);
    }

    // Update prophecy visibility
    const updatedProphecy = await prisma.prophecy.update({
      where: { id: prophecyId },
      data: {
        visibility: data.visibility,
        isReshareable,
      },
      select: {
        id: true,
        name: true,
        visibility: true,
        isReshareable: true,
      },
    });

    // Update user's public prophecy count if visibility changed
    if (prophecy.visibility !== data.visibility) {
      const wasPublic = prophecy.visibility === 'public';
      const isNowPublic = data.visibility === 'public';

      if (wasPublic && !isNowPublic) {
        await prisma.user.update({
          where: { id: prophecy.createdByUserId },
          data: { publicProphecyCount: { decrement: 1 } },
        });
      } else if (!wasPublic && isNowPublic) {
        await prisma.user.update({
          where: { id: prophecy.createdByUserId },
          data: { publicProphecyCount: { increment: 1 } },
        });
      }
    }

    return NextResponse.json({
      message: 'Visibility updated',
      prophecy: updatedProphecy,
      visibilityDetails: getVisibilityDetails(data.visibility, isReshareable),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    console.error('Error updating visibility:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

function getVisibilityDetails(visibility: string, isReshareable: boolean) {
  const details: Record<string, { description: string; searchable: boolean; directLink: boolean; canReshare: boolean }> = {
    hidden: {
      description: 'Completely private - only you can see this prophecy',
      searchable: false,
      directLink: false,
      canReshare: false,
    },
    private: {
      description: 'Private - only you and workspace members can access',
      searchable: false,
      directLink: false,
      canReshare: false,
    },
    unlisted: {
      description: 'Unlisted - anyone with the link can view, but not reshare',
      searchable: false,
      directLink: true,
      canReshare: false,
    },
    shareable: {
      description: 'Shareable - anyone with the link can view and reshare',
      searchable: false,
      directLink: true,
      canReshare: isReshareable,
    },
    public: {
      description: 'Public - discoverable by anyone, can be searched and shared',
      searchable: true,
      directLink: true,
      canReshare: isReshareable,
    },
  };

  return details[visibility] || details.private;
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId } = await params;

    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      select: {
        id: true,
        visibility: true,
        isReshareable: true,
        createdByUserId: true,
        workspace: {
          select: {
            memberships: {
              where: { userId: session.user.id },
              select: { role: true },
            },
          },
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Check access
    const membership = prophecy.workspace.memberships[0];
    const hasAccess = prophecy.createdByUserId === session.user.id || membership;

    if (!hasAccess) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    return NextResponse.json({
      visibility: prophecy.visibility,
      isReshareable: prophecy.isReshareable,
      details: getVisibilityDetails(prophecy.visibility, prophecy.isReshareable),
    });
  } catch (error) {
    console.error('Error fetching visibility:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
