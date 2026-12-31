import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { getTemplateById } from '@/lib/engine';

interface StoredPrompt {
  id: string;
  type: string;
  label: string;
  placeholder?: string;
  required?: boolean;
  defaultValue?: string;
  options?: Array<{ value: string; label: string }>;
  toneOptions?: Array<{ value: string; label: string; emoji?: string }>;
  allowExamples?: boolean;
  examplesPlaceholder?: string;
  dataType?: string;
}

interface ProphecySettings {
  icon?: string;
  templateId?: string;
  userValues?: Record<string, string>;
  createdFrom?: string;
  prompts?: StoredPrompt[]; // Prompts asked during creation (for AI-generated)
  source?: string;
}

/**
 * GET /api/mobile/share/:id
 * 
 * Gets shared prophecy preview (no auth required).
 * Returns template info so the recipient can go through the creation flow themselves.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const resolvedParams = await Promise.resolve(params);
    const shareId = resolvedParams.id;

    // Find share by URL
    const baseUrl = process.env.NEXTAUTH_URL || 'https://prophecystack.ai';
    const shareUrl = `${baseUrl}/p/${shareId}`;

    const share = await prisma.prophecyShare.findUnique({
      where: { shareUrl },
      include: {
        prophecy: {
          select: {
            id: true,
            name: true,
            description: true,
            settings: true,
          },
        },
        sharedBy: {
          select: {
            email: true,
          },
        },
      },
    });

    if (!share) {
      return NextResponse.json({ error: 'Share not found' }, { status: 404 });
    }

    // Check if expired
    if (share.expiresAt && share.expiresAt < new Date()) {
      return NextResponse.json({ error: 'Share has expired' }, { status: 410 });
    }

    const settings = (share.prophecy.settings || {}) as ProphecySettings;
    const templateId = share.templateId || settings.templateId;
    
    // Get template info if this was created from a template
    let template = null;
    if (templateId) {
      template = getTemplateById(templateId);
    }

    // Determine SF Symbol and icon
    const sfSymbol = template?.sfSymbol || settings.icon ? null : getSfSymbol(share.prophecy.name);
    const icon = settings.icon || template?.icon || getDefaultEmoji(share.prophecy.name);

    // For AI-generated prophecies, get the prompts that were asked
    // These will be used to create a dynamic creation flow for recipients
    const prompts = settings.prompts || [];
    const isAIGenerated = settings.source === 'ai_generated' && !templateId;

    return NextResponse.json({
      id: shareId,
      name: share.prophecy.name,
      description: share.prophecy.description || template?.description || '',
      icon,
      sfSymbol: sfSymbol || template?.sfSymbol || 'wand.and.stars',
      sharedBy: share.sharedBy.email.split('@')[0], // Just show username part
      usageCount: share.activationCount,
      // Template info for creation flow
      templateId: templateId || null,
      templateName: template?.name || null,
      // For AI-generated: include prompts so recipients can fill them in
      prompts: isAIGenerated ? prompts : null,
      isAIGenerated,
      // Flag indicating this opens a creation flow, not a direct clone
      requiresSetup: true,
    });
  } catch (error) {
    console.error('Error fetching share:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

function getSfSymbol(name: string): string {
  const lower = name.toLowerCase();
  
  if (lower.includes('text') || lower.includes('message')) return 'message.fill';
  if (lower.includes('birthday')) return 'gift.fill';
  if (lower.includes('email')) return 'envelope.fill';
  if (lower.includes('weather') || lower.includes('wear')) return 'cloud.sun.fill';
  if (lower.includes('spending') || lower.includes('money')) return 'creditcard.fill';
  if (lower.includes('drama') || lower.includes('twitter')) return 'bubble.left.and.bubble.right.fill';
  if (lower.includes('ex ') || lower.includes('watch')) return 'eye.fill';
  if (lower.includes('stock')) return 'chart.line.uptrend.xyaxis';
  if (lower.includes('music')) return 'music.note';
  
  return 'wand.and.stars';
}

function getDefaultEmoji(name: string): string {
  const lower = name.toLowerCase();
  
  if (lower.includes('text') || lower.includes('message') || lower.includes('mom')) return '💬';
  if (lower.includes('birthday')) return '🎂';
  if (lower.includes('email')) return '✉️';
  if (lower.includes('weather') || lower.includes('wear')) return '☀️';
  if (lower.includes('spending') || lower.includes('money') || lower.includes('roast')) return '💸';
  if (lower.includes('drama') || lower.includes('twitter')) return '🍿';
  if (lower.includes('ex') || lower.includes('watch')) return '👁️';
  if (lower.includes('stock')) return '📈';
  if (lower.includes('music')) return '🎵';
  
  return '🔮';
}

