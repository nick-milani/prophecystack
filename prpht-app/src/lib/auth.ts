import { getToken } from 'next-auth/jwt';
import { NextRequest } from 'next/server';
import { prisma } from '@/lib/db/prisma';

export async function getSession(req: NextRequest) {
  // NextAuth v5 uses secure cookie prefix in production
  // Use secureCookie option to auto-detect cookie name
  const token = await getToken({ 
    req, 
    secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET,
    secureCookie: process.env.NODE_ENV === 'production',
  });
  
  if (!token) {
    return null;
  }
  
  return {
    user: {
      id: token.id as string,
      email: token.email as string,
    },
  };
}

export async function getCurrentUser(req: NextRequest) {
  const session = await getSession(req);
  return session?.user || null;
}

/**
 * Check if a user is a system admin
 * System admins can proxy/view any organization in the admin panel
 */
export async function isSystemAdmin(userId: string): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { 
      id: userId,
      deletedAt: null, // Only check non-deleted users
    },
    select: { isSystemAdmin: true },
  });
  return user?.isSystemAdmin || false;
}

/**
 * Check if user already belongs to an organization
 * Returns the organization ID if user has a membership, null otherwise
 */
export async function getUserOrganizationId(userId: string): Promise<string | null> {
  const membership = await prisma.orgMembership.findFirst({
    where: { userId },
    select: { organizationId: true },
  });
  return membership?.organizationId || null;
}
