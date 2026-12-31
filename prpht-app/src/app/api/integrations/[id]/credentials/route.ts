/**
 * API for managing integration credentials
 * 
 * POST - Save/update credentials for an integration
 * GET - Get credential status (masked, not the actual key)
 * DELETE - Remove credentials
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { encryptCredential, maskCredential, decryptCredential } from '@/lib/crypto';
import { randomUUID } from 'crypto';

interface RouteParams {
  params: Promise<{ id: string }>;
}

/**
 * Get credential status for an integration (masked)
 */
export async function GET(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: integrationId } = await params;
    const { searchParams } = new URL(request.url);
    const environmentId = searchParams.get('environmentId');

    // Get the integration and verify access
    const integration = await prisma.integrationAccount.findFirst({
      where: {
        id: integrationId,
        workspace: {
          memberships: {
            some: { userId: session.user.id },
          },
        },
      },
      include: {
        credentials: {
          where: environmentId ? { environmentId } : {},
          include: {
            environment: { select: { id: true, name: true, slug: true } },
          },
        },
      },
    });

    if (!integration) {
      return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
    }

    // Return masked credential info
    const credentials = integration.credentials.map((cred) => {
      let maskedKey: string | null = null;
      let maskedCredentials: Record<string, string> | null = null;
      
      if (cred.credentialsRef) {
        try {
          const decrypted = decryptCredential(cred.credentialsRef);
          // Try to parse as JSON (new format)
          try {
            const credObj = JSON.parse(decrypted);
            maskedCredentials = {};
            for (const [key, value] of Object.entries(credObj)) {
              maskedCredentials[key] = maskCredential(String(value));
            }
            // For backwards compat, set maskedKey to first field
            maskedKey = maskedCredentials.api_key || maskedCredentials.token || Object.values(maskedCredentials)[0];
          } catch {
            // Old format - single string
            maskedKey = maskCredential(decrypted);
            maskedCredentials = { api_key: maskedKey };
          }
        } catch {
          maskedKey = '••••••••';
        }
      }

      return {
        id: cred.id,
        environmentId: cred.environmentId,
        environmentName: cred.environment.name,
        environmentSlug: cred.environment.slug,
        status: cred.status,
        maskedKey,
        maskedCredentials,
        lastVerifiedAt: cred.lastVerifiedAt,
        lastTestResult: cred.lastTestResult,
        createdAt: cred.createdAt,
      };
    });

    return NextResponse.json({ credentials });

  } catch (error) {
    console.error('Error fetching credentials:', error);
    return NextResponse.json(
      { error: 'Failed to fetch credentials' },
      { status: 500 }
    );
  }
}

/**
 * Save or update credentials for an integration
 */
