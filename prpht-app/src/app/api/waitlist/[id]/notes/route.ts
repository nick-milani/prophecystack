import { NextRequest, NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { prisma } from '@/lib/db/prisma';

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const session = await getSession(req);
    // In production, check if user is admin
    if (!session?.user?.id) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Handle both sync and async params (Next.js 15 compatibility)
    const resolvedParams = await Promise.resolve(params);
    const entryId = resolvedParams.id;

    if (!entryId) {
      return NextResponse.json({ error: 'Entry ID is required' }, { status: 400 });
    }

    const body = await req.json();
    const { notes } = body;

    // Check if entry exists
    const existingEntry = await prisma.waitlistEntry.findUnique({
      where: { id: entryId },
    });

    if (!existingEntry) {
      return NextResponse.json({ error: 'Waitlist entry not found' }, { status: 404 });
    }

    // Extract agentContext from existing notes if it exists
    const existingNotes = existingEntry.notes || '';
    const agentContextMatch = existingNotes.match(/\n\n\[Agent Context\]:\s*(.+?)$/s);
    const existingAgentContext = agentContextMatch ? agentContextMatch[1].trim() : null;

    // Update notes (preserve agentContext if it exists)
    let updatedNotes = notes || null;
    if (existingAgentContext) {
      // If there's existing agentContext, append it to new notes
      if (updatedNotes) {
        updatedNotes = `${updatedNotes}\n\n[Agent Context]: ${existingAgentContext}`;
      } else {
        updatedNotes = `[Agent Context]: ${existingAgentContext}`;
      }
    }

    const entry = await prisma.waitlistEntry.update({
      where: { id: entryId },
      data: {
        notes: updatedNotes,
      },
    });

    // If user exists and we have agentContext, update their agentContext
    if (existingAgentContext) {
      const user = await prisma.user.findUnique({
        where: { email: entry.email },
      });

      if (user) {
        await prisma.user.update({
          where: { id: user.id },
          data: { agentContext: existingAgentContext },
        });
      }
    }

    return NextResponse.json({ success: true, entry });
  } catch (error: any) {
    console.error('Waitlist notes update error:', error);
    return NextResponse.json(
      { error: error.message || 'Internal server error' },
      { status: 500 }
    );
  }
}

