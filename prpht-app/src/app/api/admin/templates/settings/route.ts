/**
 * GET/PATCH /api/admin/templates/settings
 * 
 * Get or update template rotation settings.
 * Admin only.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';
import { 
  getRotationSettings, 
  updateSystemSetting,
} from '@/lib/templates/rotation';
import { z } from 'zod';

const settingsSchema = z.object({
  templateCap: z.number().min(5).max(100).optional(),
  rotationPercent: z.number().min(5).max(50).optional(),
  rotationIntervalHours: z.number().min(1).max(24).optional(),
  enableAutoRotation: z.boolean().optional(),
});

async function requireSystemAdmin(req: NextRequest) {
  const session = await getSession(req);
  if (!session?.user?.id) {
    return { error: 'Unauthorized', status: 401 };
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { isSystemAdmin: true, email: true },
  });

  if (!user?.isSystemAdmin) {
    return { error: 'Admin access required', status: 403 };
  }

  return { userId: session.user.id, email: user.email };
}

export async function GET(req: NextRequest) {
  const auth = await requireSystemAdmin(req);
  if ('error' in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const settings = await getRotationSettings();
    
    // Get all system settings with metadata
    const allSettings = await prisma.systemSetting.findMany({
      where: {
        key: {
          in: [
            'template_cap',
            'rotation_percent',
            'rotation_interval_hours',
            'enable_auto_rotation',
          ],
        },
      },
    });

    const settingsMap = allSettings.reduce((acc, s) => {
      acc[s.key] = {
        value: s.value,
        updatedBy: s.updatedBy,
        updatedAt: s.updatedAt,
      };
      return acc;
    }, {} as Record<string, unknown>);

    return NextResponse.json({
      settings,
      metadata: settingsMap,
      description: {
        templateCap: 'Maximum number of active templates at any time (5-100)',
        rotationPercent: 'Percentage of templates to rotate each cycle (5-50%)',
        rotationIntervalHours: 'Hours between automatic rotations (1-24)',
        enableAutoRotation: 'Whether automatic hourly rotation is enabled',
      },
    });
  } catch (error) {
    console.error('[Admin] Error fetching settings:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  const auth = await requireSystemAdmin(req);
  if ('error' in auth) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const body = await req.json();
    const updates = settingsSchema.parse(body);

    const settingKeys: Record<string, string> = {
      templateCap: 'template_cap',
      rotationPercent: 'rotation_percent',
      rotationIntervalHours: 'rotation_interval_hours',
      enableAutoRotation: 'enable_auto_rotation',
    };

    const updated: string[] = [];

    for (const [key, value] of Object.entries(updates)) {
      if (value !== undefined) {
        const dbKey = settingKeys[key];
        await updateSystemSetting(
          dbKey,
          value,
          auth.userId,
          `Updated by admin: ${auth.email}`
        );
        updated.push(key);
      }
    }

    console.log(`[Admin] ${auth.email} updated settings:`, updated);

    const newSettings = await getRotationSettings();

    return NextResponse.json({
      success: true,
      updated,
      settings: newSettings,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    console.error('[Admin] Error updating settings:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
