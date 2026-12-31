import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

export async function GET(request: NextRequest) {
  try {
    const session = await getSession(request);
    
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: {
        id: true,
        email: true,
        username: true,
        displayName: true,
        agentContext: true,
        profilePictureUrl: true,
        isOnboarded: true,
        isSystemAdmin: true,
        createdAt: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Check if user has organization and workspace
    const [orgMembership, workspaceMembership] = await Promise.all([
      prisma.orgMembership.findFirst({
        where: { userId: user.id },
        include: { organization: { select: { id: true, name: true, slug: true } } },
      }),
      prisma.workspaceMembership.findFirst({
        where: { userId: user.id },
        include: { workspace: { select: { id: true, name: true, slug: true } } },
      }),
    ]);

    return NextResponse.json({
      user,
      organization: orgMembership?.organization || null,
      workspace: workspaceMembership?.workspace || null,
      needsSetup: !orgMembership || !workspaceMembership,
    });
  } catch (error) {
    console.error('Error fetching user:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

