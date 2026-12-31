/**
 * Google OAuth initiation endpoint (LEGACY)
 * This route redirects to the generic OAuth route for backward compatibility.
 * New code should use /api/auth/oauth directly.
 */

import { NextRequest, NextResponse } from 'next/server';

export async function GET(request: NextRequest) {
  // Redirect to generic OAuth route
  const { searchParams } = new URL(request.url);
  const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  
  // Forward all params to the generic OAuth route
  const genericOAuthUrl = new URL('/api/auth/oauth', baseUrl);
  searchParams.forEach((value, key) => {
    genericOAuthUrl.searchParams.set(key, value);
  });
  
  return NextResponse.redirect(genericOAuthUrl.toString());
}
