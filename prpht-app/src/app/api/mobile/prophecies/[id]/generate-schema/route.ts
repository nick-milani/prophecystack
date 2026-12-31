/**
 * POST /api/mobile/prophecies/:id/generate-schema
 *
 * Mobile version of generate-schema endpoint (uses token auth instead of session)
 * Generate output schema for a prophecy based on its steps.
 */

import { NextRequest, NextResponse } from 'next/server';
import { verifyAccessToken } from '@/lib/auth-mobile';
import { prisma } from '@/lib/db/prisma';
import { inferOutputSchema } from '@/lib/output-schema/infer-schema';
import type { ProphecyOutputSchema } from '@/lib/types/output-schema';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const { id: prophecyId } = await params;
    
    // Verify auth
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.substring(7);
    const payload = await verifyAccessToken(token);
    if (!payload?.sub) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get prophecy with steps
    const prophecy = await prisma.prophecy.findFirst({
      where: {
        id: prophecyId,
        workspace: {
          memberships: {
            some: { userId: payload.sub },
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
 * GET /api/mobile/prophecies/:id/generate-schema
 * 
 * Get the current schema for a prophecy.
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const { id: prophecyId } = await params;
    
    // Verify auth
    const authHeader = request.headers.get('authorization');
    if (!authHeader?.startsWith('Bearer ')) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const token = authHeader.substring(7);
    const payload = await verifyAccessToken(token);
    if (!payload?.sub) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Get prophecy
    const prophecy = await prisma.prophecy.findFirst({
      where: {
        id: prophecyId,
        workspace: {
          memberships: {
            some: { userId: payload.sub },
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
