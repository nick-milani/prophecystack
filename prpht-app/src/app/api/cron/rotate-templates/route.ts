/**
 * POST /api/cron/rotate-templates
 * 
 * Hourly template rotation endpoint.
 * Called by Vercel Cron or external scheduler.
 * 
 * Requires CRON_SECRET header for security.
 */

import { NextRequest, NextResponse } from 'next/server';
import { 
  rotateTemplates, 
  getRotationSettings, 
  initializeDynamicTemplates 
} from '@/lib/templates/rotation';

export async function POST(req: NextRequest) {
  try {
    // Verify cron secret
    const cronSecret = req.headers.get('x-cron-secret');
    if (cronSecret !== process.env.CRON_SECRET) {
      console.warn('[Cron] Unauthorized rotation attempt');
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Check if auto-rotation is enabled
    const settings = await getRotationSettings();
    if (!settings.enableAutoRotation) {
      return NextResponse.json({ 
        message: 'Auto-rotation is disabled',
        skipped: true,
      });
    }

    // Initialize templates if this is first run
    const initialized = await initializeDynamicTemplates();
    if (initialized > 0) {
      console.log(`[Cron] Initialized ${initialized} built-in templates`);
    }

    // Perform rotation
    const result = await rotateTemplates('cron');

    if (!result.success) {
      console.error('[Cron] Rotation failed:', result.error);
      return NextResponse.json({ 
        error: 'Rotation failed',
        details: result.error,
      }, { status: 500 });
    }

    console.log(`[Cron] Rotation complete:`, {
      rotatedOut: result.rotatedOut.length,
      rotatedIn: result.rotatedIn.length,
      generated: result.generated.length,
      totalActive: result.totalActive,
    });

    return NextResponse.json({
      ...result,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[Cron] Template rotation error:', error);
    return NextResponse.json({ 
      error: 'Internal server error',
      message: error instanceof Error ? error.message : 'Unknown error',
    }, { status: 500 });
  }
}

// Also support GET for easy testing (still requires auth)
export async function GET(req: NextRequest) {
  return POST(req);
}
