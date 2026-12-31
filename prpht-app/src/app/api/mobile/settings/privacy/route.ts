import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';

// Profile visibility options:
// - public: Anyone can see your profile and prophecies
// - private: Only followers can see your profile; require approval for follow requests
// - hidden: Your profile is completely hidden from discovery
const profileVisibilitySchema = z.enum(['public', 'private', 'hidden']);

// Default prophecy visibility options:
// - public: Prophecies visible to everyone
// - private: Only you can see your prophecies
// - unlisted: Not shown in feeds but accessible via direct link
const defaultProphecyVisibilitySchema = z.enum(['public', 'private', 'unlisted']);

const updatePrivacySchema = z.object({
  profileVisibility: profileVisibilitySchema.optional(),
  defaultProphecyVisibility: defaultProphecyVisibilitySchema.optional(),
  showFollowers: z.boolean().optional(),  // Show follower count publicly
  showFollowing: z.boolean().optional(),  // Show following count publicly
  allowTagging: z.boolean().optional(),   // Allow others to tag you
  showActivityStatus: z.boolean().optional(), // Show when you were last active
});

/**
 * GET /api/mobile/settings/privacy
 * Get current privacy settings
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: {
        profileVisibility: true,
        defaultProphecyVisibility: true,
        showFollowers: true,
        showFollowing: true,
        allowTagging: true,
        showActivityStatus: true,
      },
    });

    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Return user's privacy settings
    const response = {
      profileVisibility: user.profileVisibility || 'hidden',
      defaultProphecyVisibility: user.defaultProphecyVisibility || 'private',
      showFollowers: user.showFollowers ?? true,
      showFollowing: user.showFollowing ?? true,
      allowTagging: user.allowTagging ?? true,
      showActivityStatus: user.showActivityStatus ?? false,
    };
    console.log('[Privacy Settings] GET returning:', JSON.stringify(response));
    return NextResponse.json(response);
  } catch (error) {
    console.error('Error getting privacy settings:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

/**
 * POST /api/mobile/settings/privacy
 * Update privacy settings
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      console.error('[Privacy Settings] Unauthorized request');
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    console.log('[Privacy Settings] Update request for user:', auth.userId, 'Body:', JSON.stringify(body));
    const parsed = updatePrivacySchema.safeParse(body);

    if (!parsed.success) {
      console.error('[Privacy Settings] Validation error:', parsed.error.issues);
      return NextResponse.json({ 
        error: parsed.error.issues[0]?.message || 'Invalid request' 
      }, { status: 400 });
    }

    console.log('[Privacy Settings] Parsed data:', JSON.stringify(parsed.data));
    const updates: Record<string, string | boolean> = {};

    // Update profile visibility if provided
    if (parsed.data.profileVisibility) {
      updates.profileVisibility = parsed.data.profileVisibility;
    }

    // Update default prophecy visibility if provided
    if (parsed.data.defaultProphecyVisibility) {
      updates.defaultProphecyVisibility = parsed.data.defaultProphecyVisibility;
    }

    // Update boolean privacy settings if provided
    if (parsed.data.showFollowers !== undefined) {
      updates.showFollowers = parsed.data.showFollowers;
    }
    if (parsed.data.showFollowing !== undefined) {
      updates.showFollowing = parsed.data.showFollowing;
    }
    if (parsed.data.allowTagging !== undefined) {
      updates.allowTagging = parsed.data.allowTagging;
    }
    if (parsed.data.showActivityStatus !== undefined) {
      updates.showActivityStatus = parsed.data.showActivityStatus;
    }

    // Update user in database
    if (Object.keys(updates).length > 0) {
      console.log('[Privacy Settings] Updating database with:', JSON.stringify(updates));
      const updateResult = await prisma.user.update({
        where: { id: auth.userId },
        data: updates,
      });
      console.log('[Privacy Settings] Database updated successfully. Updated values:', {
        defaultProphecyVisibility: updateResult.defaultProphecyVisibility,
        showActivityStatus: updateResult.showActivityStatus,
        showFollowers: updateResult.showFollowers,
        showFollowing: updateResult.showFollowing,
      });
    } else {
      console.log('[Privacy Settings] No updates to apply');
    }

    // Return updated settings - use fresh query to ensure we get the latest data
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: {
        profileVisibility: true,
        defaultProphecyVisibility: true,
        showFollowers: true,
        showFollowing: true,
        allowTagging: true,
        showActivityStatus: true,
      },
    });
    
    console.log('[Privacy Settings] Returning settings:', {
      defaultProphecyVisibility: user?.defaultProphecyVisibility,
      showActivityStatus: user?.showActivityStatus,
    });

    return NextResponse.json({
      success: true,
      profileVisibility: user?.profileVisibility || 'hidden',
      defaultProphecyVisibility: user?.defaultProphecyVisibility || 'private',
      showFollowers: user?.showFollowers ?? true,
      showFollowing: user?.showFollowing ?? true,
      allowTagging: user?.allowTagging ?? true,
      showActivityStatus: user?.showActivityStatus ?? false,
    });
  } catch (error) {
    console.error('Error updating privacy settings:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
