import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { Prisma } from '@prisma/client';
import { inferOutputSchema } from '@/lib/output-schema/infer-schema';

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; stepId: string }> | { id: string; stepId: string } }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const resolvedParams = await Promise.resolve(params);
    const stepId = resolvedParams.stepId;

    const body = await req.json();

    // Verify access
    const step = await prisma.prophecyStep.findUnique({
      where: { id: stepId },
      include: {
        prophecy: {
          include: {
            workspace: {
              include: {
                memberships: {
                  where: { userId: session.user.id },
                },
              },
            },
          },
        },
      },
    });

    if (!step || step.prophecy.workspace.memberships.length === 0) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      );
    }

    const updated = await prisma.prophecyStep.update({
      where: { id: stepId },
      data: {
        ...(body.title && { stepName: body.title }),
        ...(body.description !== undefined && { description: body.description }),
        ...(body.language && { language: body.language }),
        ...(body.code !== undefined && { code: body.code }),
        ...(body.isEnabled !== undefined && { isEnabled: body.isEnabled }),
        ...(body.validationStatus && { validationStatus: body.validationStatus }),
        ...(body.parallelGroupId !== undefined && { parallelGroupId: body.parallelGroupId }),
        ...(body.stepOrder !== undefined && { stepOrder: body.stepOrder }),
        ...('testInput' in body && { testInput: body.testInput === null ? Prisma.JsonNull : body.testInput }),
        ...('metadata' in body && { metadata: body.metadata === null ? Prisma.JsonNull : body.metadata }),
      },
    });

    // Regenerate schema if step code/description changed (affects output)
    if (body.code !== undefined || body.description !== undefined || body.title) {
      try {
        const updatedProphecy = await prisma.prophecy.findUnique({
          where: { id: step.prophecyId },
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
            where: { id: step.prophecyId },
            data: {
              outputSchemaJson: schema as any,
            },
          });
        }
      } catch (schemaError) {
        // Log but don't fail step update if schema generation fails
        console.error('[step update] Failed to regenerate schema:', schemaError);
      }
    }

    return NextResponse.json({
      id: updated.id,
      title: updated.stepName,
      description: updated.description || '',
      language: updated.language,
      code: updated.code,
      isEnabled: updated.isEnabled,
      validationStatus: updated.validationStatus,
      parallelGroupId: updated.parallelGroupId,
      stepOrder: updated.stepOrder,
      lastTestedAt: updated.lastTestedAt,
      testInput: updated.testInput,
      metadata: updated.metadata,
    });
  } catch (error) {
    console.error('Error updating step:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; stepId: string }> | { id: string; stepId: string } }
) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const resolvedParams = await Promise.resolve(params);
    const stepId = resolvedParams.stepId;

    // Verify access
    const step = await prisma.prophecyStep.findUnique({
      where: { id: stepId },
      include: {
        prophecy: {
          include: {
            workspace: {
              include: {
                memberships: {
                  where: { userId: session.user.id },
                },
              },
            },
          },
        },
      },
    });

    if (!step || step.prophecy.workspace.memberships.length === 0) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      );
    }

    await prisma.prophecyStep.delete({
      where: { id: stepId },
    });

    // Regenerate schema after step deletion
    try {
      const updatedProphecy = await prisma.prophecy.findUnique({
        where: { id: step.prophecyId },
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
          where: { id: step.prophecyId },
          data: {
            outputSchemaJson: schema as any,
          },
        });
      }
    } catch (schemaError) {
      // Log but don't fail step deletion if schema generation fails
      console.error('[step delete] Failed to regenerate schema:', schemaError);
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting step:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

