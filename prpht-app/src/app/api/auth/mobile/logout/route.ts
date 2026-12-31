import { NextRequest, NextResponse } from 'next/server';
import { verifyAccessToken, extractBearerToken, revokeAllTokens } from '@/lib/auth-mobile';

/**
 * POST /api/auth/mobile/logout
 * 
 * Logout user by revoking all refresh tokens.
 * This effectively logs out from all devices.
 */
export async function POST(req: NextRequest) {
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
    const payload = await verifyAccessToken(token);
    
    if (!payload) {
      return NextResponse.json(
        { error: 'Invalid or expired token' },
        { status: 401 }
      );
    }
    
    // Revoke all refresh tokens for this user
    await revokeAllTokens(payload.sub);
    
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Logout error:', error);
    
    return NextResponse.json(
      { error: 'Logout failed' },
      { status: 500 }
    );
  }
}

