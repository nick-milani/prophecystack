import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { authenticateRequest } from '@/lib/auth-api-key';
import { z } from 'zod';

// Username validation: 3-30 chars, lowercase alphanumeric and underscores, must start with letter
const usernameRegex = /^[a-z][a-z0-9_]{2,29}$/;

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

const changeUsernameSchema = z.object({
  newUsername: z.string()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username must be at most 30 characters')
    .regex(usernameRegex, 'Username must start with a letter and contain only lowercase letters, numbers, and underscores'),
  confirmChange: z.boolean(),
});

/**
 * POST /api/mobile/users/change-username
 * 
 * Change username for current user.
 * Requires confirmChange: true to acknowledge that the old username may be taken by someone else.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }
    
    const body = await req.json();
    const parsed = changeUsernameSchema.safeParse(body);
    
    if (!parsed.success) {
      return NextResponse.json({ 
        error: parsed.error.issues[0]?.message || 'Invalid request' 
      }, { status: 400 });
    }
    
    const { newUsername, confirmChange } = parsed.data;
    const normalizedUsername = newUsername.toLowerCase().trim();
    
    // Require explicit confirmation
    if (!confirmChange) {
      return NextResponse.json({ 
        error: 'You must confirm the username change. Your old username will become available for others to claim.',
        requiresConfirmation: true,
      }, { status: 400 });
    }
    
    // Check reserved usernames
    if (RESERVED_USERNAMES.includes(normalizedUsername)) {
      return NextResponse.json({ 
        error: 'This username is reserved' 
      }, { status: 400 });
    }
    
    // Get current user
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
    });
    
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }
    
    // Check if new username is same as current
    if (user.username === normalizedUsername) {
      return NextResponse.json({ 
        error: 'This is already your username' 
      }, { status: 400 });
    }
    
    // Check if username is taken
    const existingUser = await prisma.user.findUnique({
      where: { username: normalizedUsername },
    });
    
    if (existingUser) {
      return NextResponse.json({ 
        error: 'This username is already taken' 
      }, { status: 400 });
    }
    
    // Store old username for the response
    const oldUsername = user.username;
    
    // Update user with new username
    const updatedUser = await prisma.user.update({
      where: { id: auth.userId },
      data: {
        username: normalizedUsername,
        profileSlug: normalizedUsername, // Also update profile slug
      },
    });
    
    return NextResponse.json({
      success: true,
      oldUsername,
      newUsername: updatedUser.username,
      message: `Username changed from @${oldUsername || '(none)'} to @${updatedUser.username}. Your old username is now available for others to claim.`,
    });
  } catch (error) {
    console.error('Change username error:', error);
    return NextResponse.json({ 
      error: 'Failed to change username' 
    }, { status: 500 });
  }
}

/**
 * GET /api/mobile/users/change-username
 * 
 * Get current username info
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
        username: true,
        displayName: true,
        createdAt: true,
      },
    });
    
    if (!user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }
    
    return NextResponse.json({
      username: user.username,
      displayName: user.displayName,
      canChange: true, // Users can always change their username
      warning: 'Changing your username will make your old username available for anyone to claim. Links to your profile using your old username will no longer work.',
    });
  } catch (error) {
    console.error('Get username error:', error);
    return NextResponse.json({ error: 'Failed to get username' }, { status: 500 });
  }
}
