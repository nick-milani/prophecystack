/**
 * Mobile Google OAuth callback
 * Exchanges the code for tokens and redirects to the mobile app
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import { generateTokens } from '@/lib/auth-mobile';
import { createUserWorkspaceSetup } from '@/lib/auth/workspace-setup';

// Sign-in tokens only ever go to the app, never to an address from the request
const returnScheme = 'psapp';

interface GoogleUserInfo {
  id: string;
  email: string;
  verified_email: boolean;
  name?: string;
  given_name?: string;
  family_name?: string;
  picture?: string;
}

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const code = searchParams.get('code');
    const error = searchParams.get('error');
    
    // Auto-detect country from Vercel's IP geolocation (free, can't be spoofed without VPN)
    const country = request.headers.get('x-vercel-ip-country') || null;
    const timezone = request.headers.get('x-vercel-ip-timezone') || null;

    // Handle error from Google
    if (error) {
      const errorUrl = `${returnScheme}://auth/error?error=${encodeURIComponent(error)}`;
      return NextResponse.redirect(errorUrl);
    }

    if (!code) {
      const errorUrl = `${returnScheme}://auth/error?error=no_code`;
      return NextResponse.redirect(errorUrl);
    }

    // Exchange code for tokens
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
    const redirectUri = `${baseUrl}/api/mobile/auth/google/callback`;

    // Add timeout to token exchange (10 seconds)
    const tokenController = new AbortController();
    const tokenTimeout = setTimeout(() => tokenController.abort(), 10000);

    let tokenResponse: Response;
    try {
      tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          code,
          client_id: clientId!,
          client_secret: clientSecret!,
          redirect_uri: redirectUri,
          grant_type: 'authorization_code',
        }),
        signal: tokenController.signal,
      });
    } finally {
      clearTimeout(tokenTimeout);
    }

    if (!tokenResponse.ok) {
      const errorData = await tokenResponse.text();
      console.error('Google token exchange failed:', errorData);
      const errorUrl = `${returnScheme}://auth/error?error=token_exchange_failed`;
      return NextResponse.redirect(errorUrl);
    }

    const tokenData = await tokenResponse.json();
    const { access_token } = tokenData;

    // Get user info from Google with timeout (10 seconds)
    const userInfoController = new AbortController();
    const userInfoTimeout = setTimeout(() => userInfoController.abort(), 10000);

    let userInfoResponse: Response;
    try {
      userInfoResponse = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
        headers: {
          Authorization: `Bearer ${access_token}`,
        },
        signal: userInfoController.signal,
      });
    } finally {
      clearTimeout(userInfoTimeout);
    }

    if (!userInfoResponse.ok) {
      const errorUrl = `${returnScheme}://auth/error?error=userinfo_failed`;
      return NextResponse.redirect(errorUrl);
    }

    const userInfo: GoogleUserInfo = await userInfoResponse.json();

    if (!userInfo.email) {
      const errorUrl = `${returnScheme}://auth/error?error=no_email`;
      return NextResponse.redirect(errorUrl);
    }

    // Find or create user - optimize with parallel queries where possible
    let [user, waitlistEntry] = await Promise.all([
      prisma.user.findUnique({
        where: { email: userInfo.email },
      }),
      // Only check waitlist if we might need it (optimization)
      prisma.waitlistEntry.findUnique({
        where: { email: userInfo.email },
      }),
    ]);

    if (user?.deletedAt) {
      const errorUrl = `${returnScheme}://auth/error?error=account_deleted`;
      return NextResponse.redirect(errorUrl);
    }

    if (!user) {
      // Check waitlist
      if (!waitlistEntry || waitlistEntry.status !== 'approved') {
        const errorUrl = `${returnScheme}://auth/error?error=not_approved&email=${encodeURIComponent(userInfo.email)}`;
        return NextResponse.redirect(errorUrl);
      }

      // Create user with auto-detected country
      const result = await prisma.$transaction(async (tx) => {
        const displayName = userInfo.given_name 
          ? `${userInfo.given_name}${userInfo.family_name ? ` ${userInfo.family_name}` : ''}`
          : userInfo.name || userInfo.email.split('@')[0];

        // Create user with auto-detected country
        const newUser = await tx.user.create({
          data: {
            id: crypto.randomUUID(),
            email: userInfo.email,
            googleId: userInfo.id,
            emailVerified: userInfo.verified_email,
            isOnboarded: false,
            profilePictureUrl: userInfo.picture,
            displayName,
            country, // Auto-detected from IP geolocation
            timezone, // Auto-detected timezone
          },
        });

        return newUser;
      });

      // Create organization and workspace setup (outside transaction for better error handling)
      const displayName = userInfo.given_name 
        ? `${userInfo.given_name}${userInfo.family_name ? ` ${userInfo.family_name}` : ''}`
        : userInfo.name || userInfo.email.split('@')[0];

      await createUserWorkspaceSetup({
        userId: result.id,
        userEmail: userInfo.email,
        displayName,
      });

      user = result;
    } else if (!user.googleId) {
      // Link Google to existing account
      // Also set country/timezone if not already set
      await prisma.user.update({
        where: { id: user.id },
        data: { 
          googleId: userInfo.id,
          profilePictureUrl: user.profilePictureUrl || userInfo.picture,
          country: user.country || country,
          timezone: user.timezone || timezone,
        },
      });
    } else if (!user.country && country) {
      // User exists with Google linked, but no country - update it
      await prisma.user.update({
        where: { id: user.id },
        data: { 
          country,
          timezone: user.timezone || timezone,
        },
      });
    }

    // Generate JWT tokens using shared auth module (same format as regular login)
    const tokens = await generateTokens(user.id, user.email);

    // Redirect to mobile app with tokens
    const successUrl = `${returnScheme}://auth/success?accessToken=${encodeURIComponent(tokens.accessToken)}&refreshToken=${encodeURIComponent(tokens.refreshToken)}&email=${encodeURIComponent(user.email)}`;
    
    return NextResponse.redirect(successUrl);
  } catch (error) {
    console.error('[Google OAuth] Callback error:', error);
    console.error('[Google OAuth] Error stack:', error instanceof Error ? error.stack : 'No stack');
    // Include error type in redirect for debugging
    const errorType = error instanceof Error ? error.name : 'unknown';
    const errorUrl = `${returnScheme}://auth/error?error=server_error&type=${encodeURIComponent(errorType)}`;
    return NextResponse.redirect(errorUrl);
  }
}

