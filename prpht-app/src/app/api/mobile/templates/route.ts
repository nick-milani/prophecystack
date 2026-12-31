import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { initializeDynamicTemplates } from '@/lib/templates/rotation';
import { getAllTemplatesFromSchemas } from '@/lib/templates/template-schema';

// Sync built-in templates from schemas (always keep them up to date)
async function syncBuiltInTemplates() {
  const schemaTemplates = getAllTemplatesFromSchemas();
  
  for (const template of schemaTemplates) {
    try {
      await prisma.dynamicTemplate.upsert({
        where: { templateId: template.templateId },
        create: {
          templateId: template.templateId,
          name: template.name,
          description: template.description,
          category: template.category,
          icon: template.icon,
          sfSymbol: template.sfSymbol,
          viralAngle: template.viralAngle || null,
          promptsJson: template.promptsJson as any,
          workflowJson: template.workflowJson as any,
          isActive: true,
          isBuiltIn: true,
          isWorldwide: template.isWorldwide,
          activatedAt: new Date(),
          // Note: createdByUserId is nullable, no need to set it for built-in templates
        },
        update: {
          name: template.name,
          description: template.description,
          promptsJson: template.promptsJson as any,
          workflowJson: template.workflowJson as any,
          isActive: true,
          isBuiltIn: true,
          isWorldwide: template.isWorldwide,
        },
      });
    } catch (error) {
      console.error(`[Templates API] Failed to sync ${template.name}:`, error);
    }
  }
}

// Minimum executions needed before popularity sorting kicks in
const MIN_EXECUTIONS_FOR_POPULARITY = 10;

// Format a template for mobile response
function formatTemplate(t: any, isPinned: boolean = false) {
  return {
    id: t.templateId,
    name: t.name,
    description: t.description,
    category: t.category,
    icon: t.icon,
    sfSymbol: t.sfSymbol,
    viralAngle: t.viralAngle,
    promptCount: Array.isArray(t.promptsJson) ? (t.promptsJson as unknown[]).length : 0,
    // Popularity metrics
    executionCount: t.executionCount,
    usageCount: t.usageCount,
    // Rating info
    averageRating: t.averageRating,
    ratingCount: t.ratingCount,
    // Geographic
    country: t.country,
    isWorldwide: t.isWorldwide,
    // Flags
    generatedByAi: t.generatedByAi,
    isPinned,
  };
}

/**
 * GET /api/mobile/templates
 * 
 * Returns list of active AI-generated templates for mobile app.
 * Pinned templates are returned separately and always shown.
 * 
 * Query params:
 * - category: Filter by category (social, money, entertainment, daily, petty, career, dating)
 * - sort: Sort order (popular, rating, recent, default)
 * - country: Filter by country code (e.g., "US") or "worldwide" for all
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const searchParams = req.nextUrl.searchParams;
    const category = searchParams.get('category');
    const sort = searchParams.get('sort') || 'default';
    const countryFilter = searchParams.get('country');

    // Get user's country and pinned templates
    let userCountry: string | null = null;
    let pinnedTemplateIds: string[] = [];
    
    if (auth.userId) {
      const user = await prisma.user.findUnique({
        where: { id: auth.userId },
        select: { 
          country: true,
          pinnedTemplates: {
            select: { templateId: true },
            orderBy: { pinnedAt: 'desc' },
          },
        },
      });
      userCountry = user?.country || null;
      pinnedTemplateIds = user?.pinnedTemplates.map(p => p.templateId) || [];
    }

    // Fetch pinned templates (always shown, regardless of filters)
    let pinnedTemplates: any[] = [];
    if (pinnedTemplateIds.length > 0) {
      pinnedTemplates = await prisma.dynamicTemplate.findMany({
        where: {
          id: { in: pinnedTemplateIds },
          // Only filter by category if specified
          ...(category ? { category } : {}),
        },
      });
    }

    // Build where clause for regular templates
    const whereClause: Record<string, unknown> = {
      isActive: true,
      // Exclude pinned templates from regular list
      ...(pinnedTemplateIds.length > 0 ? { id: { notIn: pinnedTemplateIds } } : {}),
    };

    if (category) {
      whereClause.category = category;
    }

    // Country filtering (only for non-pinned templates)
    // "worldwide" means show ALL templates (no country filter)
    // If no filter specified, show all templates
    // Only apply country filter if a specific country is requested (not "worldwide")
    if (countryFilter && countryFilter !== 'worldwide') {
      // Specific country filter: show templates for that country OR worldwide templates
      whereClause.OR = [
        { country: countryFilter },
        { isWorldwide: true },
      ];
    } else if (!countryFilter && userCountry) {
      // No explicit filter, but user has a country: show templates for their country OR worldwide templates
      whereClause.OR = [
        { country: userCountry },
        { isWorldwide: true },
      ];
    }
    // If countryFilter === 'worldwide' or no filter at all: show all templates (no country restriction)

    // Build order by clause based on sort option
    let orderBy: Record<string, string>[] = [
      { usageCount: 'desc' },
      { createdAt: 'desc' },
    ];

    // Check if we have enough data for popularity sorting
    const totalExecutions = await prisma.dynamicTemplate.aggregate({
      _sum: { executionCount: true },
    });
    const hasEnoughData = (totalExecutions._sum.executionCount || 0) >= MIN_EXECUTIONS_FOR_POPULARITY;

    if (sort === 'popular' && hasEnoughData) {
      orderBy = [
        { executionCount: 'desc' },
        { usageCount: 'desc' },
      ];
    } else if (sort === 'rating') {
      // Highest rating (by average rating, then by number of ratings for tie-breaking)
      orderBy = [
        { averageRating: 'desc' },
        { ratingCount: 'desc' },
      ];
    } else if (sort === 'most_ratings') {
      // Most ratings (by rating count, then by average rating for tie-breaking)
      orderBy = [
        { ratingCount: 'desc' },
        { averageRating: 'desc' },
      ];
    } else if (sort === 'recent') {
      // Recently added (by creation date)
      orderBy = [
        { createdAt: 'desc' },
      ];
    }

    // Always sync built-in templates from schemas (ensures new templates appear)
    await syncBuiltInTemplates().catch(err => {
      console.error('[Templates API] Failed to sync built-in templates:', err);
    });

    // Get regular templates from database
    let dynamicTemplates = await prisma.dynamicTemplate.findMany({
      where: whereClause,
      orderBy,
    });

    // If no templates exist, trigger AI generation
    if (dynamicTemplates.length === 0 && pinnedTemplates.length === 0 && !category && !countryFilter) {
      initializeDynamicTemplates().catch(err => {
        console.error('[Templates API] Background init failed:', err);
      });
      
      return NextResponse.json({ 
        pinnedTemplates: [],
        templates: [],
        meta: {
          sort,
          hasEnoughDataForPopularity: false,
          userCountry,
          countryFilter,
          totalCount: 0,
          pinnedCount: 0,
          generating: true,
          message: 'Templates are being generated. Please refresh in a moment.',
        },
      });
    }

    // Format templates
    const formattedPinned = pinnedTemplates.map(t => formatTemplate(t, true));
    const formattedRegular = dynamicTemplates.map(t => formatTemplate(t, false));

    return NextResponse.json({ 
      pinnedTemplates: formattedPinned,
      templates: formattedRegular,
      meta: {
        sort,
        hasEnoughDataForPopularity: hasEnoughData,
        userCountry,
        countryFilter,
        totalCount: formattedRegular.length,
        pinnedCount: formattedPinned.length,
      },
    });
  } catch (error) {
    console.error('Error fetching templates:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

