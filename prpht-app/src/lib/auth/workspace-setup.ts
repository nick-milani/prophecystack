/**
 * Shared helper for creating organization and workspace setup for new users
 * Used by both manual signup and OAuth flows to ensure consistency
 */

import { prisma } from '@/lib/db/prisma';
import { generateUniqueOrgSlug, generateUniqueWorkspaceSlug } from '@/lib/utils/slug';
import { randomUUID } from 'crypto';

interface CreateWorkspaceSetupOptions {
  userId: string;
  userEmail: string;
  displayName?: string;
  orgName?: string;
  workspaceName?: string;
  agentContext?: string | null;
}

interface WorkspaceSetupResult {
  organization: { id: string; name: string; slug: string };
  workspace: { id: string; name: string; slug: string };
}

/**
 * Creates organization and workspace setup for a new user
 * This ensures all users have the required structure regardless of signup method
 */
export async function createUserWorkspaceSetup(
  options: CreateWorkspaceSetupOptions
): Promise<WorkspaceSetupResult> {
  const { userId, userEmail, displayName, orgName, workspaceName, agentContext } = options;

  // Generate names from display name or email
  const baseDisplayName = displayName || userEmail.split('@')[0];
  const finalOrgName = orgName || `${baseDisplayName}'s Org`;
  const finalWorkspaceName = workspaceName || `${baseDisplayName}'s Workspace`;

  // Check if user already has an organization (from waitlist approval, etc.)
  const existingOrgMembership = await prisma.orgMembership.findFirst({
    where: { userId },
    include: { organization: true },
  });

  let organization;
  if (existingOrgMembership) {
    organization = existingOrgMembership.organization;
  } else {
    // Create new organization
    const orgSlug = await generateUniqueOrgSlug(finalOrgName);
    organization = await prisma.organization.create({
      data: {
        id: randomUUID(),
        name: finalOrgName,
        slug: orgSlug,
        billingPlan: 'free',
        billingEmail: userEmail,
        isActive: true,
        updatedAt: new Date(),
      },
    });

    // Add user as org owner
    await prisma.orgMembership.create({
      data: {
        id: randomUUID(),
        organizationId: organization.id,
        userId,
        role: 'owner',
      },
    });
  }

  // Check if user already has a workspace
  const existingWorkspace = await prisma.workspace.findFirst({
    where: {
      memberships: {
        some: { userId },
      },
    },
  });

  let workspace;
  if (!existingWorkspace) {
    // Create default workspace for user under their organization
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
            userId,
            role: 'owner',
          },
        },
        environments: {
          create: [
            {
              id: randomUUID(),
              name: 'Production',
              slug: 'prod',
              description: 'Production environment',
              sortOrder: 1,
              isProduction: true,
              updatedAt: new Date(),
            },
          ],
        },
      },
    });
  } else {
    workspace = existingWorkspace;
    // If workspace exists but doesn't have organizationId, link it to the new org
    if (!workspace.organizationId) {
      workspace = await prisma.workspace.update({
        where: { id: workspace.id },
        data: { organizationId: organization.id },
      });
    }
    // Note: We preserve the existing workspace name even if user provided a different one
    // This is intentional - if workspace was pre-created (e.g., by admin), we keep it
  }

  return {
    organization: {
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
    },
    workspace: {
      id: workspace.id,
      name: workspace.name,
      slug: workspace.slug,
    },
  };
}
