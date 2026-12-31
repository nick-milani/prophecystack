/**
 * Apple Push Notification Service (APNs) client
 * Uses HTTP/2 for APNs API
 */

import * as http2 from 'http2';
import * as jwt from 'jsonwebtoken';

interface APNsConfig {
  keyId: string;
  teamId: string;
  bundleId: string;
  privateKey: string;
  production: boolean;
}

interface APNsPayload {
  aps: {
    alert?: {
      title: string;
      subtitle?: string;
      body: string;
    } | string;
    badge?: number;
    sound?: string | { critical?: number; name: string; volume?: number };
    'thread-id'?: string;
    category?: string;
    'content-available'?: number;
    'mutable-content'?: number;
  };
  // Custom data
  [key: string]: unknown;
}

export interface PushNotification {
  title: string;
  body: string;
  subtitle?: string;
  category?: 'prophecy_result' | 'prophecy_error' | 'share_received';
  data?: Record<string, unknown>;
  sound?: string;
  badge?: number;
}

let cachedToken: { token: string; expires: number } | null = null;

function getAPNsConfig(): APNsConfig | null {
  const keyId = process.env.APNS_KEY_ID;
  const teamId = process.env.APNS_TEAM_ID;
  const bundleId = process.env.APNS_BUNDLE_ID || 'ai.prophecystack.psapp';
  const privateKey = process.env.APNS_PRIVATE_KEY;
  const production = process.env.NODE_ENV === 'production';

  if (!keyId || !teamId || !privateKey) {
    return null;
  }

  return { keyId, teamId, bundleId, privateKey, production };
}

function generateAPNsToken(config: APNsConfig): string {
  const now = Math.floor(Date.now() / 1000);
  
  // Check cached token
  if (cachedToken && cachedToken.expires > now + 60) {
    return cachedToken.token;
  }

  // Generate new token (valid for 1 hour max, we'll use 55 min)
  const token = jwt.sign(
    { iss: config.teamId, iat: now },
    config.privateKey,
    { algorithm: 'ES256', header: { alg: 'ES256', kid: config.keyId } }
  );

  cachedToken = { token, expires: now + 55 * 60 };
  return token;
}

export async function sendPushNotification(
  deviceToken: string,
  notification: PushNotification
): Promise<{ success: boolean; error?: string }> {
  const config = getAPNsConfig();
  
  if (!config) {
    console.warn('APNs not configured - skipping push notification');
    return { success: false, error: 'APNs not configured' };
  }

  const hostname = config.production
    ? 'api.push.apple.com'
    : 'api.sandbox.push.apple.com';

  const payload: APNsPayload = {
    aps: {
      alert: {
        title: notification.title,
        body: notification.body,
        ...(notification.subtitle && { subtitle: notification.subtitle }),
      },
      sound: notification.sound || 'default',
      category: notification.category,
      'mutable-content': 1,
      ...(notification.badge !== undefined && { badge: notification.badge }),
    },
    ...notification.data,
  };

  const token = generateAPNsToken(config);

  return new Promise((resolve) => {
    const client = http2.connect(`https://${hostname}`);
    
    client.on('error', (err) => {
      console.error('APNs connection error:', err);
      resolve({ success: false, error: err.message });
    });

    const req = client.request({
      ':method': 'POST',
      ':path': `/3/device/${deviceToken}`,
      'authorization': `bearer ${token}`,
      'apns-topic': config.bundleId,
      'apns-push-type': 'alert',
      'apns-priority': '10',
      'apns-expiration': '0',
      'content-type': 'application/json',
    });

    let responseData = '';
    let statusCode: number | undefined;

    req.on('response', (headers) => {
      statusCode = headers[':status'] as number;
    });

    req.on('data', (chunk) => {
      responseData += chunk;
    });

    req.on('end', () => {
      client.close();
      
      if (statusCode === 200) {
        resolve({ success: true });
      } else {
        let error = `APNs error: ${statusCode}`;
        try {
          const parsed = JSON.parse(responseData);
          error = parsed.reason || error;
        } catch {
          // ignore
        }
        console.error('APNs error:', statusCode, responseData);
        resolve({ success: false, error });
      }
    });

    req.on('error', (err) => {
      client.close();
      console.error('APNs request error:', err);
      resolve({ success: false, error: err.message });
    });

    req.write(JSON.stringify(payload));
    req.end();
  });
}

export async function sendPushToUser(
  userId: string,
  notification: PushNotification
): Promise<{ sent: number; failed: number }> {
  // Import prisma here to avoid circular deps
  const { prisma } = await import('@/lib/db/prisma');
  
  // Save notification to DB for Desktop/In-App view
  try {
    await prisma.notification.create({
      data: {
        userId,
        title: notification.title,
        message: notification.body,
        type: notification.category === 'prophecy_error' ? 'error' : 'info',
        data: notification.data ? notification.data as any : undefined,
        isRead: false,
      }
    });
  } catch (e) {
    console.error('Failed to save notification to DB:', e);
    // Don't fail the push if DB save fails
  }
  
  const tokens = await prisma.mobileDeviceToken.findMany({
    where: { userId },
    select: { token: true },
  });

  if (tokens.length === 0) {
    return { sent: 0, failed: 0 };
  }

  const results = await Promise.all(
    tokens.map(t => sendPushNotification(t.token, notification))
  );

  return {
    sent: results.filter(r => r.success).length,
    failed: results.filter(r => !r.success).length,
  };
}

// Notification helpers for common cases
export function prophecyResultNotification(
  prophecyName: string,
  prophecyId: string,
  headline: string,
  prophecyIcon?: string
): PushNotification {
  const icon = prophecyIcon || '🔮';
  return {
    title: `${icon} ${prophecyName}`,
    body: headline,
    category: 'prophecy_result',
    data: {
      type: 'prophecy_result',
      prophecyId,
      prophecyName,
      prophecyIcon: icon,
    },
  };
}

export function prophecyErrorNotification(
  prophecyName: string,
  prophecyId: string,
  error: string,
  prophecyIcon?: string
): PushNotification {
  const icon = prophecyIcon || '⚠️';
  return {
    title: `${icon} ${prophecyName} failed`,
    body: error.slice(0, 100),
    category: 'prophecy_error',
    data: {
      type: 'prophecy_error',
      prophecyId,
      prophecyName,
      prophecyIcon: icon,
    },
  };
}

export function shareReceivedNotification(
  senderName: string,
  prophecyName: string,
  shareId: string
): PushNotification {
  return {
    title: `${senderName} shared a prophecy with you`,
    body: prophecyName,
    category: 'share_received',
    data: {
      type: 'share_received',
      shareId,
    },
  };
}

