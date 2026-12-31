/**
 * PUT /api/prophecies/:id/display-mapping
 * 
 * Save custom display mapping (optional - only if user customizes).
 * Simple field references, no template syntax.
 */

import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest, getAccessibleWorkspaces } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import type { DisplayMapping } from '@/lib/output-schema/auto-assign';

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const resolvedParams = await Promise.resolve(params);
    const prophecyId = resolvedParams.id;

    // Get accessible workspaces
    const accessibleWorkspaceIds = await getAccessibleWorkspaces(auth);

    // Verify prophecy exists and user has access
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      select: { id: true, workspaceId: true },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Check workspace access
    if (!accessibleWorkspaceIds.includes(prophecy.workspaceId)) {
      if (!auth.apiKey) {
        const membership = await prisma.workspaceMembership.findFirst({
          where: { userId: auth.userId, workspaceId: prophecy.workspaceId },
        });
        if (!membership) {
          return NextResponse.json({ error: 'Access denied' }, { status: 403 });
        }
      } else {
        return NextResponse.json({ error: 'Access denied' }, { status: 403 });
      }
    }

    // Parse request body
    const body = await req.json();
    const mapping = body as DisplayMapping;

    // Validate mapping structure
    if (!mapping.style) {
      return NextResponse.json({ error: 'Style is required' }, { status: 400 });
    }

    // Save mapping
    await prisma.prophecy.update({
      where: { id: prophecyId },
      data: {
        outputMappingJson: mapping as any,
      },
    });

    return NextResponse.json({
      success: true,
      mapping,
    });
  } catch (error) {
    console.error('Error saving display mapping:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
