import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest, checkPermission, getAccessibleWorkspaces } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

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

    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      include: {
        workspace: true,
        runs: {
          orderBy: { startedAt: 'desc' },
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

    // Check workspace access
    if (!accessibleWorkspaceIds.includes(prophecy.workspaceId)) {
      // For session auth, also verify membership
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

    return NextResponse.json({
      id: prophecy.id,
      name: prophecy.name,
      description: prophecy.description || '',
      workspace: prophecy.workspace.name,
      workspaceId: prophecy.workspaceId,
      status: prophecy.status,
      tags: [],
      lastRun: prophecy.runs[0]?.startedAt || null,
      successRate: 0,
      createdAt: prophecy.createdAt,
      updatedAt: prophecy.updatedAt,
    });
  } catch (error) {
    console.error('Error fetching prophecy:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function PUT(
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
    const { name, description, status, outputStyle, outputMapping } = body;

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

    // Validate mapping if provided (v2)
    let validationResult = null;
    if (outputMapping && typeof outputMapping === 'object' && 'version' in outputMapping && outputMapping.version === 2) {
      const { validateMapping } = await import('@/lib/output-schema/validate');
      const prophecyForValidation = await prisma.prophecy.findUnique({
        where: { id: prophecyId },
        select: { outputSchemaJson: true },
      });
      const schema = prophecyForValidation?.outputSchemaJson as any;
      validationResult = validateMapping(outputMapping as any, schema);
    }

    const updated = await prisma.prophecy.update({
      where: { id: prophecyId },
      data: {
        ...(name && { name }),
        ...(description !== undefined && { description }),
        ...(status && { status }),
        ...(outputStyle && { outputStyle }),
        ...(outputMapping !== undefined && { outputMappingJson: outputMapping as any }),
        ...(outputStyle !== undefined && { outputStyle }),
      },
      include: {
        workspace: true,
      },
    });

    return NextResponse.json({
      id: updated.id,
      name: updated.name,
      description: updated.description || '',
      workspace: updated.workspace.name,
      workspaceId: updated.workspaceId,
      status: updated.status,
      tags: [],
      lastRun: null,
      successRate: 0,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    });
  } catch (error) {
    console.error('Error updating prophecy:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    // Check API permission - delete requires write access
    if (auth.apiKey && !(await checkPermission(auth, 'api:write') || await checkPermission(auth, 'api:prophecies') || await checkPermission(auth, 'api:*'))) {
      return NextResponse.json({ error: 'Insufficient permissions' }, { status: 403 });
    }

    const resolvedParams = await Promise.resolve(params);
    const prophecyId = resolvedParams.id;
    
    const searchParams = req.nextUrl.searchParams;
    const hardDelete = searchParams.get('hard') === 'true';

    // Get accessible workspaces
    const accessibleWorkspaceIds = await getAccessibleWorkspaces(auth);

    // Verify access (admin/owner required for session, API keys with write permission can delete)
    const prophecy = await prisma.prophecy.findUnique({
      where: { id: prophecyId },
      include: {
        workspace: true,
        triggers: {
          where: { isEnabled: true },
          select: { id: true, environmentId: true },
        },
      },
    });

    if (!prophecy) {
      return NextResponse.json(
        { error: 'Prophecy not found' },
        { status: 404 }
      );
    }

    // For API keys, check workspace access
    if (auth.apiKey && !accessibleWorkspaceIds.includes(prophecy.workspaceId)) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      );
    }

    // For session auth, require admin/owner
    if (!auth.apiKey) {
      const membership = await prisma.workspaceMembership.findFirst({
        where: { userId: auth.userId, workspaceId: prophecy.workspaceId, role: { in: ['owner', 'admin'] } },
      });
      if (!membership) {
        return NextResponse.json(
          { error: 'Admin access required to delete prophecies' },
          { status: 403 }
        );
      }
    }

    if (hardDelete) {
      // Hard delete - actually remove from database (admin only, for already soft-deleted)
      if (!prophecy.deletedAt) {
        return NextResponse.json(
          { error: 'Can only hard delete prophecies that are already in trash' },
          { status: 400 }
        );
      }
      await prisma.prophecy.delete({
        where: { id: prophecyId },
      });
      return NextResponse.json({ success: true, action: 'hard_deleted' });
    }

    // Soft delete - set deletedAt timestamp
    await prisma.prophecy.update({
      where: { id: prophecyId },
      data: { 
        deletedAt: new Date(),
        status: 'deleted',
      },
    });

    // Also disable all triggers
    await prisma.prophecyTrigger.updateMany({
      where: { prophecyId },
      data: { isEnabled: false },
    });

    return NextResponse.json({ success: true, action: 'soft_deleted' });
  } catch (error) {
    console.error('Error deleting prophecy:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function PATCH(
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
    const { action, outputStyle } = body;

    // Get accessible workspaces
    const accessibleWorkspaceIds = await getAccessibleWorkspaces(auth);

    // Verify access (admin/owner required for restore)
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

    // For API keys, check workspace access
    if (auth.apiKey && !accessibleWorkspaceIds.includes(prophecy.workspaceId)) {
      return NextResponse.json(
        { error: 'Access denied' },
        { status: 403 }
      );
    }

    // For session auth, require admin/owner for restore, but allow member updates for other fields
    if (!auth.apiKey && action === 'restore') {
      const membership = await prisma.workspaceMembership.findFirst({
        where: { userId: auth.userId, workspaceId: prophecy.workspaceId, role: { in: ['owner', 'admin'] } },
      });
      if (!membership) {
        return NextResponse.json(
          { error: 'Admin access required' },
          { status: 403 }
        );
      }
    }

    // Handle restore action
    if (action === 'restore') {
      if (!prophecy.deletedAt) {
        return NextResponse.json(
          { error: 'Prophecy is not deleted' },
          { status: 400 }
        );
      }

      await prisma.prophecy.update({
        where: { id: prophecyId },
        data: { 
          deletedAt: null,
          status: 'draft', // Reset to draft after restore
        },
      });

      return NextResponse.json({ success: true, action: 'restored' });
    }

    // Handle field updates (like outputStyle)
    const updateData: any = {};
    if (outputStyle !== undefined) {
      updateData.outputStyle = outputStyle;
    }

    if (Object.keys(updateData).length === 0) {
      return NextResponse.json({ error: 'No valid fields to update' }, { status: 400 });
    }

    const updated = await prisma.prophecy.update({
      where: { id: prophecyId },
      data: updateData,
      include: {
        workspace: true,
      },
    });

    return NextResponse.json({
      id: updated.id,
      name: updated.name,
      description: updated.description || '',
      workspace: updated.workspace.name,
      workspaceId: updated.workspaceId,
      status: updated.status,
      outputStyle: updated.outputStyle,
      tags: [],
      lastRun: null,
      successRate: 0,
      createdAt: updated.createdAt,
      updatedAt: updated.updatedAt,
    });
  } catch (error) {
    console.error('Error patching prophecy:', error);
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

