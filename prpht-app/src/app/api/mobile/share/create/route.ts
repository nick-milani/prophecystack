import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';
import { randomUUID } from 'crypto';

const createShareSchema = z.object({
  prophecyId: z.string(),
});

interface ProphecySettings {
  icon?: string;
  templateId?: string;
  userValues?: Record<string, string>;
  createdFrom?: string;
}

/**
 * POST /api/mobile/share/create
 * 
 * Creates a shareable link for a prophecy.
 * Shares the "recipe" (template), not the user's specific values.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { prophecyId } = createShareSchema.parse(body);

    // Verify prophecy exists and user has access
    const prophecy = await prisma.prophecy.findFirst({
      where: {
        id: prophecyId,
        workspace: {
          memberships: {
            some: { userId: auth.userId },
          },
        },
      },
      select: {
        id: true,
        name: true,
        description: true,
        settings: true,
      },
    });

    if (!prophecy) {
      return NextResponse.json({ error: 'Prophecy not found' }, { status: 404 });
    }

    // Extract templateId from settings if available
    const settings = (prophecy.settings || {}) as ProphecySettings;
    const templateId = settings.templateId || null;

    // Generate short share ID
    const shareId = randomUUID().slice(0, 8);
    const baseUrl = process.env.NEXTAUTH_URL || 'https://prophecystack.ai';
    const shareUrl = `${baseUrl}/p/${shareId}`;

    // Check for existing share
    const existingShare = await prisma.prophecyShare.findFirst({
      where: {
        prophecyId,
        sharedByUserId: auth.userId,
        expiresAt: {
          gt: new Date(),
        },
      },
    });

    if (existingShare) {
      return NextResponse.json({
        shareId: existingShare.shareUrl.split('/').pop(),
        shareUrl: existingShare.shareUrl,
        cardImageUrl: null,
      });
    }

    // Create new share - stores templateId so recipients can go through creation flow
    await prisma.prophecyShare.create({
      data: {
        prophecyId,
        sharedByUserId: auth.userId,
        shareUrl,
        templateId, // Store template ID for creation flow
        expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
      },
    });

    return NextResponse.json({
      shareId,
      shareUrl,
      cardImageUrl: null,
    });
  } catch (error) {
    console.error('Error creating share:', error);
    
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
    }
    
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

