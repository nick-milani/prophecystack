import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';

// Username validation: 3-30 chars, lowercase alphanumeric and underscores, must start with letter
const usernameRegex = /^[a-z][a-z0-9_]{2,29}$/;

// Reserved usernames that can't be used
const RESERVED_USERNAMES = [
  'admin', 'administrator', 'root', 'system', 'support', 'help',
  'prpht', 'prophecy', 'prophecies', 'prophet',
  'api', 'app', 'www', 'mail', 'email', 'ftp', 'blog',
  'settings', 'profile', 'account', 'login', 'logout', 'signup', 'register',
  'home', 'about', 'contact', 'terms', 'privacy', 'legal',
  'user', 'users', 'member', 'members',
  'mod', 'moderator', 'staff', 'official', 'verified',
];

/**
 * GET /api/mobile/users/check-username?username=xxx
 * 
 * Check if a username is available and valid.
 */
export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const username = searchParams.get('username');
    
    if (!username) {
      return NextResponse.json({ 
        available: false, 
        error: 'Username is required' 
      }, { status: 400 });
    }
    
    const normalizedUsername = username.toLowerCase().trim();
    
    // Check minimum length
    if (normalizedUsername.length < 3) {
      return NextResponse.json({ 
        available: false, 
        error: 'Username must be at least 3 characters' 
      });
    }
    
    // Check maximum length
    if (normalizedUsername.length > 30) {
      return NextResponse.json({ 
        available: false, 
        error: 'Username must be at most 30 characters' 
      });
    }
    
    // Check format
    if (!usernameRegex.test(normalizedUsername)) {
      return NextResponse.json({ 
        available: false, 
        error: 'Username must start with a letter and contain only lowercase letters, numbers, and underscores' 
      });
    }
    
    // Check reserved usernames
    if (RESERVED_USERNAMES.includes(normalizedUsername)) {
      return NextResponse.json({ 
        available: false, 
        error: 'This username is reserved' 
      });
    }
    
    // Check if username is taken
    const existingUser = await prisma.user.findUnique({
      where: { username: normalizedUsername },
    });
    
    if (existingUser) {
      return NextResponse.json({ 
        available: false, 
        error: 'This username is already taken' 
      });
    }
    
    return NextResponse.json({ 
      available: true,
      username: normalizedUsername,
    });
  } catch (error) {
    console.error('Username check error:', error);
    return NextResponse.json({ 
      available: false, 
      error: 'Failed to check username' 
    }, { status: 500 });
  }
}
