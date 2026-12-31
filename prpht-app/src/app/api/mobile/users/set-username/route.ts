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

const setUsernameSchema = z.object({
  username: z.string()
    .min(3, 'Username must be at least 3 characters')
    .max(30, 'Username must be at most 30 characters')
    .regex(usernameRegex, 'Username must start with a letter and contain only lowercase letters, numbers, and underscores'),
});

/**
 * POST /api/mobile/users/set-username
 * 
 * Set username for current user (for OAuth users who don't have one yet).
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }
    
    const body = await req.json();
    const parsed = setUsernameSchema.safeParse(body);
    
    if (!parsed.success) {
      return NextResponse.json({ 
        error: parsed.error.issues[0]?.message || 'Invalid username' 
      }, { status: 400 });
    }
    
    const normalizedUsername = parsed.data.username.toLowerCase().trim();
    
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
    
    // Check if user already has a username
    if (user.username) {
      return NextResponse.json({ 
        error: 'Username is already set. Contact support to change it.' 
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
    
    // Update user with username
    const updatedUser = await prisma.user.update({
      where: { id: auth.userId },
      data: {
        username: normalizedUsername,
        profileSlug: normalizedUsername, // Also set as profile slug
        // Set displayName if not already set
        displayName: user.displayName || normalizedUsername,
      },
    });
    
    return NextResponse.json({
      success: true,
      username: updatedUser.username,
      displayName: updatedUser.displayName,
    });
  } catch (error) {
    console.error('Set username error:', error);
    return NextResponse.json({ 
      error: 'Failed to set username' 
    }, { status: 500 });
  }
}
