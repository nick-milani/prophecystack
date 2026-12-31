/**
 * PUT /api/mobile/prophecies/:id/display-mapping
 * 
 * Mobile version of display-mapping endpoint (uses token auth instead of session)
 * Save custom display mapping (optional - only if user customizes).
 */

import { NextRequest, NextResponse } from 'next/server';
import { verifyAccessToken } from '@/lib/auth-mobile';
import { prisma } from '@/lib/db/prisma';
import type { DisplayMapping } from '@/lib/output-schema/auto-assign';

interface RouteParams {
  params: Promise<{ id: string }>;
}

export async function PUT(request: NextRequest, { params }: RouteParams) {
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

    // Verify prophecy exists and user has access
    const prophecy = await prisma.prophecy.findFirst({
      where: {
        id: prophecyId,
        workspace: {
          memberships: {
            some: { userId: payload.sub },
          },
        },
      },
      select: { id: true, workspaceId: true },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Parse request body
    const body = await request.json();
    const mapping = body as DisplayMapping;

    // Validate mapping structure
    if (!mapping.style) {
      return NextResponse.json({ error: 'Style is required' }, { status: 400 });
    }

    // Save mapping
    const updated = await prisma.prophecy.update({
      where: { id: prophecyId },
      data: {
        outputMappingJson: mapping as any,
      },
      select: {
        id: true,
        name: true,
        description: true,
        settings: true,
        status: true,
        visibility: true,
        outputStyle: true,
      },
    });

    // Extract icon from settings
    const settings = updated.settings as Record<string, any> | null;
    const icon = settings?.icon || null;

    return NextResponse.json({
      id: updated.id,
      name: updated.name,
      description: updated.description,
      icon: icon,
      status: updated.status,
      visibility: updated.visibility,
      outputStyle: updated.outputStyle,
      message: 'Display mapping updated successfully',
    });
  } catch (error) {
    console.error('Error saving display mapping:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
