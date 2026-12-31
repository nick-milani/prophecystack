import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Handle both sync and async params (Next.js 15 compatibility)
    const resolvedParams = await Promise.resolve(params);
    const prophecyId = resolvedParams.id;

    if (!prophecyId) {
      return NextResponse.json({ error: 'Prophecy ID is required' }, { status: 400 });
    }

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
        versions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        steps: {
          orderBy: { stepOrder: 'asc' },
        },
        edits: {
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
        deployments: {
          where: { status: 'active' },
          include: {
            environment: true,
            version: true,
          },
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json(
        { error: 'Prophecy not found' },
        { status: 404 }
      );
    }

    if (prophecy.workspace.memberships.length === 0) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      );
    }

    const currentVersion = prophecy.versions[0];
    const deployedVersions: Record<string, number> = {};

    prophecy.deployments.forEach((deployment: any) => {
      // Parse version string to number for frontend compatibility
      const versionStr = deployment.version?.version || currentVersion?.version || '1.0.0';
      const versionNum = parseFloat(versionStr.split('.')[0] + '.' + (versionStr.split('.')[1] || '0'));
      deployedVersions[deployment.environment.slug] = versionNum;
    });

    // Transform steps to match frontend format
    const steps = prophecy.steps.map((step: any) => ({
      id: step.id,
      title: step.stepName,
      description: step.description || '',
      language: step.language,
      code: step.code,
      isEnabled: step.isEnabled,
      validationStatus: step.validationStatus,
      parallelGroupId: step.parallelGroupId,
      stepLabel: '', // Will be calculated on frontend
      stepOrder: step.stepOrder,
      lastTestedAt: step.lastTestedAt,
      testInput: step.testInput, // Preserve test input data
    }));

    // Transform edit history
    const editHistory = prophecy.edits.map((edit: any) => ({
      id: edit.id,
      description: `Edit at ${edit.createdAt.toISOString()}`,
      version: edit.version?.version || currentVersion?.version || '0.1.0',
      timestamp: edit.createdAt,
      versionId: edit.prophecyVersionId,
    }));

    // Extract template info from settings
    const settings = prophecy.settings as Record<string, unknown> | null;
    const templateId = settings?.templateId as string | undefined;
    const isFromTemplate = !!templateId;
    
    // Extract output mapping from settings
    const outputMapping = prophecy.outputMappingJson as Record<string, unknown> | null;
    
    // Extract output schema (v2)
    const outputSchema = prophecy.outputSchemaJson as Record<string, unknown> | null;

    return NextResponse.json({
      prophecy: {
        id: prophecy.id,
        name: prophecy.name,
        description: prophecy.description || '',
        workspace: prophecy.workspace.name,
        workspaceId: prophecy.workspaceId,
        status: prophecy.status,
        outputStyle: prophecy.outputStyle || 'text',
        templateId: templateId,
        isFromTemplate: isFromTemplate,
        outputMapping: outputMapping,
        outputSchema: outputSchema,
        tags: [],
        lastRun: null,
        successRate: 0,
        createdAt: prophecy.createdAt,
        updatedAt: prophecy.updatedAt,
      },
      workspace: {
        id: prophecy.workspace.id,
        name: prophecy.workspace.name,
        description: prophecy.workspace.slug,
      },
      steps,
      version: currentVersion?.version || '0.1.0',
      deployedVersions,
      editHistory,
    });
  } catch (error) {
    console.error('Error fetching builder data:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

