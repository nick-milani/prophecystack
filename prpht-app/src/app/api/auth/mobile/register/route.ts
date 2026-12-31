import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { generateTokens, getMobileUser } from '@/lib/auth-mobile';
import { generateUniqueOrgSlug, generateUniqueWorkspaceSlug } from '@/lib/utils/slug';

// Username validation: 3-30 chars, lowercase alphanumeric and underscores, must start with letter
const usernameRegex = /^[a-z][a-z0-9_]{2,29}$/;

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  username: z.string()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username must be at most 30 characters')
    .regex(usernameRegex, 'Username must start with a letter and contain only lowercase letters, numbers, and underscores'),
  name: z.string().optional(),
});

/**
 * POST /api/auth/mobile/register
 * 
 * Register a new user from the mobile app.
 * Creates user, org, and workspace automatically.
 * Returns JWT tokens for immediate login.
 * Automatically detects country from IP geolocation.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, password, username, name } = registerSchema.parse(body);
    
    // Auto-detect country from Vercel's IP geolocation (free, can't be spoofed without VPN)
    const country = req.headers.get('x-vercel-ip-country') || null;
    const timezone = req.headers.get('x-vercel-ip-timezone') || null;
    
    const normalizedUsername = username.toLowerCase();
    const displayName = name?.trim() || normalizedUsername;
    
    // Check if user already exists by email
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });
    
    if (existingUser) {
      return NextResponse.json(
        { error: 'An account with this email already exists' },
        { status: 400 }
      );
    }
    
    // Check if username is taken
    const existingUsername = await prisma.user.findUnique({
      where: { username: normalizedUsername },
    });
    
    if (existingUsername) {
      return NextResponse.json(
        { error: 'This username is already taken' },
        { status: 400 }
      );
    }
    
    // Hash password
    const passwordHash = await bcrypt.hash(password, 12);
    
    // Generate unique slugs before transaction (GitHub-style: name, name1, name2, etc.)
    const orgName = `${displayName}'s Organization`;
    const workspaceName = `${displayName}'s Workspace`;
    const orgSlug = await generateUniqueOrgSlug(orgName);
    const workspaceSlug = await generateUniqueWorkspaceSlug(workspaceName);
    
    // Create user with org and workspace in a transaction
    const result = await prisma.$transaction(async (tx) => {
      // Create organization
      const org = await tx.organization.create({
        data: {
          name: orgName,
          slug: orgSlug,
        },
      });
      
      // Create workspace
      const workspace = await tx.workspace.create({
        data: {
          organizationId: org.id,
          name: workspaceName,
          slug: workspaceSlug,
        },
      });
      
      // Create default environment
      await tx.environment.create({
        data: {
          workspaceId: workspace.id,
          name: 'Production',
          slug: 'prod',
          sortOrder: 0,
        },
      });
      
      // Create user with auto-detected country
      const user = await tx.user.create({
        data: {
          email,
          username: normalizedUsername,
          passwordHash,
          displayName,
          profileSlug: normalizedUsername, // Use username as profile slug
          emailVerified: false, // TODO: Email verification flow
          country, // Auto-detected from IP geolocation
          timezone, // Auto-detected timezone
        },
      });
      
      // Add user to org
      await tx.orgMembership.create({
        data: {
          organizationId: org.id,
          userId: user.id,
          role: 'owner',
        },
      });
      
      // Add user to workspace
      await tx.workspaceMembership.create({
        data: {
          workspaceId: workspace.id,
          userId: user.id,
          role: 'owner',
        },
      });
      
      return { user, workspace };
    });
    
    // Generate tokens
    const tokens = await generateTokens(result.user.id, result.user.email);
    
    // Get user info
    const mobileUser = await getMobileUser(result.user.id);
    
    return NextResponse.json({
      user: mobileUser,
      ...tokens,
    });
  } catch (error) {
    console.error('Mobile registration error:', error);
    
    if (error instanceof z.ZodError) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return NextResponse.json(
        { error: (error as any).errors?.[0]?.message || 'Validation error' },
        { status: 400 }
      );
    }
    
    return NextResponse.json(
      { error: 'Registration failed. Please try again.' },
      { status: 500 }
    );
  }
}

