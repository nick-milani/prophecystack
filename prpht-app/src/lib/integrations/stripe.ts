/**
 * Stripe integration utilities (OAuth flow)
 * 
 * Note: This file handles OAuth setup ONLY.
 * Users write their own Stripe API calls in prophecy steps using fetch().
 * No Stripe SDK needed on the server.
 */

/**
 * Get Stripe OAuth authorization URL
 */
export function getStripeOAuthUrl(
  clientId: string,
  redirectUri: string,
  state: string
): string {
  const params = new URLSearchParams({
    response_type: 'code',
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: 'read_write',
    state,
  });

  return `https://connect.stripe.com/oauth/authorize?${params.toString()}`;
}

/**
 * Exchange OAuth code for access token
 */
export async function exchangeStripeCode(
  code: string,
  clientId: string,
  clientSecret: string
): Promise<{
  access_token: string;
  refresh_token: string;
  stripe_user_id: string;
  scope: string;
}> {
  const response = await fetch('https://connect.stripe.com/oauth/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      client_id: clientId,
      client_secret: clientSecret,
      code,
    }),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(`Stripe OAuth error: ${error.error || response.statusText}`);
  }

  return response.json();
}

/**
 * Refresh Stripe access token
 */
export async function refreshStripeToken(
  refreshToken: string,
  clientId: string,
  clientSecret: string
): Promise<{
  access_token: string;
  refresh_token: string;
  scope: string;
}> {
  const response = await fetch('https://connect.stripe.com/oauth/token', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
    }),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(`Stripe token refresh error: ${error.error || response.statusText}`);
  }

  return response.json();
}

/**
 * Test Stripe connection with access token
 */
export async function testStripeConnection(accessToken: string): Promise<boolean> {
  try {
    const response = await fetch('https://api.stripe.com/v1/account', {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    return response.ok;
  } catch {
    return false;
  }
}

/**
 * Get Stripe account info
 */
export async function getStripeAccount(accessToken: string): Promise<any> {
  const response = await fetch('https://api.stripe.com/v1/account', {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!response.ok) {
    throw new Error('Failed to fetch Stripe account');
  }

  return response.json();
}

