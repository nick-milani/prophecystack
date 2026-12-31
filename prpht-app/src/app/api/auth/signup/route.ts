import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { randomUUID } from 'crypto';
import { verifyInviteToken } from '@/lib/invite-token';
import { generateUniqueOrgSlug, generateUniqueWorkspaceSlug } from '@/lib/utils/slug';

// Username validation: 3-30 chars, lowercase alphanumeric and underscores, must start with letter
const usernameRegex = /^[a-z][a-z0-9_]{2,29}$/;

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  username: z.string()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username must be at most 30 characters')
    .regex(usernameRegex, 'Username must start with a letter and contain only lowercase letters, numbers, and underscores')
    .optional(),
  name: z.string().optional(),
  orgName: z.string().optional(),
  workspaceName: z.string().optional(),
  token: z.string().optional(),
  invite: z.string().optional(), // Workspace invitation token
});

// Reserved usernames
const RESERVED_USERNAMES = [
  'admin', 'administrator', 'root', 'system', 'support', 'help',
  'prpht', 'prophecy', 'prophecies', 'prophet',
  'api', 'app', 'www', 'mail', 'email', 'ftp', 'blog',
  'settings', 'profile', 'account', 'login', 'logout', 'signup', 'register',
  'home', 'about', 'contact', 'terms', 'privacy', 'legal',
  'user', 'users', 'member', 'members',
  'mod', 'moderator', 'staff', 'official', 'verified',
];

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, password, username, name, orgName, workspaceName, token, invite } = signupSchema.parse(body);
    
    // Auto-detect country from Vercel's IP geolocation (free, can't be spoofed without VPN)
    const country = req.headers.get('x-vercel-ip-country') || null;
    const timezone = req.headers.get('x-vercel-ip-timezone') || null;
    
    // Normalize and validate username if provided
    const normalizedUsername = username?.toLowerCase().trim();
    if (normalizedUsername) {
      // Check reserved usernames
      if (RESERVED_USERNAMES.includes(normalizedUsername)) {
        return NextResponse.json(
          { error: 'This username is reserved' },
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
    }
    
    // Use provided names or fall back to email-based defaults
    const displayName = name?.trim() || normalizedUsername || email.split('@')[0];
    const finalOrgName = orgName?.trim() || `${displayName}'s Org`;
    const finalWorkspaceName = workspaceName?.trim() || `${displayName}'s Workspace`;

    // Check for workspace invitation first (this determines if user can bypass waitlist)
    let workspaceInvitation = null;
    if (invite) {
      workspaceInvitation = await prisma.workspaceInvitation.findUnique({
        where: { token: invite },
        include: {
          workspace: {
            include: {
              organization: true,
            },
          },
        },
      });

      if (!workspaceInvitation) {
        return NextResponse.json(
          { error: 'Invalid invitation link' },
          { status: 403 }
        );
      }

      if (workspaceInvitation.acceptedAt) {
        return NextResponse.json(
          { error: 'This invitation has already been used' },
          { status: 403 }
        );
      }

      if (workspaceInvitation.expiresAt < new Date()) {
        return NextResponse.json(
          { error: 'This invitation has expired' },
          { status: 403 }
        );
      }

      // Verify email matches invitation
      if (workspaceInvitation.email.toLowerCase() !== email.toLowerCase()) {
        return NextResponse.json(
          { error: 'Email does not match invitation' },
          { status: 403 }
        );
      }
    }

    // Verify invite token if provided
    // A valid token means the user clicked a link sent to their email,
    // which effectively proves email ownership
    let emailVerifiedViaToken = false;
    if (token) {
      const tokenResult = verifyInviteToken(token);
      if (!tokenResult.valid) {
        return NextResponse.json(
          { error: tokenResult.error || 'Invalid invite token' },
          { status: 403 }
        );
      }
      // Make sure token email matches provided email
      if (tokenResult.email.toLowerCase() !== email.toLowerCase()) {
        return NextResponse.json(
          { error: 'Email does not match invite' },
          { status: 403 }
        );
      }
      emailVerifiedViaToken = true;
    }

    // If they have a valid workspace invitation, they can bypass waitlist
    // The workspace invitation email proves their identity
    if (workspaceInvitation) {
      emailVerifiedViaToken = true;
    }

    // Check if user already exists (may have been created during waitlist approval)
    const existingUser = await prisma.user.findUnique({
      where: { email },
    });

    // If user exists and has a password, they've already signed up
    if (existingUser && existingUser.passwordHash) {
      return NextResponse.json(
        { error: 'User already exists' },
        { status: 400 }
      );
    }

    // Check if email is on approved waitlist (REQUIRED for signup)
    // Users with valid workspace invitations can bypass this check
    const waitlistEntry = await prisma.waitlistEntry.findFirst({
      where: { email },
      orderBy: { createdAt: 'desc' },
    });

    if (!workspaceInvitation) {
      // No workspace invitation - require waitlist approval
      if (!waitlistEntry) {
        return NextResponse.json(
          { error: 'Please join the waitlist first' },
          { status: 403 }
        );
      }

      if (waitlistEntry.status === 'pending') {
        return NextResponse.json(
          { error: 'Your access request is pending approval' },
          { status: 403 }
        );
      }

      if (waitlistEntry.status === 'rejected') {
        return NextResponse.json(
          { error: 'Your access request was not approved' },
          { status: 403 }
        );
      }

      if (waitlistEntry.status !== 'approved') {
        return NextResponse.json(
          { error: 'Your access has not been approved' },
          { status: 403 }
        );
      }
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, 10);

    // Use notes directly as agentContext (notes and agentContext are now the same)
    // For backwards compatibility, still check for [Agent Context]: marker
    let agentContext: string | undefined = undefined;
    if (waitlistEntry?.notes) {
      const markerMatch = waitlistEntry.notes.match(/\[Agent Context\]:\s*(.+?)(?:\n\n|$)/s);
      if (markerMatch) {
        // Old format with marker
        agentContext = markerMatch[1].trim();
      } else {
        // New format - notes IS the agentContext
        agentContext = waitlistEntry.notes.trim();
      }
    }

    // If user was created during approval (no password yet), update them
    // Otherwise create a new user
    let user;
    if (existingUser) {
      // User exists from approval, update with password and agentContext
      // If they used an invite token, mark email as verified
      // Also set country/timezone if not already set
      user = await prisma.user.update({
        where: { id: existingUser.id },
        data: {
          passwordHash,
          username: normalizedUsername || existingUser.username,
          displayName: displayName || existingUser.displayName,
          profileSlug: normalizedUsername || existingUser.profileSlug,
          agentContext: agentContext || existingUser.agentContext,
          emailVerified: emailVerifiedViaToken ? true : existingUser.emailVerified,
          country: existingUser.country || country, // Set if not already set
          timezone: existingUser.timezone || timezone,
        },
      });
    } else {
      // Create new user with auto-detected country
      // If they used an invite token, email is verified (they clicked a link sent to their email)
      user = await prisma.user.create({
        data: {
          id: randomUUID(),
          email,
          passwordHash,
          username: normalizedUsername,
          displayName,
          profileSlug: normalizedUsername,
          emailVerified: emailVerifiedViaToken,
          agentContext,
          country, // Auto-detected from IP geolocation
          timezone, // Auto-detected timezone
        },
      });
    }

    // If user was invited to a workspace, add them to that workspace and its org
    let invitedWorkspace = null;
    let invitedOrg = null;
    if (workspaceInvitation) {
      // Add user to the invited workspace
      await prisma.workspaceMembership.create({
        data: {
          id: randomUUID(),
          workspaceId: workspaceInvitation.workspaceId,
          userId: user.id,
          role: workspaceInvitation.role,
        },
      });

      // Also add them to the organization if not already a member
      if (workspaceInvitation.workspace.organizationId) {
        const existingOrgMember = await prisma.orgMembership.findFirst({
          where: {
            organizationId: workspaceInvitation.workspace.organizationId,
            userId: user.id,
          },
        });

        if (!existingOrgMember) {
          await prisma.orgMembership.create({
            data: {
              id: randomUUID(),
              organizationId: workspaceInvitation.workspace.organizationId,
              userId: user.id,
              role: 'member',
            },
          });
        }
      }

      // Mark invitation as accepted
      await prisma.workspaceInvitation.update({
        where: { id: workspaceInvitation.id },
        data: { acceptedAt: new Date() },
      });

      invitedWorkspace = workspaceInvitation.workspace;
      invitedOrg = workspaceInvitation.workspace.organization;
    }

    // Check if user already has an organization (from approval or invitation)
    const existingOrgMembership = await prisma.orgMembership.findFirst({
      where: { userId: user.id },
      include: { organization: true },
    });

    let organization;
    if (existingOrgMembership) {
      organization = existingOrgMembership.organization;
    } else if (!invitedOrg) {
      // Only create new org if not invited to one
      // Use GitHub-style slug: try clean name first, then add number if taken
      const orgSlug = await generateUniqueOrgSlug(finalOrgName);
      organization = await prisma.organization.create({
        data: {
          id: randomUUID(),
          name: finalOrgName,
          slug: orgSlug,
          billingPlan: 'free',
          billingEmail: email,
          isActive: true,
          updatedAt: new Date(),
        },
      });

      // Add user as org owner
      await prisma.orgMembership.create({
        data: {
          id: randomUUID(),
          organizationId: organization.id,
          userId: user.id,
          role: 'owner',
        },
      });
    } else {
      organization = invitedOrg;
    }

    // Check if user already has a workspace (from approval, previous signup, or invitation)
    const existingWorkspace = await prisma.workspace.findFirst({
      where: {
        memberships: {
          some: { userId: user.id },
        },
      },
    });

    let workspace;
    if (invitedWorkspace) {
      // User was invited - use the invited workspace as their primary
      workspace = invitedWorkspace;
    } else if (!existingWorkspace) {
      // Create default workspace for user under their organization
      // Use GitHub-style slug: try clean name first, then add number if taken
      const workspaceSlug = await generateUniqueWorkspaceSlug(finalWorkspaceName);
      workspace = await prisma.workspace.create({
        data: {
          id: randomUUID(),
          name: finalWorkspaceName,
          slug: workspaceSlug,
          organizationId: organization.id,
          billingPlan: 'free',
          isActive: true,
          updatedAt: new Date(),
          memberships: {
            create: {
              id: randomUUID(),
              userId: user.id,
              role: 'owner',
            },
          },
          environments: {
            create: [
              {
                id: randomUUID(),
                name: 'Development',
                slug: 'dev',
                description: 'Development environment for testing',
                sortOrder: 1,
                isProduction: false,
                updatedAt: new Date(),
              },
              {
                id: randomUUID(),
                name: 'Test',
                slug: 'test',
                description: 'Test environment',
                sortOrder: 2,
                isProduction: false,
                updatedAt: new Date(),
              },
              {
                id: randomUUID(),
                name: 'Production',
                slug: 'prod',
                description: 'Production environment',
                sortOrder: 3,
                isProduction: true,
                updatedAt: new Date(),
              },
            ],
          },
        },
      });
    } else {
      workspace = existingWorkspace;
    }

    return NextResponse.json(
      {
        message: 'User created successfully',
        user: {
          id: user.id,
          email: user.email,
        },
        workspace: {
          id: workspace.id,
          name: workspace.name,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: 'Invalid input', details: error.issues },
        { status: 400 }
      );
    }

    console.error('Signup error:', error);
    // Log more details about the error
    if (error instanceof Error) {
      console.error('Signup error details:', {
        name: error.name,
        message: error.message,
        stack: error.stack,
      });
    }
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
