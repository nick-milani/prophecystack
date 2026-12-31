import { NextRequest, NextResponse } from 'next/server';
import { getSession, isSystemAdmin } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { generateUniqueOrgSlug, generateUniqueWorkspaceSlug } from '@/lib/utils/slug';
import { randomUUID } from 'crypto';

type RouteParams = { params: Promise<{ id: string }> | { id: string } };

export async function POST(
  req: NextRequest,
  { params }: RouteParams
) {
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

    // Handle both sync and async params (Next.js 15 compatibility)
    const resolvedParams = await Promise.resolve(params);
    const userId = resolvedParams.id;

    const body = await req.json().catch(() => ({}));
    const { orgName, workspaceName } = body;

    if (!orgName || !workspaceName) {
      return NextResponse.json(
        { error: 'orgName and workspaceName are required' },
        { status: 400 }
      );
    }

    // Find user
    const user = await prisma.user.findUnique({
      where: { id: userId },
      include: {
        orgMemberships: {
          include: { organization: true },
        },
        workspaceMemberships: {
          include: { workspace: true },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    const results: string[] = [];

    // Check/create organization
    let organization = user.orgMemberships[0]?.organization;
    if (!organization) {
      const orgSlug = await generateUniqueOrgSlug(orgName);
      organization = await prisma.organization.create({
        data: {
          id: randomUUID(),
          name: orgName,
          slug: orgSlug,
          billingPlan: 'free',
          billingEmail: user.email,
          isActive: true,
          updatedAt: new Date(),
        },
      });

      await prisma.orgMembership.create({
        data: {
          id: randomUUID(),
          organizationId: organization.id,
          userId: user.id,
          role: 'owner',
        },
      });
      results.push(`Created organization: ${orgName}`);
    } else {
      if (organization.name !== orgName) {
        organization = await prisma.organization.update({
          where: { id: organization.id },
          data: { name: orgName },
        });
        results.push(`Updated organization name to: ${orgName}`);
      } else {
        results.push(`Organization already exists: ${orgName}`);
      }
    }

    // Check/create workspace
    let workspace = user.workspaceMemberships[0]?.workspace;
    if (!workspace) {
      const workspaceSlug = await generateUniqueWorkspaceSlug(workspaceName);
      workspace = await prisma.workspace.create({
        data: {
          id: randomUUID(),
          name: workspaceName,
          slug: workspaceSlug,
          organizationId: organization.id,
          billingPlan: 'free',
          isActive: true,
          updatedAt: new Date(),
          memberships: {
            create: {
              id: randomUUID(),
              userId: user.id,
              role: 'owner',
            },
          },
        },
      });
      results.push(`Created workspace: ${workspaceName}`);
    } else {
      const updates: any = {};
      if (workspace.name !== workspaceName) {
        updates.name = workspaceName;
      }
      if (workspace.organizationId !== organization.id) {
        updates.organizationId = organization.id;
      }

      if (Object.keys(updates).length > 0) {
        workspace = await prisma.workspace.update({
          where: { id: workspace.id },
          data: updates,
        });
        results.push(`Updated workspace`);
      } else {
        results.push(`Workspace already exists: ${workspaceName}`);
      }

      // Ensure workspace membership exists
      const membership = await prisma.workspaceMembership.findFirst({
        where: {
          workspaceId: workspace.id,
          userId: user.id,
        },
      });

      if (!membership) {
        await prisma.workspaceMembership.create({
          data: {
            id: randomUUID(),
            workspaceId: workspace.id,
            userId: user.id,
            role: 'owner',
          },
        });
        results.push(`Created workspace membership`);
      }
    }

    // Check/create environments
    const environments = await prisma.environment.findMany({
      where: { workspaceId: workspace.id },
    });

    if (environments.length === 0) {
      await prisma.environment.createMany({
        data: [
          {
            id: randomUUID(),
            workspaceId: workspace.id,
            name: 'Production',
            slug: 'prod',
            description: 'Production environment',
            sortOrder: 1,
            isProduction: true,
            updatedAt: new Date(),
          },
        ],
      });
      results.push(`Created default Production environment`);
    }

    return NextResponse.json({
      success: true,
      user: {
        id: user.id,
        email: user.email,
      },
      organization: {
        id: organization.id,
        name: organization.name,
        slug: organization.slug,
      },
      workspace: {
        id: workspace.id,
        name: workspace.name,
        slug: workspace.slug,
      },
      results,
    });
  } catch (error: any) {
    console.error('Error fixing user org/workspace:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
