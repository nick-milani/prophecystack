import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * GET /api/workspace/api-keys/[id]
 * Get a specific API key's details
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    // Find the API key and verify access
    const apiKey = await prisma.prophecyApiKey.findUnique({
      where: { id },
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

    if (!apiKey || apiKey.workspace.memberships.length === 0) {
      return NextResponse.json({ error: 'API key not found' }, { status: 404 });
    }

    return NextResponse.json({
      id: apiKey.id,
      name: apiKey.name,
      keyPrefix: apiKey.keyPrefix,
      permissions: apiKey.permissions,
      rateLimit: apiKey.rateLimit,
      expiresAt: apiKey.expiresAt,
      lastUsedAt: apiKey.lastUsedAt,
      createdAt: apiKey.createdAt,
    });
  } catch (error) {
    console.error('Failed to fetch API key:', error);
    return NextResponse.json(
      { error: 'Failed to fetch API key' },
      { status: 500 }
    );
  }
}

/**
 * PUT /api/workspace/api-keys/[id]
 * Update an API key (name, permissions, rate limit, expiration)
 */
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();

    // Find the API key and verify access
    const existingKey = await prisma.prophecyApiKey.findUnique({
      where: { id },
      include: {
        workspace: {
          include: {
            memberships: {
              where: { 
                userId: session.user.id,
                role: { in: ['owner', 'admin'] },
              },
            },
          },
        },
      },
    });

    if (!existingKey || existingKey.workspace.memberships.length === 0) {
      return NextResponse.json(
        { error: 'API key not found or access denied' },
        { status: 404 }
      );
    }

    // Build update data
    const updateData: Record<string, unknown> = {};

    if (body.name !== undefined) updateData.name = body.name;
    if (body.permissions !== undefined) {
      updateData.permissions = body.permissions.filter(
        (p: string) => typeof p === 'string' && p.startsWith('trigger:')
      );
    }
    if (body.rateLimit !== undefined) updateData.rateLimit = body.rateLimit;
    if (body.expiresAt !== undefined) {
      updateData.expiresAt = body.expiresAt ? new Date(body.expiresAt) : null;
    }

    const apiKey = await prisma.prophecyApiKey.update({
      where: { id },
      data: updateData,
    });

    return NextResponse.json({
      id: apiKey.id,
      name: apiKey.name,
      keyPrefix: apiKey.keyPrefix,
      permissions: apiKey.permissions,
      rateLimit: apiKey.rateLimit,
      expiresAt: apiKey.expiresAt,
    });
  } catch (error) {
    console.error('Failed to update API key:', error);
    return NextResponse.json(
      { error: 'Failed to update API key' },
      { status: 500 }
    );
  }
}

/**
 * DELETE /api/workspace/api-keys/[id]
 * Delete an API key
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id } = await params;

    // Find the API key and verify access
    const existingKey = await prisma.prophecyApiKey.findUnique({
      where: { id },
      include: {
        workspace: {
          include: {
            memberships: {
              where: { 
                userId: session.user.id,
                role: { in: ['owner', 'admin'] },
              },
            },
          },
        },
      },
    });

    if (!existingKey || existingKey.workspace.memberships.length === 0) {
      return NextResponse.json(
        { error: 'API key not found or access denied' },
        { status: 404 }
      );
    }

    await prisma.prophecyApiKey.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, message: 'API key deleted' });
  } catch (error) {
    console.error('Failed to delete API key:', error);
    return NextResponse.json(
      { error: 'Failed to delete API key' },
      { status: 500 }
    );
  }
}
