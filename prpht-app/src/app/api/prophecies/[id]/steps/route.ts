import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest, checkPermission, getAccessibleWorkspaces } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { randomUUID } from 'crypto';
import { inferOutputSchema } from '@/lib/output-schema/infer-schema';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    // Check API permission
    if (auth.apiKey && !(await checkPermission(auth, 'api:read') || await checkPermission(auth, 'api:prophecies') || await checkPermission(auth, 'api:*'))) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }

    const resolvedParams = await Promise.resolve(params);
    const prophecyId = resolvedParams.id;

    // Get accessible workspaces
    const accessibleWorkspaceIds = await getAccessibleWorkspaces(auth);

    // Verify access
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      include: {
        workspace: true,
      },
    });

    if (!prophecy) {
      return NextResponse.json(
        { error: 'Prophecy not found' },
        { status: 404 }
      );
    }

    if (!accessibleWorkspaceIds.includes(prophecy.workspaceId)) {
      if (!auth.apiKey) {
        const membership = await prisma.workspaceMembership.findFirst({
          where: { userId: auth.userId, workspaceId: prophecy.workspaceId },
        });
        if (!membership) {
          return NextResponse.json(
            { error: 'Access denied' },
            { status: 403 }
          );
        }
      } else {
        return NextResponse.json(
          { error: 'Access denied' },
          { status: 403 }
        );
      }
    }

    const steps = await prisma.prophecyStep.findMany({
      where: { prophecyId: prophecyId },
      orderBy: { stepOrder: 'asc' },
    });

    const formatted = steps.map((step) => ({
      id: step.id,
      title: step.stepName,
      description: step.description || '',
      language: step.language,
      code: step.code,
      isEnabled: step.isEnabled,
      validationStatus: step.validationStatus,
      parallelGroupId: step.parallelGroupId,
      stepOrder: step.stepOrder,
      lastTestedAt: step.lastTestedAt,
    }));

    return NextResponse.json(formatted);
  } catch (error) {
    console.error('Error fetching steps:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    // Check API permission
    if (auth.apiKey && !(await checkPermission(auth, 'api:write') || await checkPermission(auth, 'api:prophecies') || await checkPermission(auth, 'api:*'))) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }

    const resolvedParams = await Promise.resolve(params);
    const prophecyId = resolvedParams.id;

    const body = await req.json();
    const { title, description, language, code, stepOrder } = body;

    // Get accessible workspaces
    const accessibleWorkspaceIds = await getAccessibleWorkspaces(auth);

    // Verify access
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      include: {
        workspace: true,
        versions: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json(
        { error: 'Prophecy not found' },
        { status: 404 }
      );
    }

    if (!accessibleWorkspaceIds.includes(prophecy.workspaceId)) {
      if (!auth.apiKey) {
        const membership = await prisma.workspaceMembership.findFirst({
          where: { userId: auth.userId, workspaceId: prophecy.workspaceId },
        });
        if (!membership) {
          return NextResponse.json(
            { error: 'Access denied' },
            { status: 403 }
          );
        }
      } else {
        return NextResponse.json(
          { error: 'Access denied' },
          { status: 403 }
        );
      }
    }

    const currentVersion = prophecy.versions[0];
    if (!currentVersion) {
      return NextResponse.json(
        { error: 'No version found' },
        { status: 400 }
      );
    }

    // Get max step order
    const maxOrder = await prisma.prophecyStep.findFirst({
      where: { prophecyId: prophecyId },
      orderBy: { stepOrder: 'desc' },
      select: { stepOrder: true },
    });

    const step = await prisma.prophecyStep.create({
      data: {
        id: randomUUID(),
        prophecyId: prophecyId,
        prophecyVersionId: currentVersion.id,
        stepName: title || 'Untitled Step',
        description: description || '',
        language: language || 'javascript',
        code: code || '',
        stepOrder: stepOrder ?? (maxOrder ? maxOrder.stepOrder + 1 : 0),
        isEnabled: true,
        validationStatus: 'untested',
        updatedAt: new Date(),
      },
    });

    // Automatically regenerate output schema after step is added
    try {
      const updatedProphecy = await prisma.prophecy.findUnique({
        where: { id: prophecyId },
        include: {
          steps: {
            orderBy: { stepOrder: 'asc' },
          },
        },
      });
      
      if (updatedProphecy) {
        const schema = await inferOutputSchema(
          updatedProphecy.name,
          updatedProphecy.description || '',
          updatedProphecy.steps.map(s => ({
            stepName: s.stepName,
            description: s.description || undefined,
            code: s.code || undefined,
            language: s.language || undefined,
          }))
        );
        
        await prisma.prophecy.update({
          where: { id: prophecyId },
          data: {
            outputSchemaJson: schema as any,
          },
        });
      }
    } catch (schemaError) {
      // Log but don't fail step creation if schema generation fails
      console.error('[steps] Failed to regenerate schema:', schemaError);
    }

    return NextResponse.json({
      id: step.id,
      title: step.stepName,
      description: step.description || '',
      language: step.language,
      code: step.code,
      isEnabled: step.isEnabled,
      validationStatus: step.validationStatus,
      parallelGroupId: step.parallelGroupId,
      stepOrder: step.stepOrder,
      lastTestedAt: step.lastTestedAt,
    });
  } catch (error) {
    console.error('Error creating step:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

