/**
 * Signed, short-lived OAuth `state`.
 *
 * The state comes back through the browser, so it is untrusted unless signed. It
 * carries only ids: callbacks load endpoints and credentials on the server.
 */

import { createHash } from 'crypto';
import { SignJWT, jwtVerify } from 'jose';

export type OAuthFlow = 'web' | 'mobile';

export interface OAuthState {
  integrationId: string;
  environmentId: string;
  userId: string;
}

// Derived so a state can never pass as a session or access token, or the reverse
function getKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error('AUTH_SECRET or NEXTAUTH_SECRET must be set');
  return createHash('sha256').update(`oauth-state:${secret}`).digest();
}

export async function createOAuthState(flow: OAuthFlow, state: OAuthState): Promise<string> {
  return new SignJWT({ ...state })
    .setProtectedHeader({ alg: 'HS256' })
    .setAudience(`oauth-${flow}`)
    .setIssuedAt()
    .setExpirationTime('10m')
    .sign(getKey());
}

/** Returns null if the state is forged, expired, or from the other flow. */
export async function verifyOAuthState(flow: OAuthFlow, token: string): Promise<OAuthState | null> {
  const key = getKey();
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ['HS256'],
      audience: `oauth-${flow}`,
    });
    const { integrationId, environmentId, userId } = payload;
    if (
      typeof integrationId !== 'string' ||
      typeof environmentId !== 'string' ||
      typeof userId !== 'string'
    ) {
      return null;
    }
    return { integrationId, environmentId, userId };
  } catch {
    return null;
  }
}
