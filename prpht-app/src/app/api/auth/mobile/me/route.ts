import { NextRequest, NextResponse } from 'next/server';
import { verifyAccessToken, extractBearerToken, getMobileUser } from '@/lib/auth-mobile';

/**
 * GET /api/auth/mobile/me
 * 
 * Get current user info.
 * Requires valid access token in Authorization header.
 */
export async function GET(req: NextRequest) {
  try {
    // Extract token from Authorization header
    const authHeader = req.headers.get('authorization');
    const token = extractBearerToken(authHeader);
    
    if (!token) {
      return NextResponse.json(
        { error: 'Missing authorization token' },
        { status: 401 }
      );
    }
    
    // Verify token
    let payload;
    try {
      payload = await verifyAccessToken(token);
    } catch (verifyError) {
      console.error('[mobile/me] Token verification error:', verifyError);
      return NextResponse.json(
        { error: 'Token verification failed' },
        { status: 401 }
      );
    }
    
    if (!payload) {
      return NextResponse.json(
        { error: 'Invalid or expired token' },
        { status: 401 }
      );
    }
    
    // Get user info
    let user;
    try {
      user = await getMobileUser(payload.sub);
    } catch (userError) {
      console.error('[mobile/me] Get user error for userId:', payload.sub, userError);
      return NextResponse.json(
        { error: 'Database error fetching user' },
        { status: 500 }
      );
    }
    
    if (!user) {
      return NextResponse.json(
        { error: 'User not found' },
        { status: 404 }
      );
    }
    
    return NextResponse.json({ user });
  } catch (error) {
    console.error('[mobile/me] Unexpected error:', error);
    
    return NextResponse.json(
      { error: 'Failed to get user info' },
      { status: 500 }
    );
  }
}

