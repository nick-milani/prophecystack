/**
 * Mobile Auth Utilities
 * 
 * JWT-based authentication for mobile apps.
 * Uses short-lived access tokens + long-lived refresh tokens.
 */

import { SignJWT, jwtVerify } from 'jose';
import { prisma } from '@/lib/db/prisma';
import { randomUUID } from 'crypto';

// Environment variables
const jwtSecret = process.env.JWT_SECRET || process.env.NEXTAUTH_SECRET;
if (!jwtSecret && process.env.NODE_ENV === 'production') {
  throw new Error('JWT_SECRET or NEXTAUTH_SECRET must be set in production');
}
const JWT_SECRET = new TextEncoder().encode(jwtSecret || 'local-development-only');

const ACCESS_TOKEN_EXPIRY = '15m';  // 15 minutes
const REFRESH_TOKEN_EXPIRY_DAYS = 30;

export interface TokenPayload {
  sub: string;      // User ID
  email: string;
  type: 'access' | 'refresh';
  iat?: number;
  exp?: number;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;  // seconds until access token expires
}

export interface MobileUser {
  id: string;
  email: string;
  username?: string;
  displayName?: string;
  name?: string; // Deprecated, use displayName
  profilePictureUrl?: string;
  isOnboarded: boolean;
  needsUsername?: boolean; // True if OAuth user needs to set username
  subscription?: {
    tier: 'free' | 'pro' | 'team';
    prophecyLimit: number;
    prophecyCount: number;
  };
}

/**
 * Generate access and refresh tokens for a user
 */
export async function generateTokens(userId: string, email: string): Promise<AuthTokens> {
  const now = Math.floor(Date.now() / 1000);
  const accessExpiresIn = 15 * 60; // 15 minutes in seconds
  
  // Generate access token (short-lived)
  const accessToken = await new SignJWT({ 
    sub: userId, 
    email, 
    type: 'access' 
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(ACCESS_TOKEN_EXPIRY)
    .sign(JWT_SECRET);

  // Generate refresh token (long-lived, stored in DB)
  const refreshTokenId = randomUUID();
  const refreshExpiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000);
  
  const refreshToken = await new SignJWT({ 
    sub: userId, 
    email, 
    type: 'refresh',
    jti: refreshTokenId  // JWT ID for revocation
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${REFRESH_TOKEN_EXPIRY_DAYS}d`)
    .sign(JWT_SECRET);

  // Store refresh token in database for revocation capability
  await prisma.mobileRefreshToken.create({
    data: {
      id: refreshTokenId,
      userId,
      expiresAt: refreshExpiresAt,
    },
  });

  return {
    accessToken,
    refreshToken,
    expiresIn: accessExpiresIn,
  };
}

/**
 * Verify an access token and return the payload
 */
export async function verifyAccessToken(token: string): Promise<TokenPayload | null> {
  try {
    const { payload } = await jwtVerify(token, JWT_SECRET);
    
    if (payload.type !== 'access') {
      return null;
    }
    
    return {
      sub: payload.sub as string,
      email: payload.email as string,
      type: 'access',
      iat: payload.iat,
      exp: payload.exp,
    };
  } catch {
    return null;
  }
}

/**
 * Verify a refresh token and return new tokens if valid
 */
export async function refreshTokens(refreshToken: string): Promise<AuthTokens | null> {
  try {
    const { payload } = await jwtVerify(refreshToken, JWT_SECRET);
    
    if (payload.type !== 'refresh') {
      return null;
    }
    
    const tokenId = payload.jti as string;
    const userId = payload.sub as string;
    const email = payload.email as string;
    
    // Check if refresh token exists and is not revoked
    const storedToken = await prisma.mobileRefreshToken.findUnique({
      where: { id: tokenId },
    });
    
    if (!storedToken || storedToken.revokedAt) {
      return null;
    }
    
    // Check if token is expired
    if (storedToken.expiresAt < new Date()) {
      return null;
    }
    
    // Revoke old refresh token (rotation)
    await prisma.mobileRefreshToken.update({
      where: { id: tokenId },
      data: { revokedAt: new Date() },
    });
    
    // Generate new tokens
    return generateTokens(userId, email);
  } catch {
    return null;
  }
}

/**
 * Revoke all refresh tokens for a user (logout from all devices)
 */
export async function revokeAllTokens(userId: string): Promise<void> {
  await prisma.mobileRefreshToken.updateMany({
    where: { 
      userId,
      revokedAt: null,
    },
    data: { revokedAt: new Date() },
  });
}

/**
 * Get user info for mobile app
 */
export async function getMobileUser(userId: string): Promise<MobileUser | null> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      orgMemberships: {
        include: {
          organization: true,
        },
        take: 1,
      },
    },
  });
  
  if (!user || user.deletedAt) {
    return null;
  }
  
  // Get prophecy count for the user's workspace
  // For now, assume first org's default workspace
  let prophecyCount = 0;
  if (user.orgMemberships[0]) {
    const workspace = await prisma.workspace.findFirst({
      where: { 
        organizationId: user.orgMemberships[0].organizationId,
      },
    });
    
    if (workspace) {
      prophecyCount = await prisma.prophecy.count({
        where: { 
          workspaceId: workspace.id,
          deletedAt: null, // Only count non-deleted prophecies
        },
      });
    }
  }
  
  // Determine subscription tier (simplified - expand as needed)
  const tier = 'free' as const; // TODO: Check actual subscription
  const prophecyLimit = tier === 'free' ? 2 : tier === 'pro' ? 10 : 999;
  
  return {
    id: user.id,
    email: user.email,
    username: user.username ?? undefined,
    displayName: user.displayName ?? user.username ?? undefined,
    name: user.displayName ?? user.username ?? user.email.split('@')[0], // Deprecated
    profilePictureUrl: user.profilePictureUrl ?? undefined,
    isOnboarded: user.isOnboarded,
    needsUsername: !user.username, // Flag for OAuth users who need to set username
    subscription: {
      tier,
      prophecyLimit,
      prophecyCount,
    },
  };
}

/**
 * Extract bearer token from Authorization header
 */
export function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader?.startsWith('Bearer ')) {
    return null;
  }
  return authHeader.slice(7);
}

