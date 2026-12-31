import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

/**
 * POST /api/prophecies/[id]/restore
 * Restore code from a ProphecyEdit or ProphecyVersion
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const resolvedParams = await Promise.resolve(params);
    const prophecyId = resolvedParams.id;
    const body = await req.json();
    const { editId, versionId } = body;

    if (!editId && !versionId) {
      return NextResponse.json(
        { error: 'Either editId or versionId is required' },
        { status: 400 }
      );
    }

    // Verify access to the prophecy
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

    if (!prophecy || prophecy.workspace.memberships.length === 0) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      );
    }

    let workflowSnapshot: any = null;

    // Get workflow snapshot from either edit or version
    if (editId) {
      const edit = await prisma.prophecyEdit.findUnique({
        where: { id: editId },
        include: {
          prophecy: true,
        },
      });

      if (!edit || edit.prophecyId !== prophecyId) {
        return NextResponse.json(
          { error: 'Edit not found' },
          { status: 404 }
        );
      }

      workflowSnapshot = edit.workflowSnapshot as any;
    } else if (versionId) {
      const version = await prisma.prophecyVersion.findUnique({
        where: { id: versionId },
        include: {
          prophecy: true,
        },
      });

      if (!version || version.prophecyId !== prophecyId) {
        return NextResponse.json(
          { error: 'Version not found' },
          { status: 404 }
        );
      }

      workflowSnapshot = version.workflowDefinition as any;
    }

    if (!workflowSnapshot || !workflowSnapshot.steps) {
      return NextResponse.json(
        { error: 'No workflow snapshot found' },
        { status: 404 }
      );
    }

    // Get current steps
    const currentSteps = await prisma.prophecyStep.findMany({
      where: { prophecyId },
      orderBy: { stepOrder: 'asc' },
    });

    // Restore code for each step in the snapshot
    const restoredSteps: string[] = [];
    const snapshotSteps = workflowSnapshot.steps as Array<{
      id: string;
      name: string;
      code: string;
      language?: string;
      description?: string;
      order?: number;
      isEnabled?: boolean;
      validationStatus?: string;
    }>;

    for (const snapshotStep of snapshotSteps) {
      // Try to find matching step by ID first, then by order/name
      let matchingStep = currentSteps.find(s => s.id === snapshotStep.id);
      
      if (!matchingStep && snapshotStep.order !== undefined) {
        // Match by order if ID doesn't match
        matchingStep = currentSteps.find(s => s.stepOrder === snapshotStep.order);
      }

      if (matchingStep) {
        // Update existing step with restored code
        await prisma.prophecyStep.update({
          where: { id: matchingStep.id },
          data: {
            code: snapshotStep.code,
            ...(snapshotStep.language && { language: snapshotStep.language }),
            ...(snapshotStep.description !== undefined && { description: snapshotStep.description }),
            ...(snapshotStep.isEnabled !== undefined && { isEnabled: snapshotStep.isEnabled }),
            ...(snapshotStep.validationStatus && { validationStatus: snapshotStep.validationStatus }),
          },
        });
        restoredSteps.push(matchingStep.id);
      } else {
        // Step doesn't exist anymore - skip it
        console.warn(`Step ${snapshotStep.id} from snapshot not found in current steps`);
      }
    }

    // Create a new edit record for this restore action
    await prisma.prophecyEdit.create({
      data: {
        prophecyId,
        createdByUserId: session.user.id,
        workflowSnapshot: {
          steps: currentSteps.map(step => ({
            id: step.id,
            name: step.stepName,
            description: step.description,
            order: step.stepOrder,
            language: step.language,
            code: step.code,
            isEnabled: step.isEnabled,
            validationStatus: step.validationStatus,
          })),
          restoredAt: new Date().toISOString(),
          restoredFrom: editId ? 'edit' : 'version',
          restoredFromId: editId || versionId,
        },
      },
    });

    return NextResponse.json({
      success: true,
      restoredSteps: restoredSteps.length,
      message: `Restored code for ${restoredSteps.length} step(s)`,
    });
  } catch (error) {
    console.error('Error restoring code:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
