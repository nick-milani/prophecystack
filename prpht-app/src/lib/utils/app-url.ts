/**
 * Get the canonical app URL for the current environment.
 * 
 * Priority:
 * 1. NEXT_PUBLIC_APP_URL env var (explicit override)
 * 2. Development: http://localhost:3000
 * 3. Production: https://prophecystack.ai
 * 
 * Note: We intentionally DO NOT use VERCEL_URL because:
 * - It changes per deployment (my-app-xxx.vercel.app)
 * - Webhook URLs need to be stable
 * - External services should always use our custom domain
 * 
 * Environment setup:
 * - Local dev: No env var needed (auto-detects localhost)
 * - Production: Set NEXT_PUBLIC_APP_URL=https://prophecystack.ai
 * - Test/Staging: Set NEXT_PUBLIC_APP_URL=https://test.prophecystack.ai (future)
 */
export function getAppUrl(): string {
  // 1. Explicit override always wins
  if (process.env.NEXT_PUBLIC_APP_URL) {
    return process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, ''); // Remove trailing slash
  }
  
  // 2. Development detection
  if (process.env.NODE_ENV === 'development') {
    return 'http://localhost:3000';
  }
  
  // 3. Production fallback - NEVER use Vercel's auto-generated URLs
  return 'https://prophecystack.ai';
}

/**
 * Get the webhook URL for a given path.
 */
export function getWebhookUrl(webhookPath: string): string {
  return `${getAppUrl()}/api/webhooks/p/${webhookPath}`;
}

