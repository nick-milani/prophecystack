import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

/**
 * GET /api/mobile/integrations/available
 * 
 * Returns all available integrations from the IntegrationProvider table.
 * This enables mobile to dynamically discover what integrations exist
 * and what they need (OAuth vs API key, scopes, etc.)
 * 
 * Providers are stored in the database, not hardcoded.
 * Agent can create new providers dynamically when users need them.
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    // Get all active integration providers from database
    const integrationProviders = await prisma.integrationProvider.findMany({
      where: { isActive: true },
      orderBy: [
        { verifiedAt: 'desc' }, // Verified providers first
        { totalSuccessfulRuns: 'desc' }, // Then by usage
        { name: 'asc' },
      ],
    });

    // Get user's workspace to check which integrations are already connected
    const membership = await prisma.workspaceMembership.findFirst({
      where: { userId: auth.userId },
      include: { workspace: true },
    });

    let connectedProviders: string[] = [];
    
    if (membership) {
      const integrations = await prisma.integrationAccount.findMany({
        where: { workspaceId: membership.workspaceId },
        include: {
          credentials: {
            where: { status: 'active' },
            select: { id: true },
          },
        },
      });
      
      connectedProviders = integrations
        .filter(i => i.credentials.length > 0)
        .map(i => i.provider.toLowerCase());
    }

    // Transform database records to API response
    const providers = integrationProviders.map(provider => {
      const isOAuth = provider.connectionMethod === 'oauth';
      const oauthConfig = provider.oauthConfig as Record<string, unknown> | null;
      
      return {
        id: provider.slug,
        name: provider.name,
        description: provider.description || '',
        icon: provider.icon || '🔌',
        sfSymbol: provider.sfSymbol || 'link',
        connectionMethod: provider.connectionMethod,
        category: provider.category,
        capabilities: provider.capabilities,
        dataTypes: provider.dataTypes,
        isConnected: connectedProviders.includes(provider.slug.toLowerCase()),
        supportsOAuth: isOAuth && !!oauthConfig,
        oauthProvider: provider.slug, // The slug IS the OAuth provider key
        // Only include auth fields for non-OAuth providers
        authFields: !isOAuth ? provider.apiKeyFields : undefined,
        // Verification status - helps mobile show confidence
        isVerified: !!provider.verifiedAt,
        totalSuccessfulRuns: provider.totalSuccessfulRuns,
        requiresAppReview: provider.requiresAppReview,
      };
    });

    // Group by category
    const byCategory = providers.reduce((acc, provider) => {
      if (!acc[provider.category]) {
        acc[provider.category] = [];
      }
      acc[provider.category].push(provider);
      return acc;
    }, {} as Record<string, typeof providers>);

    return NextResponse.json({
      providers,
      byCategory,
      categories: Object.keys(byCategory),
    });
  } catch (error) {
    console.error('Error fetching available integrations:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
