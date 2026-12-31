/**
 * Secure invite token generation and verification
 * Uses HMAC-SHA256 to sign email + timestamp
 */

import crypto from 'crypto';

const TOKEN_EXPIRY_DAYS = 7; // Tokens expire after 7 days

function getSecret(): string {
  const secret = process.env.NEXTAUTH_SECRET || process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error('NEXTAUTH_SECRET or AUTH_SECRET must be set');
  }
  return secret;
}

/**
 * Generate a signed invite token for an email address
 * Format: base64(email:timestamp:signature)
 */
export function generateInviteToken(email: string): string {
  const timestamp = Date.now();
  const payload = `${email}:${timestamp}`;
  
  const signature = crypto
    .createHmac('sha256', getSecret())
    .update(payload)
    .digest('hex');
  
  const token = Buffer.from(`${payload}:${signature}`).toString('base64url');
  return token;
}

/**
 * Verify an invite token
 * Returns the email if valid, null if invalid or expired
 */
export function verifyInviteToken(token: string): { email: string; valid: boolean; error?: string } {
  try {
    const decoded = Buffer.from(token, 'base64url').toString();
    const parts = decoded.split(':');
    
    if (parts.length !== 3) {
      return { email: '', valid: false, error: 'Invalid token format' };
    }
    
    const [email, timestampStr, providedSignature] = parts;
    const timestamp = parseInt(timestampStr, 10);
    
    if (isNaN(timestamp)) {
      return { email: '', valid: false, error: 'Invalid timestamp' };
    }
    
    // Check expiry
    const expiryMs = TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000;
    if (Date.now() - timestamp > expiryMs) {
      return { email, valid: false, error: 'Token expired' };
    }
    
    // Verify signature
    const payload = `${email}:${timestamp}`;
    const expectedSignature = crypto
      .createHmac('sha256', getSecret())
      .update(payload)
      .digest('hex');
    
    // Timing-safe comparison
    const sigBuffer = Buffer.from(providedSignature);
    const expectedBuffer = Buffer.from(expectedSignature);
    
    if (sigBuffer.length !== expectedBuffer.length || 
        !crypto.timingSafeEqual(sigBuffer, expectedBuffer)) {
      return { email: '', valid: false, error: 'Invalid signature' };
    }
    
    return { email, valid: true };
  } catch (error) {
    console.error('Token verification error:', error);
    return { email: '', valid: false, error: 'Token verification failed' };
  }
}

