/**
 * Unified authentication helper that supports:
 * - Session-based auth (web app)
 * - API key auth (CLI tools)
 * - Mobile JWT auth (mobile app)
 */

import { NextRequest } from 'next/server';
import { getSession } from './auth';
import { validateApiKey } from './api-keys';
import { hasApiPermission } from './api-keys';
import { prisma } from './db/prisma';
import { verifyAccessToken, extractBearerToken } from './auth-mobile';

export interface AuthResult {
  authenticated: boolean;
  userId?: string;
  workspaceId?: string;
  apiKey?: {
    id: string;
    workspaceId: string;
    name: string;
    permissions: string[];
  };
  session?: {
    user: {
      id: string;
      email: string;
    };
  };
  error?: string;
}

/**
 * Authenticate a request using either session or API key
 * Tries API key first, then falls back to session
 */
export async function authenticateRequest(req: NextRequest): Promise<AuthResult> {
  // Try API key authentication first
  const authHeader = req.headers.get('Authorization');
  if (authHeader) {
    const token = authHeader.replace(/^Bearer\s+/i, '');
    
    // Check if it's a ProphecyStack API key
    if (token && token.startsWith('prpht_')) {
      const validation = await validateApiKey(token);
      
      if (validation.valid && validation.apiKey) {
        // Get user from workspace (for user context if needed)
        const workspace = await prisma.workspace.findUnique({
          where: { id: validation.apiKey.workspaceId },
          include: {
            memberships: {
              take: 1,
              select: { userId: true },
            },
          },
        });

        return {
          authenticated: true,
          userId: workspace?.memberships[0]?.userId, // Use first member as user context
          workspaceId: validation.apiKey.workspaceId,
          apiKey: validation.apiKey,
        };
      }

      // API key format but invalid
      return {
        authenticated: false,
        error: validation.error || 'Invalid API key',
      };
    }
    
    // Try mobile JWT token (not API key format)
    if (token) {
      try {
        const mobilePayload = await verifyAccessToken(token);
        if (mobilePayload) {
          return {
            authenticated: true,
            userId: mobilePayload.sub,
            session: {
              user: {
                id: mobilePayload.sub,
                email: mobilePayload.email,
              },
            },
          };
        }
      } catch (e) {
        // JWT verification failed, continue to session auth
        console.log('Mobile JWT verification failed:', e);
      }
    }
  }

  // Fall back to session authentication (for web app)
  try {
    const session = await getSession(req);
    if (session?.user?.id) {
      return {
        authenticated: true,
        userId: session.user.id,
        session,
      };
    }
  } catch (e) {
    // Session auth failed (e.g., missing secret)
    console.log('Session auth failed:', e);
  }

  return {
    authenticated: false,
    error: 'Authentication required',
  };
}

/**
 * Check if an API key or session has permission for a specific action
 */
export async function checkPermission(
  authResult: AuthResult,
  permission: string,
  resourceId?: string
): Promise<boolean> {
  if (!authResult.authenticated) {
    return false;
  }

  // API key permissions
  if (authResult.apiKey) {
    return hasApiPermission(authResult.apiKey.permissions, permission, resourceId);
  }

  // Session-based auth - users have full access to their workspaces
  // (can be restricted later if needed)
  return true;
}

/**
 * Get workspace IDs the authenticated entity has access to
 */
export async function getAccessibleWorkspaces(authResult: AuthResult): Promise<string[]> {
  if (!authResult.authenticated) {
    return [];
  }

  // API key has access to its workspace
  if (authResult.workspaceId) {
    return [authResult.workspaceId];
  }

  // Session - get all user's workspaces
  if (authResult.userId) {
    const memberships = await prisma.workspaceMembership.findMany({
      where: { userId: authResult.userId },
      select: { workspaceId: true },
    });
    return memberships.map((m) => m.workspaceId);
  }

  return [];
}

