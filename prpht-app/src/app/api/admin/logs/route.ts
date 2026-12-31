import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { logBuffer } from '@/lib/logging';
import { prisma } from '@/lib/db/prisma';

export async function GET(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only system admins can view logs
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isSystemAdmin: true },
    });
    if (!user?.isSystemAdmin) {
      return NextResponse.json({ error: 'Forbidden - System Admin access required' }, { status: 403 });
    }

    const searchParams = req.nextUrl.searchParams;
    const limit = parseInt(searchParams.get('limit') || '100', 10);
    const level = searchParams.get('level') as 'info' | 'warn' | 'error' | 'debug' | undefined;

    const logs = logBuffer.getLogs(limit, level);
    const stats = logBuffer.getStats();

    return NextResponse.json({
      logs: logs.map((log) => ({
        ...log,
        timestamp: log.timestamp.toISOString(),
      })),
      stats,
    });
  } catch (error: any) {
    console.error('Error fetching logs:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const session = await getSession(req);
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Only system admins can clear logs
    const user = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { isSystemAdmin: true },
    });
    if (!user?.isSystemAdmin) {
      return NextResponse.json({ error: 'Forbidden - System Admin access required' }, { status: 403 });
    }

    logBuffer.clear();

    return NextResponse.json({ success: true, message: 'Logs cleared' });
  } catch (error: any) {
    console.error('Error clearing logs:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

