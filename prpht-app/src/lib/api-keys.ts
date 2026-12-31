import crypto from 'crypto';
import { prisma } from '@/lib/db/prisma';

const API_KEY_PREFIX = 'prpht_';
const API_KEY_LENGTH = 32;

/**
 * Generate a new API key
 * Returns both the raw key (to show to user) and the hash (to store)
 */
export function generateApiKey(): { key: string; hash: string; prefix: string } {
  // Generate random bytes and convert to base64url-safe string
  const randomBytes = crypto.randomBytes(API_KEY_LENGTH);
  const keyBody = randomBytes.toString('base64url');
  
  // Full key with prefix
  const key = `${API_KEY_PREFIX}${keyBody}`;
  
  // Hash for storage
  const hash = crypto.createHash('sha256').update(key).digest('hex');
  
  // Prefix for display (first 8 chars after prpht_)
  const prefix = `${API_KEY_PREFIX}${keyBody.slice(0, 8)}...`;
  
  return { key, hash, prefix };
}

/**
 * Hash an API key for lookup
 */
export function hashApiKey(key: string): string {
  return crypto.createHash('sha256').update(key).digest('hex');
}

/**
 * Validate an API key and return the associated key record
 */
export async function validateApiKey(key: string): Promise<{
  valid: boolean;
  apiKey?: {
    id: string;
    workspaceId: string;
    name: string;
    permissions: string[];
    rateLimit: number | null;
  };
  error?: string;
}> {
  // Check format
  if (!key.startsWith(API_KEY_PREFIX)) {
    return { valid: false, error: 'Invalid API key format' };
  }

  // Hash the key to look it up
  const keyHash = hashApiKey(key);

  // Find the key
  const apiKey = await prisma.prophecyApiKey.findUnique({
    where: { keyHash },
    select: {
      id: true,
      workspaceId: true,
      name: true,
      permissions: true,
      rateLimit: true,
      expiresAt: true,
    },
  });

  if (!apiKey) {
    return { valid: false, error: 'API key not found' };
  }

  // Check expiration
  if (apiKey.expiresAt && new Date(apiKey.expiresAt) < new Date()) {
    return { valid: false, error: 'API key expired' };
  }

  // Update last used
  await prisma.prophecyApiKey.update({
    where: { id: apiKey.id },
    data: { lastUsedAt: new Date() },
  });

  return {
    valid: true,
    apiKey: {
      id: apiKey.id,
      workspaceId: apiKey.workspaceId,
      name: apiKey.name,
      permissions: apiKey.permissions,
      rateLimit: apiKey.rateLimit,
    },
  };
}

/**
 * Check if an API key has permission to trigger a specific prophecy
 * @deprecated Use hasApiPermission for general API permissions
 */
export function hasPermission(
  permissions: string[],
  prophecyId: string
): boolean {
  // Check for wildcard permission
  if (permissions.includes('trigger:*')) {
    return true;
  }

  // Check for specific prophecy permission
  return permissions.includes(`trigger:${prophecyId}`);
}

/**
 * Check if an API key has permission for a specific API action
 * Supports both old trigger:* permissions and new api:* permissions
 */
export function hasApiPermission(
  permissions: string[],
  permission: string,
  resourceId?: string
): boolean {
  // Full access
  if (permissions.includes('api:*') || permissions.includes('trigger:*')) {
    return true;
  }

  // Check for exact permission match
  if (permissions.includes(permission)) {
    return true;
  }

  // Check for resource-specific permission
  if (resourceId && permissions.includes(`${permission}:${resourceId}`)) {
    return true;
  }

  // Check for category-level permissions
  const permissionParts = permission.split(':');
  if (permissionParts.length > 1) {
    const category = permissionParts[0]; // e.g., 'api', 'trigger'
    const action = permissionParts[1]; // e.g., 'read', 'write'
    
    // Check for category wildcard
    if (permissions.includes(`${category}:*`)) {
      return true;
    }
    
    // Check for action within category
    if (permissions.includes(`${category}:${action}`)) {
      return true;
    }
  }

  return false;
}

/**
 * Validate permission format
 */
export function isValidPermission(permission: string): boolean {
  // Trigger permissions (legacy)
  if (permission === 'trigger:*' || permission.startsWith('trigger:')) {
    return true;
  }
  
  // API permissions
  const validPrefixes = ['api:*', 'api:read', 'api:write', 'api:prophecies', 'api:integrations', 'api:agent', 'api:runs'];
  if (validPrefixes.includes(permission)) {
    return true;
  }
  
  // Resource-specific permissions
  if (permission.match(/^(api|trigger):[a-z0-9_-]+$/)) {
    return true;
  }
  
  return false;
}

/**
 * Simple in-memory rate limiter for API keys
 * In production, use Redis for distributed rate limiting
 */
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

export function checkApiKeyRateLimit(
  keyId: string,
  limit: number | null
): { allowed: boolean; remaining: number; resetAt: number } {
  if (!limit) {
    return { allowed: true, remaining: -1, resetAt: 0 };
  }

  const now = Date.now();
  const windowMs = 60 * 1000; // 1 minute window
  const entry = rateLimitMap.get(keyId);

  if (!entry || now > entry.resetAt) {
    rateLimitMap.set(keyId, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: limit - 1, resetAt: now + windowMs };
  }

  if (entry.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: entry.resetAt };
  }

  entry.count++;
  return { allowed: true, remaining: limit - entry.count, resetAt: entry.resetAt };
}
