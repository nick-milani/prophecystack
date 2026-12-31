import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { decryptCredential } from '@/lib/crypto';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * POST /api/mobile/integrations/[id]/test
 * Test connection for an integration in a specific environment
 */
export async function POST(req: NextRequest, { params }: RouteParams) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const { id: integrationId } = await params;
    const body = await req.json();
    const { environmentId } = body;

    if (!environmentId) {
      return NextResponse.json(
        { error: 'environmentId is required' },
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

    // Get integration with metadata
    const integration = await prisma.integrationAccount.findFirst({
      where: {
        id: integrationId,
        workspaceId: membership.workspaceId,
      },
    });

    if (!integration) {
      return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
    }

    // Get credential for this environment
    const credential = await prisma.integrationCredential.findFirst({
      where: {
        integrationAccountId: integrationId,
        environmentId,
      },
    });

    if (!credential || !credential.credentialsRef) {
      return NextResponse.json(
        { success: false, error: 'No credentials found for this environment' },
        { status: 400 }
      );
    }

    // Decrypt credentials
    let credentials: Record<string, string>;
    try {
      const decrypted = decryptCredential(credential.credentialsRef);
      try {
        credentials = JSON.parse(decrypted);
      } catch {
        // Old format - single API key
        credentials = { api_key: decrypted };
      }
    } catch (error) {
      return NextResponse.json(
        { success: false, error: 'Failed to decrypt credentials' },
        { status: 500 }
      );
    }

    // Get metadata
    const metadata = (integration.oauthMetadata as any) || {};
    const testConfig = metadata.testConfig;

    if (!testConfig || !testConfig.endpoint) {
      return NextResponse.json(
        { success: false, error: 'No test configuration available for this integration' },
        { status: 400 }
      );
    }

    // Build test request
    const endpoint = testConfig.endpoint;
    const method = (testConfig.method || 'GET').toUpperCase();
    const headers: Record<string, string> = {
      ...(testConfig.headers || {}),
    };

    // Replace placeholders in auth header
    if (testConfig.authHeader) {
      let authHeader = testConfig.authHeader;
      for (const [key, value] of Object.entries(credentials)) {
        authHeader = authHeader.replace(`{{${key}}}`, String(value));
      }
      headers['Authorization'] = authHeader;
    }

    // Build request body if POST
    let requestBody: string | undefined;
    if (method === 'POST' && testConfig.body) {
      requestBody = testConfig.body;
      for (const [key, value] of Object.entries(credentials)) {
        if (requestBody) {
          requestBody = requestBody.replace(`{{${key}}}`, String(value));
        }
      }
    }

    // Make test request
    const response = await fetch(endpoint, {
      method,
      headers,
      body: requestBody,
    });

    const responseData = await response.json().catch(() => ({}));

    // Check success using testConfig.successPath or default logic
    let success = false;
    let error: string | null = null;

    if (testConfig.successPath) {
      // Use successPath to check response
      const pathParts = testConfig.successPath.split('.');
      let value = responseData;
      for (const part of pathParts) {
        value = value?.[part];
      }
      success = !!value;
    } else {
      // Default: check HTTP status and common success patterns
      success = response.ok && !responseData.error && !responseData.errors;
    }

    if (!success) {
      // Extract error message
      if (testConfig.errorPath) {
        const pathParts = testConfig.errorPath.split('.');
        let errorValue = responseData;
        for (const part of pathParts) {
          errorValue = errorValue?.[part];
        }
        error = String(errorValue || 'Test failed');
      } else {
        error = responseData.error || responseData.message || responseData.errors?.[0] || 'Test failed';
      }
    }

    // Update credential status
    await prisma.integrationCredential.update({
      where: { id: credential.id },
      data: {
        status: success ? 'active' : 'invalid',
        lastVerifiedAt: new Date(),
        lastTestResult: success ? 'success' : error,
      },
    });

    return NextResponse.json({
      success,
      error: error || undefined,
    });
  } catch (error: any) {
    console.error('Error testing integration:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}
