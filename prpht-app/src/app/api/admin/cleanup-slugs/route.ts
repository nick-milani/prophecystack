import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

// Regex to detect timestamp-based slugs (ends with 10+ digits)
const TIMESTAMP_SLUG_REGEX = /-?\d{10,}$/;

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

async function generateUniqueOrgSlug(baseName: string, excludeId?: string): Promise<string> {
  const baseSlug = slugify(baseName);
  
  const existing = await prisma.organization.findFirst({
    where: { 
      slug: baseSlug,
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
    },
  });
  
  if (!existing) return baseSlug;
  
  let counter = 1;
  while (true) {
    const slug = `${baseSlug}${counter}`;
    const exists = await prisma.organization.findFirst({
      where: { 
        slug,
        ...(excludeId ? { NOT: { id: excludeId } } : {}),
      },
    });
    if (!exists) return slug;
    counter++;
  }
}

async function generateUniqueWorkspaceSlug(baseName: string, excludeId?: string): Promise<string> {
  const baseSlug = slugify(baseName);
  
  const existing = await prisma.workspace.findFirst({
    where: { 
      slug: baseSlug,
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
    },
  });
  
  if (!existing) return baseSlug;
  
  let counter = 1;
  while (true) {
    const slug = `${baseSlug}${counter}`;
    const exists = await prisma.workspace.findFirst({
      where: { 
        slug,
        ...(excludeId ? { NOT: { id: excludeId } } : {}),
      },
    });
    if (!exists) return slug;
    counter++;
  }
}

/**
 * POST /api/admin/cleanup-slugs
 * 
 * Cleans up ugly timestamp-based slugs to GitHub-style slugs.
 * System admin only.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only system admins can run cleanup
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isSystemAdmin: true },
    });
    
    if (!user?.isSystemAdmin) {
      return NextResponse.json({ error: 'Forbidden - System Admin required' }, { status: 403 });
    }

    const results = {
      organizations: { checked: 0, updated: 0, changes: [] as { old: string; new: string; name: string }[] },
      workspaces: { checked: 0, updated: 0, changes: [] as { old: string; new: string; name: string }[] },
    };

    // Clean up organizations
    const orgs = await prisma.organization.findMany({
      select: { id: true, name: true, slug: true },
    });
    
    results.organizations.checked = orgs.length;
    
    for (const org of orgs) {
      if (TIMESTAMP_SLUG_REGEX.test(org.slug)) {
        const newSlug = await generateUniqueOrgSlug(org.name, org.id);
        
        await prisma.organization.update({
          where: { id: org.id },
          data: { slug: newSlug },
        });
        
        results.organizations.updated++;
        results.organizations.changes.push({
          old: org.slug,
          new: newSlug,
          name: org.name,
        });
      }
    }

    // Clean up workspaces
    const workspaces = await prisma.workspace.findMany({
      select: { id: true, name: true, slug: true },
    });
    
    results.workspaces.checked = workspaces.length;
    
    for (const ws of workspaces) {
      if (TIMESTAMP_SLUG_REGEX.test(ws.slug)) {
        const newSlug = await generateUniqueWorkspaceSlug(ws.name, ws.id);
        
        await prisma.workspace.update({
          where: { id: ws.id },
          data: { slug: newSlug },
        });
        
        results.workspaces.updated++;
        results.workspaces.changes.push({
          old: ws.slug,
          new: newSlug,
          name: ws.name,
        });
      }
    }

    return NextResponse.json({
      success: true,
      message: `Cleaned up ${results.organizations.updated} org(s) and ${results.workspaces.updated} workspace(s)`,
      results,
    });
  } catch (error: any) {
    console.error('Slug cleanup error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

/**
 * GET /api/admin/cleanup-slugs
 * 
 * Preview what would be cleaned up (dry run).
 * System admin only.
 */
export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isSystemAdmin: true },
    });
    
    if (!user?.isSystemAdmin) {
      return NextResponse.json({ error: 'Forbidden - System Admin required' }, { status: 403 });
    }

    const preview = {
      organizations: [] as { id: string; name: string; currentSlug: string }[],
      workspaces: [] as { id: string; name: string; currentSlug: string }[],
    };

    // Find orgs with timestamp slugs
    const orgs = await prisma.organization.findMany({
      select: { id: true, name: true, slug: true },
    });
    
    for (const org of orgs) {
      if (TIMESTAMP_SLUG_REGEX.test(org.slug)) {
        preview.organizations.push({
          id: org.id,
          name: org.name,
          currentSlug: org.slug,
        });
      }
    }

    // Find workspaces with timestamp slugs
    const workspaces = await prisma.workspace.findMany({
      select: { id: true, name: true, slug: true },
    });
    
    for (const ws of workspaces) {
      if (TIMESTAMP_SLUG_REGEX.test(ws.slug)) {
        preview.workspaces.push({
          id: ws.id,
          name: ws.name,
          currentSlug: ws.slug,
        });
      }
    }

    return NextResponse.json({
      needsCleanup: preview.organizations.length > 0 || preview.workspaces.length > 0,
      count: {
        organizations: preview.organizations.length,
        workspaces: preview.workspaces.length,
      },
      preview,
    });
  } catch (error: any) {
    console.error('Slug preview error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

