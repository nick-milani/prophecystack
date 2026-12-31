import { prisma } from '@/lib/db/prisma';

/**
 * Generate a clean slug from a name
 * - Lowercase
 * - Replace spaces and special chars with hyphens
 * - Remove consecutive hyphens
 * - Trim hyphens from start/end
 */
export function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')  // Replace non-alphanumeric with hyphen
    .replace(/-+/g, '-')          // Remove consecutive hyphens
    .replace(/^-|-$/g, '');       // Trim hyphens from start/end
}

/**
 * Generate a unique organization slug (GitHub-style)
 * Tries: acme, acme1, acme2, etc.
 */
export async function generateUniqueOrgSlug(name: string): Promise<string> {
  const baseSlug = slugify(name);
  
  // Try the clean slug first
  const existing = await prisma.organization.findFirst({
    where: { slug: baseSlug },
    select: { id: true },
  });
  
  if (!existing) {
    return baseSlug;
  }
  
  // Find all similar slugs to determine next number
  const similarSlugs = await prisma.organization.findMany({
    where: {
      slug: {
        startsWith: baseSlug,
      },
    },
    select: { slug: true },
  });
  
  // Extract numbers from existing slugs
  const numbers = similarSlugs
    .map(org => {
      const match = org.slug.match(new RegExp(`^${baseSlug}(\\d+)$`));
      return match ? parseInt(match[1], 10) : 0;
    })
    .filter(n => n > 0);
  
  // Find the next available number
  const nextNumber = numbers.length > 0 ? Math.max(...numbers) + 1 : 1;
  
  return `${baseSlug}${nextNumber}`;
}

/**
 * Generate a unique workspace slug (GitHub-style)
 * Tries: acme-workspace, acme-workspace1, acme-workspace2, etc.
 */
export async function generateUniqueWorkspaceSlug(name: string): Promise<string> {
  const baseSlug = slugify(name);
  
  // Try the clean slug first
  const existing = await prisma.workspace.findFirst({
    where: { slug: baseSlug },
    select: { id: true },
  });
  
  if (!existing) {
    return baseSlug;
  }
  
  // Find all similar slugs to determine next number
  const similarSlugs = await prisma.workspace.findMany({
    where: {
      slug: {
        startsWith: baseSlug,
      },
    },
    select: { slug: true },
  });
  
  // Extract numbers from existing slugs
  const numbers = similarSlugs
    .map(ws => {
      const match = ws.slug.match(new RegExp(`^${baseSlug}(\\d+)$`));
      return match ? parseInt(match[1], 10) : 0;
    })
    .filter(n => n > 0);
  
  // Find the next available number
  const nextNumber = numbers.length > 0 ? Math.max(...numbers) + 1 : 1;
  
  return `${baseSlug}${nextNumber}`;
}

