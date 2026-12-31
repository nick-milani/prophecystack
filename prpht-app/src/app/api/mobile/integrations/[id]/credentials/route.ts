import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { encryptCredential } from '@/lib/crypto';
import { randomUUID } from 'crypto';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/mobile/integrations/[id]/credentials
 * Save credentials for an integration in a specific environment
 */
export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: integrationId } = await params;
    const body = await req.json();
    const { environmentId, credentials } = body;

    if (!environmentId || !credentials) {
      return NextResponse.json(
        { error: 'environmentId and credentials are required' },
        { status: 400 }
      );
    }

    // Get user's workspace
    const membership = await prisma.workspaceMembership.findFirst({
      where: { userId: auth.userId },
      select: { workspaceId: true },
    });

    if (!membership) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 404 });
    }

    // Verify integration access
    const integration = await prisma.integrationAccount.findFirst({
      where: {
        id: integrationId,
        workspaceId: membership.workspaceId,
      },
    });

    if (!integration) {
      return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
    }

    // Verify environment access
    const environment = await prisma.environment.findFirst({
      where: {
        id: environmentId,
        workspaceId: membership.workspaceId,
      },
    });

    if (!environment) {
      return NextResponse.json({ error: 'Environment not found' }, { status: 404 });
    }

    const workspaceId = membership.workspaceId;

    // Encrypt credentials (support both single key and multi-field object)
    const credentialsJson = typeof credentials === 'string' 
      ? JSON.stringify({ api_key: credentials })
      : JSON.stringify(credentials);
    
    const encryptedCredentials = encryptCredential(credentialsJson);

    // Find existing credential for this integration + environment
    const existingCredential = await prisma.integrationCredential.findFirst({
      where: {
        integrationAccountId: integrationId,
        environmentId,
      },
    });

    if (existingCredential) {
      // Update existing credential
      await prisma.integrationCredential.update({
        where: { id: existingCredential.id },
        data: {
          credentialsRef: encryptedCredentials,
          status: 'active',
          connectionMethod: integration.connectionMethod || 'api_key',
          lastVerifiedAt: new Date(),
        },
      });
    } else {
      // Create new credential
      await prisma.integrationCredential.create({
        data: {
          id: randomUUID(),
          integrationAccountId: integrationId,
          environmentId,
          workspaceId,
          credentialsRef: encryptedCredentials,
          status: 'active',
          connectionMethod: integration.connectionMethod || 'api_key',
          lastVerifiedAt: new Date(),
        },
      });
    }

    // Return masked credentials for confirmation
    const maskedCredentials: Record<string, string> = {};
    const credObj = typeof credentials === 'string' 
      ? { api_key: credentials }
      : credentials;
    
    for (const [key, value] of Object.entries(credObj)) {
      const str = String(value);
      maskedCredentials[key] = str.length > 4 
        ? `${str.substring(0, 2)}${'•'.repeat(str.length - 4)}${str.substring(str.length - 2)}`
        : '••••';
    }

    return NextResponse.json({
      success: true,
      maskedCredentials,
    });
  } catch (error) {
    console.error('Error saving credentials:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * DELETE /api/mobile/integrations/[id]/credentials
 * Remove credentials for an integration in a specific environment
 */
export async function DELETE(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: integrationId } = await params;
    const { searchParams } = new URL(req.url);
    const environmentId = searchParams.get('environmentId');

    if (!environmentId) {
      return NextResponse.json(
        { error: 'environmentId query parameter is required' },
        { status: 400 }
      );
    }

    // Get user's workspace
    const membership = await prisma.workspaceMembership.findFirst({
      where: { userId: auth.userId },
      select: { workspaceId: true },
    });

    if (!membership) {
      return NextResponse.json({ error: 'No workspace found' }, { status: 404 });
    }

    // Verify environment access
    const environment = await prisma.environment.findFirst({
      where: {
        id: environmentId,
        workspaceId: membership.workspaceId,
      },
    });

    if (!environment) {
      return NextResponse.json({ error: 'Environment not found' }, { status: 404 });
    }

    // Delete credential
    await prisma.integrationCredential.deleteMany({
      where: {
        integrationAccountId: integrationId,
        environmentId,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Error deleting credentials:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