export async function POST(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: integrationId } = await params;
    const body = await request.json();
    const { environmentId, apiKey, credentials } = body;

    // Support both single apiKey (backwards compat) and credentials object
    const credentialData = credentials || (apiKey ? { api_key: apiKey } : null);

    if (!environmentId || !credentialData) {
      return NextResponse.json(
        { error: 'environmentId and credentials are required' },
        { status: 400 }
      );
    }

    // Verify integration access and get workspace
    const integration = await prisma.integrationAccount.findFirst({
      where: {
        id: integrationId,
        workspace: {
          memberships: {
            some: { 
              userId: session.user.id,
              role: { in: ['owner', 'admin', 'member'] },
            },
          },
        },
      },
      include: {
        workspace: { select: { id: true } },
      },
    });

    if (!integration) {
      return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
    }

    // Verify environment belongs to workspace
    const environment = await prisma.environment.findFirst({
      where: {
        id: environmentId,
        workspaceId: integration.workspaceId,
      },
    });

    if (!environment) {
      return NextResponse.json({ error: 'Environment not found' }, { status: 404 });
    }

    // Check if credentials already exist (for partial update support)
    const existingCredential = await prisma.integrationCredential.findUnique({
      where: {
        integrationAccountId_environmentId: {
          integrationAccountId: integrationId,
          environmentId: environmentId,
        },
      },
    });

    // If existing credentials, merge with new values (partial update)
    let finalCredentialData = credentialData;
    if (existingCredential?.credentialsRef) {
      try {
        const existingDecrypted = decryptCredential(existingCredential.credentialsRef);
        let existingCreds: Record<string, string>;
        try {
          existingCreds = JSON.parse(existingDecrypted);
        } catch {
          existingCreds = { api_key: existingDecrypted };
        }
        // Merge: new values override existing
        finalCredentialData = { ...existingCreds, ...credentialData };
      } catch {
        // If decryption fails, just use new values
        finalCredentialData = credentialData;
      }
    }

    // Encrypt the merged credentials object as JSON
    let encryptedCredentials: string;
    try {
      encryptedCredentials = encryptCredential(JSON.stringify(finalCredentialData));
    } catch (encryptError: any) {
      console.error('Error encrypting credentials:', encryptError);
      return NextResponse.json(
        { error: `Encryption failed: ${encryptError.message || 'Unknown encryption error'}` },
        { status: 500 }
      );
    }

    // Upsert the credential
    const credential = await prisma.integrationCredential.upsert({
      where: {
        integrationAccountId_environmentId: {
          integrationAccountId: integrationId,
          environmentId: environmentId,
        },
      },
      update: {
        credentialsRef: encryptedCredentials,
        status: 'active',
        connectionMethod: 'api_key',
        lastVerifiedAt: null, // Reset verification status
        lastTestResult: null,
        lastTestError: null,
      },
      create: {
        id: randomUUID(),
        integrationAccountId: integrationId,
        environmentId: environmentId,
        workspaceId: integration.workspaceId,
        credentialsRef: encryptedCredentials,
        status: 'active',
        connectionMethod: 'api_key',
      },
    });

    // Build masked response - mask each credential field (from merged data)
    const maskedCredentials: Record<string, string> = {};
    for (const [key, value] of Object.entries(finalCredentialData)) {
      maskedCredentials[key] = maskCredential(String(value));
    }

    return NextResponse.json({
      success: true,
      credentialId: credential.id,
      maskedKey: maskedCredentials.api_key || maskedCredentials.token || Object.values(maskedCredentials)[0],
      maskedCredentials,
    });

  } catch (error: any) {
    console.error('Error saving credentials:', error);
    const errorMessage = error?.message || error?.toString() || 'Unknown error';
    return NextResponse.json(
      { error: `Failed to save credentials: ${errorMessage}` },
      { status: 500 }
    );
  }
}

/**
 * Delete credentials for an integration
 */
export async function DELETE(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: integrationId } = await params;
    const { searchParams } = new URL(request.url);
    const environmentId = searchParams.get('environmentId');

    if (!environmentId) {
      return NextResponse.json(
        { error: 'environmentId is required' },
        { status: 400 }
      );
    }

    // Verify integration access
    const integration = await prisma.integrationAccount.findFirst({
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
    });

    if (!integration) {
      return NextResponse.json({ error: 'Integration not found or access denied' }, { status: 404 });
    }

    // Delete the credential
    await prisma.integrationCredential.deleteMany({
      where: {
        integrationAccountId: integrationId,
        environmentId: environmentId,
      },
    });

    return NextResponse.json({ success: true });

  } catch (error) {
    console.error('Error deleting credentials:', error);
    return NextResponse.json(
      { error: 'Failed to delete credentials' },
      { status: 500 }
    );
  }
}

/**
 * Test credentials for an integration
 */
