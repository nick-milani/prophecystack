import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { refreshTokens } from '@/lib/auth-mobile';

const refreshSchema = z.object({
  refreshToken: z.string().min(1, 'Refresh token is required'),
});

/**
 * POST /api/auth/mobile/refresh
 * 
 * Exchange a refresh token for new access and refresh tokens.
 * Implements token rotation for security.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { refreshToken } = refreshSchema.parse(body);
    
    // Validate and rotate tokens
    const tokens = await refreshTokens(refreshToken);
    
    if (!tokens) {
      return NextResponse.json(
        { error: 'Invalid or expired refresh token' },
        { status: 401 }
      );
    }
    
    return NextResponse.json(tokens);
  } catch (error) {
    console.error('Token refresh error:', error);
    
    if (error instanceof z.ZodError) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return NextResponse.json(
        { error: (error as any).errors?.[0]?.message || 'Validation error' },
        { status: 400 }
      );
    }
    
    return NextResponse.json(
      { error: 'Token refresh failed' },
      { status: 500 }
    );
  }
}

