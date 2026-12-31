/**
 * POST /api/admin/templates/rotate
 * 
 * Manually trigger template rotation.
 * Admin only.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { rotateTemplates, initializeDynamicTemplates } from '@/lib/templates/rotation';
import { z } from 'zod';

const rotateSchema = z.object({
  forcePercent: z.number().min(1).max(100).optional(),
  skipGeneration: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isSystemAdmin: true, email: true },
    });

    if (!user?.isSystemAdmin) {
      return NextResponse.json({ error: 'Admin access required' }, { status: 403 });
    }

    // Parse options
    let options = {};
    try {
      const body = await req.json();
      options = rotateSchema.parse(body);
    } catch {
      // No body or invalid body is fine, use defaults
    }

    // Initialize templates if needed
    const initialized = await initializeDynamicTemplates();
    if (initialized > 0) {
      console.log(`[Admin] ${user.email} initialized ${initialized} templates`);
    }

    // Perform rotation
    const result = await rotateTemplates(session.user.id, options);

    if (!result.success) {
      return NextResponse.json({ 
        error: 'Rotation failed',
        details: result.error,
      }, { status: 500 });
    }

    console.log(`[Admin] ${user.email} triggered rotation:`, {
      rotatedOut: result.rotatedOut.length,
      rotatedIn: result.rotatedIn.length,
      generated: result.generated.length,
    });

    return NextResponse.json({
      ...result,
      message: 'Rotation completed',
      triggeredBy: user.email,
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[Admin] Rotation error:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
