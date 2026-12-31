import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { inferOutputSchema } from '@/lib/output-schema/infer-schema';
import type { ProphecyOutputSchema } from '@/lib/types/output-schema';

/**
 * POST /api/prophecies/:id/generate-schema
 * 
 * Generate output schema for a prophecy based on its steps.
 * This is called after steps are created/updated.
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

    // Get prophecy with steps
    const prophecy = await prisma.prophecy.findFirst({
      where: {
        id: prophecyId,
        workspace: {
          memberships: {
            some: { userId: session.user.id },
          },
        },
      },
      include: {
        steps: {
          orderBy: { stepOrder: 'asc' },
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Generate schema from steps
    const schema = await inferOutputSchema(
      prophecy.name,
      prophecy.description || '',
      prophecy.steps.map(step => ({
        stepName: step.stepName,
        description: step.description || undefined,
        code: step.code || undefined,
        language: step.language || undefined,
      }))
    );

    // Update prophecy with schema
    await prisma.prophecy.update({
      where: { id: prophecyId },
      data: {
        outputSchemaJson: schema as any,
      },
    });

    return NextResponse.json({
      success: true,
      schema,
    });
  } catch (error: any) {
    console.error('[Generate Schema] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to generate schema' },
      { status: 500 }
    );
  }
}

/**
 * GET /api/prophecies/:id/generate-schema
 * 
 * Get the current schema for a prophecy.
 */
export async function GET(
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

    // Get prophecy
    const prophecy = await prisma.prophecy.findFirst({
      where: {
        id: prophecyId,
        workspace: {
          memberships: {
            some: { userId: session.user.id },
          },
        },
      },
      select: {
        id: true,
        outputSchemaJson: true,
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    const schema = prophecy.outputSchemaJson as ProphecyOutputSchema | null;

    return NextResponse.json({
      schema,
      hasSchema: schema !== null,
    });
  } catch (error: any) {
    console.error('[Get Schema] Error:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to get schema' },
      { status: 500 }
    );
  }
}
