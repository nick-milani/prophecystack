/**
 * API for copying an integration to another workspace
 * 
 * POST - Copy integration (and optionally credentials) to a different workspace
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { randomUUID } from 'crypto';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * Copy an integration to another workspace
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: integrationId } = await params;
    const body = await request.json();
    const { targetWorkspaceId, copyCredentials = false } = body;

    if (!targetWorkspaceId) {
      return NextResponse.json(
        { error: 'targetWorkspaceId is required' },
        { status: 400 }
      );
    }

    // Get source integration with credentials
    const sourceIntegration = await prisma.integrationAccount.findFirst({
      where: {
        id: integrationId,
        workspace: {
          memberships: {
            some: { 
              userId: session.user.id,
              role: { in: ['owner', 'admin'] },
            },
          },
        },
      },
      include: {
        workspace: { select: { id: true, name: true } },
        credentials: copyCredentials ? {
          include: {
            environment: { select: { slug: true } },
          },
        } : false,
      },
    });

    if (!sourceIntegration) {
      return NextResponse.json(
        { error: 'Integration not found or admin access required' },
        { status: 404 }
      );
    }

    // Verify user has admin access to target workspace
    const targetWorkspace = await prisma.workspace.findFirst({
      where: {
        id: targetWorkspaceId,
        memberships: {
          some: {
            userId: session.user.id,
            role: { in: ['owner', 'admin'] },
          },
        },
      },
      include: {
        environments: { select: { id: true, slug: true } },
      },
    });

    if (!targetWorkspace) {
      return NextResponse.json(
        { error: 'Target workspace not found or admin access required' },
        { status: 404 }
      );
    }

    if (sourceIntegration.workspaceId === targetWorkspaceId) {
      return NextResponse.json(
        { error: 'Cannot copy integration to the same workspace' },
        { status: 400 }
      );
    }

    // Check if integration with same provider already exists in target
    const existingIntegration = await prisma.integrationAccount.findFirst({
      where: {
        workspaceId: targetWorkspaceId,
        provider: sourceIntegration.provider,
      },
    });

    if (existingIntegration) {
      return NextResponse.json(
        { error: `${sourceIntegration.displayName} already exists in ${targetWorkspace.name}` },
        { status: 409 }
      );
    }

    // Create the new integration
    const newIntegration = await prisma.integrationAccount.create({
      data: {
        id: randomUUID(),
        workspaceId: targetWorkspaceId,
        provider: sourceIntegration.provider,
        displayName: sourceIntegration.displayName,
        description: sourceIntegration.description,
        connectionMethod: sourceIntegration.connectionMethod,
        oauthMetadata: sourceIntegration.oauthMetadata || undefined,
        isActive: true,
      },
    });

    // Optionally copy credentials (map by environment slug)
    let credentialsCopied = 0;
    if (copyCredentials && sourceIntegration.credentials && Array.isArray(sourceIntegration.credentials)) {
      const targetEnvMap = new Map(
        targetWorkspace.environments.map((e) => [e.slug, e.id])
      );

      for (const sourceCred of sourceIntegration.credentials) {
        // Get environment slug - need to handle the included relation
        const envSlug = (sourceCred as any).environment?.slug;
        const targetEnvId = envSlug ? targetEnvMap.get(envSlug) : undefined;
        if (targetEnvId && sourceCred.credentialsRef) {
          await prisma.integrationCredential.create({
            data: {
              id: randomUUID(),
              integrationAccountId: newIntegration.id,
              environmentId: targetEnvId,
              workspaceId: targetWorkspaceId,
              credentialsRef: sourceCred.credentialsRef,
              connectionMethod: sourceCred.connectionMethod,
              oauthRefreshTokenRef: sourceCred.oauthRefreshTokenRef,
              externalAccountId: sourceCred.externalAccountId,
              permissions: sourceCred.permissions ? sourceCred.permissions : undefined,
              status: 'active',
            },
          });
          credentialsCopied++;
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: `${sourceIntegration.displayName} copied to ${targetWorkspace.name}${
        credentialsCopied > 0 ? ` with ${credentialsCopied} credential(s)` : ''
      }`,
      integrationId: newIntegration.id,
    });

  } catch (error) {
    console.error('Error copying integration:', error);
    return NextResponse.json(
      { error: 'Failed to copy integration' },
      { status: 500 }
    );
  }
}
