import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { generateApiKey, isValidPermission } from '@/lib/api-keys';
import { randomUUID } from 'crypto';

/**
 * GET /api/workspace/api-keys
 * List all API keys for the current workspace
 */
export async function GET(request: NextRequest) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const workspaceId = searchParams.get('workspaceId');

    if (!workspaceId) {
      return NextResponse.json(
        { error: 'workspaceId query parameter required' },
        { status: 400 }
      );
    }

    // Verify user has access to workspace
    const membership = await prisma.workspaceMembership.findFirst({
      where: {
        workspaceId,
        userId: session.user.id,
      },
    });

    if (!membership) {
      return NextResponse.json({ error: 'Access denied' }, { status: 403 });
    }

    // Get API keys (don't return the actual hash)
    const apiKeys = await prisma.prophecyApiKey.findMany({
      where: { workspaceId },
      select: {
        id: true,
        name: true,
        keyPrefix: true,
        permissions: true,
        rateLimit: true,
        expiresAt: true,
        lastUsedAt: true,
        createdAt: true,
        createdByUserId: true,
        createdBy: {
          select: {
            id: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    return NextResponse.json(apiKeys);
  } catch (error) {
    console.error('Failed to fetch API keys:', error);
    return NextResponse.json(
      { error: 'Failed to fetch API keys' },
      { status: 500 }
    );
  }
}

/**
 * POST /api/workspace/api-keys
 * Create a new API key
 */
export async function POST(request: NextRequest) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await request.json();
    const { workspaceId, name, permissions, rateLimit, expiresAt } = body;

    if (!workspaceId || !name) {
      return NextResponse.json(
        { error: 'workspaceId and name are required' },
        { status: 400 }
      );
    }

    // Verify user has access to workspace (must be owner or admin)
    const membership = await prisma.workspaceMembership.findFirst({
      where: {
        workspaceId,
        userId: session.user.id,
        role: { in: ['owner', 'admin'] },
      },
    });

    if (!membership) {
      return NextResponse.json(
        { error: 'Access denied - must be owner or admin' },
        { status: 403 }
      );
    }

    // Generate the API key
    const { key, hash, prefix } = generateApiKey();

    // Validate permissions format - support both trigger and api permissions
    const validPermissions = (permissions || ['api:*']).filter(
      (p: string) => typeof p === 'string' && isValidPermission(p)
    );

    // Create the API key record
    const apiKey = await prisma.prophecyApiKey.create({
      data: {
        id: randomUUID(),
        workspaceId,
        createdByUserId: session.user.id,
        name,
        keyHash: hash,
        keyPrefix: prefix,
        permissions: validPermissions,
        rateLimit: rateLimit || null,
        expiresAt: expiresAt ? new Date(expiresAt) : null,
      },
    });

    // Return the key only once - it cannot be retrieved later
    return NextResponse.json({
      id: apiKey.id,
      name: apiKey.name,
      key, // Only returned on creation!
      keyPrefix: apiKey.keyPrefix,
      permissions: apiKey.permissions,
      rateLimit: apiKey.rateLimit,
      expiresAt: apiKey.expiresAt,
      createdAt: apiKey.createdAt,
      message: 'API key created. Save this key - it will not be shown again!',
    }, { status: 201 });
  } catch (error) {
    console.error('Failed to create API key:', error);
    return NextResponse.json(
      { error: 'Failed to create API key' },
      { status: 500 }
    );
  }
}
