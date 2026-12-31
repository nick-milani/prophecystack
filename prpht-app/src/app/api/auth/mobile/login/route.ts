import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db/prisma';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { generateTokens, getMobileUser } from '@/lib/auth-mobile';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1, 'Password is required'),
});

/**
 * POST /api/auth/mobile/login
 * 
 * Login with email and password.
 * Returns JWT tokens and user info.
 */
export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, password } = loginSchema.parse(body);
    
    // Find user
    const user = await prisma.user.findUnique({
      where: { email },
    });
    
    if (!user) {
      return NextResponse.json(
        { error: 'Invalid email or password' },
        { status: 401 }
      );
    }
    
    // Check if account is deleted
    if (user.deletedAt) {
      return NextResponse.json(
        { error: 'This account has been deleted' },
        { status: 401 }
      );
    }
    
    // Check password
    if (!user.passwordHash) {
      return NextResponse.json(
        { error: 'Invalid email or password' },
        { status: 401 }
      );
    }
    
    const passwordValid = await bcrypt.compare(password, user.passwordHash);
    
    if (!passwordValid) {
      return NextResponse.json(
        { error: 'Invalid email or password' },
        { status: 401 }
      );
    }
    
    // Generate tokens
    const tokens = await generateTokens(user.id, user.email);
    
    // Get user info
    const mobileUser = await getMobileUser(user.id);
    
    return NextResponse.json({
      user: mobileUser,
      ...tokens,
    });
  } catch (error) {
    console.error('Mobile login error:', error);
    
    if (error instanceof z.ZodError) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return NextResponse.json(
        { error: (error as any).errors?.[0]?.message || 'Validation error' },
        { status: 400 }
      );
    }
    
    return NextResponse.json(
      { error: 'Login failed. Please try again.' },
      { status: 500 }
    );
  }
}

