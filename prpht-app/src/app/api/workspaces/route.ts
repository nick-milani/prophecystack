import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { randomUUID } from 'crypto';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const memberships = await prisma.workspaceMembership.findMany({
      where: { userId: session.user.id },
      include: {
        workspace: {
          include: {
            organization: { select: { slug: true, name: true } },
            _count: {
              select: { prophecies: true, memberships: true, environments: true },
            },
            memberships: {
              include: { user: { select: { id: true, email: true } } },
            },
          },
        },
      },
    });

    const workspaces = memberships.map((membership) => ({
      id: membership.workspace.id,
      name: membership.workspace.name,
      slug: membership.workspace.slug,
      orgSlug: membership.workspace.organization?.slug || 'default',
      orgName: membership.workspace.organization?.name,
      billingPlan: membership.workspace.billingPlan,
      isActive: membership.workspace.isActive,
      createdAt: membership.workspace.createdAt,
      role: membership.role,
      prophecyCount: membership.workspace._count.prophecies,
      memberCount: membership.workspace._count.memberships,
      environmentCount: membership.workspace._count.environments,
      members: membership.workspace.memberships.map((m: { user: { id: string; email: string }; role: string }) => ({
        id: m.user.id,
        email: m.user.email,
        role: m.role,
      })),
    }));

    return NextResponse.json(workspaces);
  } catch (error) {
    console.error('Error fetching workspaces:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// Create a new workspace
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { name, billingPlan } = body;

    if (!name || typeof name !== 'string') {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    }

    // Get user's organization (if any) to link workspace to it
    const orgMembership = await prisma.orgMembership.findFirst({
      where: { userId: session.user.id },
      include: { organization: true },
    });

    // Generate slug from name (GitHub-style: name, name1, name2, etc.)
    // If workspace is linked to org, slug must be unique within that org
    const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '').replace(/-+/g, '-');
    
    // Check for existing slug and make unique if needed
    let slug = slugBase;
    let counter = 1;
    while (await prisma.workspace.findFirst({ 
      where: { 
        slug,
        organizationId: orgMembership?.organizationId || null,
      } 
    })) {
      slug = `${slugBase}${counter}`;
      counter++;
    }

    // Create workspace with the user as owner, linked to their organization if they have one
    const workspace = await prisma.workspace.create({
      data: {
        id: randomUUID(),
        name,
        slug,
        organizationId: orgMembership?.organizationId || null,
        billingPlan: billingPlan || 'free',
        isActive: true,
        updatedAt: new Date(),
        memberships: {
          create: {
            id: randomUUID(),
            userId: session.user.id,
            role: 'owner',
          },
        },
        // Create default environment (Production only)
        environments: {
          create: [
            { id: randomUUID(), name: 'Production', slug: 'prod', sortOrder: 1, isProduction: true, updatedAt: new Date() },
          ],
        },
      },
      include: {
        _count: { select: { prophecies: true, memberships: true, environments: true } },
      },
    });

    return NextResponse.json({
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
      billingPlan: workspace.billingPlan,
      isActive: workspace.isActive,
      createdAt: workspace.createdAt,
      role: 'owner',
      prophecyCount: workspace._count.prophecies,
      memberCount: workspace._count.memberships,
      environmentCount: workspace._count.environments,
    });
  } catch (error: any) {
    console.error('Error creating workspace:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

