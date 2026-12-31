/**
 * POST /api/mobile/templates/:id/pin - Pin a template
 * DELETE /api/mobile/templates/:id/pin - Unpin a template
 * 
 * Pinned templates are always shown to the user regardless of rotation,
 * and don't count toward the total template limit.
 */

import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

// Pin a template
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: templateId } = await params;

    // Find the template
    const template = await prisma.dynamicTemplate.findUnique({
      where: { templateId },
    });

    if (!template) {
      return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    }

    // Check if already pinned
    const existingPin = await prisma.userPinnedTemplate.findUnique({
      where: {
        userId_templateId: {
          userId: auth.userId,
          templateId: template.id,
        },
      },
    });

    if (existingPin) {
      return NextResponse.json({ 
        success: true, 
        message: 'Template already pinned',
        pinnedAt: existingPin.pinnedAt,
      });
    }

    // Create pin
    const pin = await prisma.userPinnedTemplate.create({
      data: {
        userId: auth.userId,
        templateId: template.id,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Template pinned',
      pinnedAt: pin.pinnedAt,
    });
  } catch (error) {
    console.error('Error pinning template:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// Unpin a template
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: templateId } = await params;

    // Find the template
    const template = await prisma.dynamicTemplate.findUnique({
      where: { templateId },
    });

    if (!template) {
      return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    }

    // Delete pin if exists
    await prisma.userPinnedTemplate.deleteMany({
      where: {
        userId: auth.userId,
        templateId: template.id,
      },
    });

    return NextResponse.json({
      success: true,
      message: 'Template unpinned',
    });
  } catch (error) {
    console.error('Error unpinning template:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// Get pin status
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: templateId } = await params;

    // Find the template
    const template = await prisma.dynamicTemplate.findUnique({
      where: { templateId },
    });

    if (!template) {
      return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    }

    // Check if pinned
    const pin = await prisma.userPinnedTemplate.findUnique({
      where: {
        userId_templateId: {
          userId: auth.userId,
          templateId: template.id,
        },
      },
    });

    return NextResponse.json({
      isPinned: !!pin,
      pinnedAt: pin?.pinnedAt || null,
    });
  } catch (error) {
    console.error('Error checking pin status:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
