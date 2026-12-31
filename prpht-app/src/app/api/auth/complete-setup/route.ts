import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { createUserWorkspaceSetup } from '@/lib/auth/workspace-setup';
import { z } from 'zod';

const completeSetupSchema = z.object({
  username: z.string().optional(),
  name: z.string().optional(),
  orgName: z.string().min(1, 'Organization name is required'),
  workspaceName: z.string().min(1, 'Workspace name is required'),
});

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { username, name, orgName, workspaceName } = completeSetupSchema.parse(body);

    // Check if user already has org/workspace
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      include: {
        orgMemberships: {
          include: { organization: true },
        },
        workspaceMemberships: {
          include: { workspace: true },
        },
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // If user already has org and workspace, return success (they're already set up)
    if (user.orgMemberships.length > 0 && user.workspaceMemberships.length > 0) {
      return NextResponse.json({
        success: true,
        message: 'Setup already complete',
      });
    }

    // Update username if provided (with uniqueness check)
    if (username) {
      const normalizedUsername = username.toLowerCase().trim();
      
      // Validate username format
      const usernameRegex = /^[a-z][a-z0-9_]{2,29}$/;
      if (!usernameRegex.test(normalizedUsername)) {
        return NextResponse.json(
          { error: 'Username must start with a letter and contain only lowercase letters, numbers, and underscores (3-30 characters)' },
          { status: 400 }
        );
      }
      
      // Check if username is already taken by another user
      const existingUserWithUsername = await prisma.user.findUnique({
        where: { username: normalizedUsername },
      });
      
      if (existingUserWithUsername && existingUserWithUsername.id !== user.id) {
        return NextResponse.json(
          { error: 'This username is already taken' },
          { status: 400 }
        );
      }
      
      // Update username
      await prisma.user.update({
        where: { id: user.id },
        data: { 
          username: normalizedUsername,
          profileSlug: normalizedUsername, // Also update profile slug
        },
      });
    }

    // Update display name if provided
    if (name) {
      await prisma.user.update({
        where: { id: user.id },
        data: { displayName: name.trim() },
      });
    }

    // If user has workspace but no org, only create org (workspace already exists)
    // If user has org but no workspace, only create workspace (org already exists)
    // If user has neither, create both
    // createUserWorkspaceSetup handles all these cases intelligently:
    // - It checks for existing org/workspace and reuses them
    // - It links existing workspace to new org if needed
    // - It only creates what's missing
    await createUserWorkspaceSetup({
      userId: user.id,
      userEmail: user.email,
      displayName: name || user.displayName || user.email.split('@')[0],
      orgName: orgName.trim(),
      workspaceName: workspaceName.trim(), // This will be used only if workspace doesn't exist
    });

    return NextResponse.json({
      success: true,
      message: 'Setup completed successfully',
    });
  } catch (error) {
    console.error('Complete setup error:', error);
    
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: error.issues[0].message },
        { status: 400 }
      );
    }

    return NextResponse.json(
      { error: error instanceof Error ? error.message : 'Internal server error' },
      { status: 500 }
    );
  }
}