export async function PUT(request: NextRequest, { params }: RouteParams) {
  try {
    const session = await getSession(request);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: integrationId } = await params;
    const body = await request.json();
    const { environmentId } = body;

    if (!environmentId) {
      return NextResponse.json(
        { error: 'environmentId is required' },
        { status: 400 }
      );
    }

    // Get integration and credential
    const integration = await prisma.integrationAccount.findFirst({
      where: {
        id: integrationId,
        workspace: {
          memberships: {
            some: { userId: session.user.id },
          },
        },
      },
    });

    if (!integration) {
      return NextResponse.json({ error: 'Integration not found' }, { status: 404 });
    }

    const credential = await prisma.integrationCredential.findFirst({
      where: {
        integrationAccountId: integrationId,
        environmentId: environmentId,
      },
    });

    if (!credential || !credential.credentialsRef) {
      return NextResponse.json(
        { error: 'No credentials found for this environment' },
        { status: 404 }
      );
    }

    // Decrypt the credential - may be JSON object or single string
    const decryptedRaw = decryptCredential(credential.credentialsRef);
    let credentials: Record<string, string>;
    try {
      credentials = JSON.parse(decryptedRaw);
    } catch {
      // Old format - single string, treat as api_key
      credentials = { api_key: decryptedRaw, key: decryptedRaw, token: decryptedRaw };
    }

    // Helper to replace placeholders like {{key}}, {{token}}, {{api_key}} with actual values
    const replacePlaceholders = (template: string): string => {
      return template.replace(/\{\{(\w+)\}\}/g, (_, key) => {
        // Support common aliases
        if (key === 'key') return credentials.api_key || credentials.token || Object.values(credentials)[0];
        return credentials[key] || '';
      });
    };

    // Test based on metadata configuration
    let testResult: { success: boolean; error?: string } = { success: false };
    
    // Get test configuration from integration metadata
    const metadata = (integration.oauthMetadata as Record<string, any>) || {};
    const testConfig = metadata.testConfig as {
      endpoint?: string;
      method?: string;
      headers?: Record<string, string>;
      authHeader?: string; // e.g., "Bearer {{key}}" or "Bearer {{token}}"
      body?: string; // Request body for POST requests (can contain {{placeholders}})
      successPath?: string; // JSON path to check for success (e.g., "ok" for Slack)
      errorPath?: string; // JSON path to extract error message
    } | undefined;

    if (!testConfig?.endpoint) {
      // No test configuration - cannot verify credentials
      // Update credential to show it's untested (not failed, but not verified either)
      await prisma.integrationCredential.update({
        where: { id: credential.id },
        data: {
          lastVerifiedAt: new Date(),
          lastTestResult: 'untested',
          lastTestError: 'No test endpoint configured for this integration',
        },
      });

      return NextResponse.json({
        success: false,
        error: 'Cannot test: No test endpoint configured. Use "Edit Details" or "AI Discover" to add test configuration first.',
        needsConfig: true,
      });
    } else {
      try {
        // Build headers with credential substitution
        const headers: Record<string, string> = {};
        
        // Add configured headers with placeholder replacement
        if (testConfig.headers) {
          for (const [key, value] of Object.entries(testConfig.headers)) {
            headers[key] = replacePlaceholders(value);
          }
        }
        
        // Add auth header if specified
        if (testConfig.authHeader) {
          headers['Authorization'] = replacePlaceholders(testConfig.authHeader);
        }
        
        // Build request options
        const fetchOptions: RequestInit = {
          method: testConfig.method || 'GET',
          headers,
        };
        
        // Add body if specified (with placeholder replacement)
        if (testConfig.body) {
          fetchOptions.body = replacePlaceholders(testConfig.body);
        }
        
        const response = await fetch(testConfig.endpoint, fetchOptions);
        
        if (response.ok) {
          // Check for custom success path (e.g., Slack returns 200 but with ok:false)
          if (testConfig.successPath) {
            const data = await response.json();
            const pathParts = testConfig.successPath.split('.');
            let value: any = data;
            for (const part of pathParts) {
              value = value?.[part];
            }
            if (value) {
              testResult = { success: true };
            } else {
              // Extract error from response if errorPath is configured
              let errorMsg = 'Validation failed';
              if (testConfig.errorPath) {
                let errValue: any = data;
                for (const part of testConfig.errorPath.split('.')) {
                  errValue = errValue?.[part];
                }
                if (errValue) errorMsg = String(errValue);
              }
              testResult = { success: false, error: errorMsg };
            }
          } else {
            testResult = { success: true };
          }
        } else {
          // Try to extract error message from response
          let errorMsg = `HTTP ${response.status}`;
          try {
            const data = await response.json();
            if (testConfig.errorPath) {
              let errValue: any = data;
              for (const part of testConfig.errorPath.split('.')) {
                errValue = errValue?.[part];
              }
              if (errValue) errorMsg = String(errValue);
            } else {
              // Common error paths
              errorMsg = data.error?.message || data.message || data.error || errorMsg;
            }
          } catch {
            // Response wasn't JSON
          }
          testResult = { success: false, error: errorMsg };
        }
      } catch (e) {
        testResult = { success: false, error: 'Connection failed - check network or API endpoint' };
      }
    }

    // Update credential with test result
    await prisma.integrationCredential.update({
      where: { id: credential.id },
      data: {
        lastVerifiedAt: new Date(),
        lastTestResult: testResult.success ? 'success' : 'failed',
        lastTestError: testResult.error || null,
        status: testResult.success ? 'active' : 'invalid',
      },
    });

    return NextResponse.json({
      success: testResult.success,
      error: testResult.error,
    });

  } catch (error) {
    console.error('Error testing credentials:', error);
    return NextResponse.json(
      { error: 'Failed to test credentials' },
      { status: 500 }
    );
  }
}
