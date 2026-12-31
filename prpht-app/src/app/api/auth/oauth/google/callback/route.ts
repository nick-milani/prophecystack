/**
 * Google OAuth callback endpoint (LEGACY)
 * This route redirects to the generic OAuth callback for backward compatibility.
 * New code should use /api/auth/oauth/callback directly.
 */

import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  // Redirect to generic OAuth callback route
  const { searchParams } = new URL(request.url);
  const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  
  // Forward all params to the generic OAuth callback route
  const genericCallbackUrl = new URL('/api/auth/oauth/callback', baseUrl);
  searchParams.forEach((value, key) => {
    genericCallbackUrl.searchParams.set(key, value);
  });
  
  return NextResponse.redirect(genericCallbackUrl.toString());
}
