import { NextRequest, NextResponse } from 'next/server';
import { getSession, isSystemAdmin, getUserOrganizationId } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { randomUUID } from 'crypto';

/**
 * GET /api/organizations - List user's organizations
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if user is system admin - they can see all organizations
    const userIsSystemAdmin = await isSystemAdmin(session.user.id);

    const organizations = await prisma.organization.findMany({
      where: userIsSystemAdmin
        ? {} // System admins see all organizations
        : {
        memberships: {
          some: { userId: session.user.id },
        },
      },
      include: {
        memberships: {
          where: { userId: session.user.id },
          select: { role: true },
        },
        _count: {
          select: { workspaces: true },
        },
      },
      orderBy: { name: 'asc' },
    });

    const formatted = organizations.map((org) => ({
      id: org.id,
      name: org.name,
      slug: org.slug,
      billingEmail: org.billingEmail,
      billingPlan: org.billingPlan,
      ssoEnabled: org.ssoEnabled,
      ssoProvider: org.ssoProvider,
      verifiedDomains: org.verifiedDomains,
      isActive: org.isActive,
      createdAt: org.createdAt,
      userRole: org.memberships[0]?.role || (userIsSystemAdmin ? 'admin' : 'member'),
      workspaceCount: org._count.workspaces,
    }));

    return NextResponse.json(formatted);
  } catch (error) {
    console.error('Error fetching organizations:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/organizations - Create a new organization
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { name, billingEmail } = body;

    if (!name) {
      return NextResponse.json({ error: 'Name is required' }, { status: 400 });
    }

    // Check if user is system admin (can create multiple orgs)
    const userIsSystemAdmin = await isSystemAdmin(session.user.id);
    
    // Enforce one organization per user (except system admins)
    if (!userIsSystemAdmin) {
      const existingOrgId = await getUserOrganizationId(session.user.id);
      if (existingOrgId) {
        return NextResponse.json(
          { error: 'You can only belong to one organization. Please leave your current organization first.' },
          { status: 400 }
        );
      }
    }

    // Generate slug from name (GitHub-style: name, name1, name2, etc.)
    const baseSlug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .replace(/-+/g, '-');

    // Check for slug uniqueness
    let slug = baseSlug;
    let counter = 1;
    while (await prisma.organization.findUnique({ where: { slug } })) {
      slug = `${baseSlug}${counter}`;
      counter++;
    }

    // Create organization with user as owner
    const organization = await prisma.organization.create({
      data: {
        id: randomUUID(),
        name,
        slug,
        billingEmail: billingEmail || session.user.email,
        billingPlan: 'free',
        updatedAt: new Date(),
        memberships: {
          create: {
            id: randomUUID(),
            userId: session.user.id,
            role: 'owner',
          },
        },
      },
    });

    return NextResponse.json({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      billingEmail: organization.billingEmail,
      billingPlan: organization.billingPlan,
      ssoEnabled: organization.ssoEnabled,
      verifiedDomains: organization.verifiedDomains,
      isActive: organization.isActive,
      createdAt: organization.createdAt,
    });
  } catch (error) {
    console.error('Error creating organization:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
