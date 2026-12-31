/**
 * POST /api/mobile/templates/:id/rate
 * GET /api/mobile/templates/:id/rate
 * 
 * Rate a template or get rating info.
 */

import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';
import { z } from 'zod';

const rateSchema = z.object({
  // Rating from 1-5, supports half stars (1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5)
  rating: z.number().min(1).max(5).refine(
    (val) => val % 0.5 === 0,
    { message: 'Rating must be in 0.5 increments (1, 1.5, 2, 2.5, etc.)' }
  ),
  review: z.string().max(500).optional(),
});

// Rate a template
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
    const body = await req.json();
    const data = rateSchema.parse(body);

    // Find the template
    const template = await prisma.dynamicTemplate.findUnique({
      where: { templateId },
    });

    if (!template) {
      return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    }

    // Check if user has already rated this template
    const existingRating = await prisma.templateRating.findUnique({
      where: {
        templateId_userId: {
          templateId: template.id,
          userId: auth.userId,
        },
      },
    });

    let rating;
    let isUpdate = false;

    if (existingRating) {
      // Update existing rating
      const oldRating = existingRating.rating;
      rating = await prisma.templateRating.update({
        where: { id: existingRating.id },
        data: {
          rating: data.rating,
          review: data.review,
        },
      });

      // Update template aggregate (adjust for changed rating)
      await prisma.dynamicTemplate.update({
        where: { id: template.id },
        data: {
          ratingSum: { increment: data.rating - oldRating },
          averageRating: (template.ratingSum + data.rating - oldRating) / template.ratingCount,
        },
      });
      isUpdate = true;
    } else {
      // Create new rating
      rating = await prisma.templateRating.create({
        data: {
          templateId: template.id,
          userId: auth.userId,
          rating: data.rating,
          review: data.review,
        },
      });

      // Update template aggregate
      const newRatingCount = template.ratingCount + 1;
      const newRatingSum = template.ratingSum + data.rating;
      await prisma.dynamicTemplate.update({
        where: { id: template.id },
        data: {
          ratingSum: newRatingSum,
          ratingCount: newRatingCount,
          averageRating: newRatingSum / newRatingCount,
        },
      });
    }

    // Get updated template stats
    const updatedTemplate = await prisma.dynamicTemplate.findUnique({
      where: { id: template.id },
      select: {
        averageRating: true,
        ratingCount: true,
      },
    });

    return NextResponse.json({
      success: true,
      isUpdate,
      rating: {
        id: rating.id,
        rating: rating.rating,
        review: rating.review,
        createdAt: rating.createdAt,
      },
      templateStats: {
        averageRating: updatedTemplate?.averageRating || 0,
        ratingCount: updatedTemplate?.ratingCount || 0,
      },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    console.error('Error rating template:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// Get rating info for a template
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { id: templateId } = await params;

    const template = await prisma.dynamicTemplate.findUnique({
      where: { templateId },
      select: {
        id: true,
        templateId: true,
        name: true,
        averageRating: true,
        ratingCount: true,
      },
    });

    if (!template) {
      return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    }

    // Get user's rating if authenticated
    let userRating = null;
    if (auth.userId) {
      const rating = await prisma.templateRating.findUnique({
        where: {
          templateId_userId: {
            templateId: template.id,
            userId: auth.userId,
          },
        },
      });
      if (rating) {
        userRating = {
          rating: rating.rating,
          review: rating.review,
          createdAt: rating.createdAt,
        };
      }
    }

    // Get recent reviews
    const recentReviews = await prisma.templateRating.findMany({
      where: {
        templateId: template.id,
        review: { not: null },
      },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: {
        rating: true,
        review: true,
        createdAt: true,
      },
    });

    // Get rating distribution
    const ratingDistribution = await prisma.templateRating.groupBy({
      by: ['rating'],
      where: { templateId: template.id },
      _count: { rating: true },
    });

    const distribution = {
      1: 0, 2: 0, 3: 0, 4: 0, 5: 0,
      ...Object.fromEntries(
        ratingDistribution.map(r => [r.rating, r._count.rating])
      ),
    };

    return NextResponse.json({
      templateId: template.templateId,
      name: template.name,
      averageRating: template.averageRating,
      ratingCount: template.ratingCount,
      userRating,
      recentReviews,
      distribution,
    });
  } catch (error) {
    console.error('Error fetching rating info:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

// Delete user's rating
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

    const template = await prisma.dynamicTemplate.findUnique({
      where: { templateId },
    });

    if (!template) {
      return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    }

    const existingRating = await prisma.templateRating.findUnique({
      where: {
        templateId_userId: {
          templateId: template.id,
          userId: auth.userId,
        },
      },
    });

    if (!existingRating) {
      return NextResponse.json({ error: 'No rating found' }, { status: 404 });
    }

    // Delete the rating
    await prisma.templateRating.delete({
      where: { id: existingRating.id },
    });

    // Update template aggregate
    const newRatingCount = Math.max(0, template.ratingCount - 1);
    const newRatingSum = Math.max(0, template.ratingSum - existingRating.rating);
    await prisma.dynamicTemplate.update({
      where: { id: template.id },
      data: {
        ratingSum: newRatingSum,
        ratingCount: newRatingCount,
        averageRating: newRatingCount > 0 ? newRatingSum / newRatingCount : 0,
      },
    });

    return NextResponse.json({ success: true, message: 'Rating deleted' });
  } catch (error) {
    console.error('Error deleting rating:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
