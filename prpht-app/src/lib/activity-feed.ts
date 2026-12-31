import { prisma } from '@/lib/db/prisma';

export type ActivityEventType = 
  | 'prophecy_created'
  | 'prophecy_updated'
  | 'prophecy_deleted'
  | 'prophecy_shared'
  | 'prophecy_ran';

interface CreateActivityEventParams {
  userId: string;
  eventType: ActivityEventType;
  prophecyId?: string;
  prophecyName?: string;
  prophecyIcon?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Create an activity feed event
 * This is called when a user creates, updates, or shares a prophecy
 */
export async function createActivityEvent(params: CreateActivityEventParams): Promise<void> {
  const { userId, eventType, prophecyId, prophecyName, prophecyIcon, metadata } = params;

  try {
    // Check if user has any followers (no point creating event if no one will see it)
    const followerCount = await prisma.userFollow.count({
      where: {
        followingId: userId,
        status: 'approved',
      },
    });

    if (followerCount === 0) {
      return; // No followers, skip creating event
    }

    await prisma.activityFeedEvent.create({
      data: {
        userId,
        eventType,
        prophecyId,
        prophecyName,
        prophecyIcon,
        metadata: metadata as unknown as undefined,
      },
    });
  } catch (error) {
    // Don't throw - activity events are non-critical
    console.error('Failed to create activity event:', error);
  }
}

/**
 * Helper to get icon for a prophecy
 */
export function getProphecyIcon(prophecy: { settings?: { icon?: string } | null }): string {
  const settings = prophecy.settings as { icon?: string } | null;
  return settings?.icon || '🔮';
}
