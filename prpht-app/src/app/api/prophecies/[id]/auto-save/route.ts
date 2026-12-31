import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

/**
 * POST /api/prophecies/[id]/auto-save
 * Auto-save prophecy edits and create version snapshots
 * Throttled to max once per 30 seconds (like docs products)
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
        steps: {
          orderBy: { stepOrder: 'asc' },
        },
        versions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
        edits: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!prophecy || prophecy.workspace.memberships.length === 0) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      );
    }

    // Check if we should create a new version snapshot
    // Throttle: only create snapshot if last edit was more than 30 seconds ago
    const lastEdit = prophecy.edits[0];
    const now = new Date();
    const thirtySecondsAgo = new Date(now.getTime() - 30 * 1000);
    
    const shouldCreateSnapshot = !lastEdit || lastEdit.createdAt < thirtySecondsAgo;

    // Create workflow snapshot
    const workflowSnapshot = {
      steps: prophecy.steps.map(step => ({
        id: step.id,
        name: step.stepName,
        description: step.description,
        order: step.stepOrder,
        language: step.language,
        code: step.code,
        isEnabled: step.isEnabled,
        validationStatus: step.validationStatus,
        parallelGroupId: step.parallelGroupId,
      })),
      savedAt: now.toISOString(),
    };

    // Always create a ProphecyEdit (for edit history)
    const edit = await prisma.prophecyEdit.create({
      data: {
        prophecyId,
        createdByUserId: session.user.id,
        workflowSnapshot,
      },
    });

    let newVersion = null;

    // Only create/increment version if throttling allows it
    if (shouldCreateSnapshot) {
      // Get current version or default to 0.1.0
      const currentVersion = prophecy.versions[0];
      let major = 0;
      let minor = 1;
      let patch = 0;

      if (currentVersion) {
        // Parse existing version
        const parts = currentVersion.version.split('.').map(Number);
        major = parts[0] || 0;
        minor = parts[1] || 1;
        patch = parts[2] || 0;
        
        // Increment patch version (smallest number)
        patch += 1;
      }

      const versionString = `${major}.${minor}.${patch}`;

      // Create new ProphecyVersion
      newVersion = await prisma.prophecyVersion.create({
        data: {
          prophecyId,
          version: versionString,
          major,
          minor,
          patch,
          status: 'draft',
          workflowDefinition: workflowSnapshot,
          createdByUserId: session.user.id,
        },
      });

      // Link the edit to the version
      await prisma.prophecyEdit.update({
        where: { id: edit.id },
        data: { prophecyVersionId: newVersion.id },
      });

      // Update prophecy's updatedAt timestamp
      await prisma.prophecy.update({
        where: { id: prophecyId },
        data: { updatedAt: now },
      });
    }

    return NextResponse.json({
      success: true,
      editId: edit.id,
      versionId: newVersion?.id || null,
      version: newVersion?.version || null,
      snapshotCreated: shouldCreateSnapshot,
    });
  } catch (error) {
    console.error('Error auto-saving prophecy:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
