import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { randomUUID } from 'crypto';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/prophecies/[id]/publish
 * Publish a prophecy version to an environment
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId } = await params;
    const body = await request.json();
    const { environment, environmentId, version } = body;

    // Support both environment (slug) and environmentId (for mobile)
    if (!environment && !environmentId) {
      return NextResponse.json(
        { error: 'Missing required field: environment or environmentId' },
        { status: 400 }
      );
    }

    if (!version) {
      return NextResponse.json(
        { error: 'Missing required field: version' },
        { status: 400 }
      );
    }

    // Get the user with workspace memberships
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      include: {
        workspaceMemberships: {
          include: { workspace: true },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    if (user.workspaceMemberships.length === 0) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 404 });
    }

    const workspaceIds = user.workspaceMemberships.map(m => m.workspaceId);

    // Get the prophecy with its steps, verifying user has access
    const prophecy = await prisma.prophecy.findFirst({
      where: { 
        id: prophecyId,
        workspaceId: { in: workspaceIds },
      },
      include: {
        steps: {
          orderBy: { stepOrder: 'asc' },
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found or access denied' }, { status: 404 });
    }

    // Use the prophecy's actual workspace
    const workspaceId = prophecy.workspaceId;

    // Parse version string (e.g., "1.2.3" or just "1")
    const versionParts = version.toString().split('.').map(Number);
    const major = versionParts[0] || 1;
    const minor = versionParts[1] || 0;
    const patch = versionParts[2] || 0;
    const versionString = `${major}.${minor}.${patch}`;

    // Check if this version already exists (promoting existing version)
    const existingVersion = await prisma.prophecyVersion.findFirst({
      where: {
        prophecyId,
        version: versionString,
      },
    });

    // Only validate steps if creating a NEW version (not promoting an existing one)
    if (!existingVersion) {
      // Validate that all enabled steps have passed testing
      const enabledSteps = prophecy.steps.filter(step => step.isEnabled);
      
      if (enabledSteps.length === 0) {
        return NextResponse.json(
          { error: 'Cannot publish: No enabled steps in this prophecy' },
          { status: 400 }
        );
      }

      const failedSteps = enabledSteps.filter(step => step.validationStatus === 'failed');
      if (failedSteps.length > 0) {
        const stepNames = failedSteps.map(s => s.stepName).join(', ');
        return NextResponse.json(
          { 
            error: `Cannot publish: ${failedSteps.length} step(s) have failed testing`,
            details: {
              failedCount: failedSteps.length,
              failedSteps: stepNames,
            }
          },
          { status: 400 }
        );
      }

      const untestedSteps = enabledSteps.filter(step => step.validationStatus !== 'validated');
      if (untestedSteps.length > 0) {
        const stepNames = untestedSteps.map(s => s.stepName).join(', ');
        return NextResponse.json(
          { 
            error: `Cannot publish: ${untestedSteps.length} step(s) have not passed testing`,
            details: {
              untestedCount: untestedSteps.length,
              untestedSteps: stepNames,
            }
          },
          { status: 400 }
        );
      }
    }

    // Find or create the environment
    let env: any;
    
    if (environmentId) {
      // Mobile: use environmentId directly
      env = await prisma.environment.findFirst({
        where: {
          id: environmentId,
          workspaceId,
        },
      });
      
      if (!env) {
        return NextResponse.json(
          { error: 'Environment not found or access denied' },
          { status: 404 }
        );
      }
    } else if (environment) {
      // Desktop: use environment slug
      env = await prisma.environment.findFirst({
        where: {
          workspaceId,
          slug: environment.toLowerCase(),
        },
      });

      if (!env) {
        // Create the environment if it doesn't exist
        const sortOrderMap: Record<string, number> = { dev: 1, test: 2, staging: 3, prod: 4, production: 4 };
        // Default isProduction based on common production environment names
        const productionNames = ['prod', 'production', 'live'];
        const slug = environment.toLowerCase();
        
        env = await prisma.environment.create({
          data: {
            workspaceId,
            name: environment.charAt(0).toUpperCase() + environment.slice(1).toLowerCase(),
            slug,
            sortOrder: sortOrderMap[slug] || 5,
            isProduction: productionNames.includes(slug) || slug.startsWith('prod-'),
          },
        });
      }
    } else {
      return NextResponse.json(
        { error: 'Either environment or environmentId must be provided' },
        { status: 400 }
      );
    }

    // Create workflow definition snapshot (only used if creating new version)
    const workflowDefinition = {
      steps: prophecy.steps.map((step: { id: string; stepName: string; description: string | null; stepOrder: number; language: string; code: string; isEnabled: boolean; validationStatus: string }) => ({
        id: step.id,
        name: step.stepName,
        description: step.description,
        order: step.stepOrder,
        language: step.language,
        code: step.code,
        isEnabled: step.isEnabled,
        validationStatus: step.validationStatus,
      })),
      publishedAt: new Date().toISOString(),
      environment: environment.toLowerCase(),
    };

    // Create or update ProphecyVersion
    let prophecyVersion = existingVersion;

    if (!prophecyVersion) {
      prophecyVersion = await prisma.prophecyVersion.create({
        data: {
          id: randomUUID(),
          prophecyId,
          version: versionString,
          major,
          minor,
          patch,
          status: 'published',
          workflowDefinition,
          createdByUserId: user.id,
          testedAt: new Date(),
        },
      });
    } else {
      // Update existing version
      prophecyVersion = await prisma.prophecyVersion.update({
        where: { id: prophecyVersion.id },
        data: {
          status: 'published',
          workflowDefinition,
          testedAt: new Date(),
        },
      });
    }

    // Mark any existing active deployment for this prophecy+environment as superseded
    await prisma.prophecyVersionDeployment.updateMany({
      where: {
        prophecyId,
        environmentId: env.id,
        status: 'active',
      },
      data: {
        status: 'superseded',
        supersededAt: new Date(),
      },
    });

    // Create the new deployment
    const deployment = await prisma.prophecyVersionDeployment.create({
      data: {
        id: randomUUID(),
        prophecyVersionId: prophecyVersion.id,
        prophecyId,
        environmentId: env.id,
        status: 'active',
        deployedByUserId: user.id,
      },
    });

    // Ensure at least one trigger exists for this environment
    const existingTrigger = await prisma.prophecyTrigger.findFirst({
      where: {
        prophecyId,
        environmentId: env.id,
      },
    });

    if (!existingTrigger) {
      // Auto-create a default API trigger for this environment
      await prisma.prophecyTrigger.create({
        data: {
          prophecyId,
          workspaceId,
          environmentId: env.id,
          triggerType: 'api',
          name: `API Trigger (${env.name})`,
          isEnabled: !env.isProduction, // Disabled by default for production
          apiPath: `${prophecyId}-${env.slug}`,
          apiKeyRequired: env.isProduction,
          responseMode: 'sync',
        },
      });
    }

    // Update prophecy status to 'active' if deployed (regardless of current status)
    // This ensures consistency: if a prophecy has any active deployment, it should be marked as active
    // This is important for mobile-created prophecies which may have been created with status 'draft'
    await prisma.prophecy.update({
      where: { id: prophecyId },
      data: { status: 'active' },
    });

    return NextResponse.json({
      success: true,
      deployment: {
        id: deployment.id,
        versionId: prophecyVersion.id,
        version: versionString,
        environment: env.name,
        environmentId: env.id,
        deployedAt: deployment.deployedAt,
      },
    });
  } catch (error) {
    console.error('Failed to publish prophecy:', error);
    return NextResponse.json(
      { error: 'Failed to publish prophecy' },
      { status: 500 }
    );
  }
}

/**
 * GET /api/prophecies/[id]/publish
 * Get deployment status for a prophecy
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId } = await params;

    // Get active deployments for this prophecy
    const deployments = await prisma.prophecyVersionDeployment.findMany({
      where: {
        prophecyId,
        status: 'active',
      },
      include: {
        version: true,
        environment: true,
        deployedBy: {
          select: { email: true },
        },
      },
      orderBy: {
        deployedAt: 'desc',
      },
    });

    // Transform to a more usable format
    const deploymentsByEnv: Record<string, {
      version: string;
      versionId: string;
      deployedAt: Date;
      deployedBy: string;
    }> = {};

    for (const dep of deployments as any[]) {
      const envSlug = dep.environment.slug.toLowerCase();
      deploymentsByEnv[envSlug] = {
        version: dep.version.version,
        versionId: dep.version.id,
        deployedAt: dep.deployedAt,
        deployedBy: dep.deployedBy.email,
      };
    }

    return NextResponse.json({
      prophecyId,
      deployments: deploymentsByEnv,
    });
  } catch (error) {
    console.error('Failed to get deployment status:', error);
    return NextResponse.json(
      { error: 'Failed to get deployment status' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/prophecies/[id]/publish
 * Remove/unpublish a prophecy from an environment
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: prophecyId } = await params;
    const { searchParams } = new URL(request.url);
    const environment = searchParams.get('environment');

    if (!environment) {
      return NextResponse.json(
        { error: 'Missing required parameter: environment' },
        { status: 400 }
      );
    }

    // Get the user with workspace memberships
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      include: {
        workspaceMemberships: {
          include: { workspace: true },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    if (user.workspaceMemberships.length === 0) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 404 });
    }

    const workspaceIds = user.workspaceMemberships.map(m => m.workspaceId);

    // Get the prophecy, verifying user has access
    const prophecy = await prisma.prophecy.findFirst({
      where: { 
        id: prophecyId,
        workspaceId: { in: workspaceIds },
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found or access denied' }, { status: 404 });
    }

    // Find the environment
    const env = await prisma.environment.findFirst({
      where: {
        workspaceId: prophecy.workspaceId,
        slug: environment.toLowerCase(),
      },
    });

    if (!env) {
      return NextResponse.json(
        { error: `Environment '${environment}' not found` },
        { status: 404 }
      );
    }

    // Mark all active deployments for this prophecy+environment as superseded
    const updateResult = await prisma.prophecyVersionDeployment.updateMany({
      where: {
        prophecyId,
        environmentId: env.id,
        status: 'active',
      },
      data: {
        status: 'superseded',
        supersededAt: new Date(),
      },
    });

    // Disable all triggers for this prophecy+environment
    await prisma.prophecyTrigger.updateMany({
      where: {
        prophecyId,
        environmentId: env.id,
        isEnabled: true,
      },
      data: {
        isEnabled: false,
      },
    });

    return NextResponse.json({
      success: true,
      message: `Prophecy removed from ${env.name}`,
      deploymentsRemoved: updateResult.count,
    });
  } catch (error) {
    console.error('Failed to unpublish prophecy:', error);
    return NextResponse.json(
      { error: 'Failed to unpublish prophecy' },
      { status: 500 }
    );
  }
}
