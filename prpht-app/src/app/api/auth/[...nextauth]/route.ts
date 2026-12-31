import NextAuth from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';
import { prisma } from '@/lib/db/prisma';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { createUserWorkspaceSetup } from '@/lib/auth/workspace-setup';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

// Only include Google provider if credentials are configured
const googleClientId = process.env.GOOGLE_CLIENT_ID;
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;

const providers: any[] = [];

// Add Google OAuth if configured
if (googleClientId && googleClientSecret) {
  providers.push(
    GoogleProvider({
      clientId: googleClientId,
      clientSecret: googleClientSecret,
    })
  );
} else {
  console.warn('[NextAuth] Google OAuth not configured - GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET missing');
}

export const authOptions = {
  // Note: PrismaAdapter is not needed when using CredentialsProvider with JWT strategy
  // The adapter is only needed for OAuth providers that need to store sessions in DB
  debug: process.env.NODE_ENV === 'development',
  providers: [
    ...providers,
    // Email/Password
    CredentialsProvider({
      name: 'Credentials',
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.email || !credentials?.password) {
          console.error('Missing credentials');
          throw new Error('Missing email or password');
        }

        try {
          const parsed = loginSchema.parse({
            email: credentials.email,
            password: credentials.password,
          });

          // Check if email is on approved waitlist (or is a registered user)
          const user = await prisma.user.findUnique({
            where: { email: parsed.email },
          });

          // If user doesn't exist, check waitlist status
          if (!user) {
            const waitlistEntry = await prisma.waitlistEntry.findUnique({
              where: { email: parsed.email },
            });

            if (!waitlistEntry) {
              console.error('Email not on waitlist:', parsed.email);
              throw new Error('Please join the waitlist first');
            }

            if (waitlistEntry.status !== 'approved') {
              console.error('Waitlist not approved:', parsed.email, waitlistEntry.status);
              throw new Error('Your access request is pending approval');
            }

            // Email is approved but no account yet - they need to sign up first
            console.error('Approved but no account:', parsed.email);
            throw new Error('Please create an account first');
          }

          // Check if user is deleted
          if (user.deletedAt) {
            console.error('User account is deleted:', parsed.email);
            throw new Error('This account has been deleted. Please contact support.');
          }

          if (!user.passwordHash) {
            console.error('User has no password hash:', parsed.email);
            throw new Error('Invalid credentials');
          }

          const isValid = await bcrypt.compare(
            parsed.password,
            user.passwordHash
          );

          if (!isValid) {
            console.error('Invalid password for:', parsed.email);
            throw new Error('Invalid credentials');
          }

          console.log('Authentication successful for:', parsed.email);
          return {
            id: user.id,
            email: user.email,
            name: user.email,
          };
        } catch (error: any) {
          console.error('Auth error:', error.message || error);
          // Re-throw with message for NextAuth to display
          throw error;
        }
      },
    }),
  ],
  session: {
    strategy: 'jwt' as const,
  },
  pages: {
    signIn: '/',
    signOut: '/',
    error: '/',
  },
  callbacks: {
    // signIn callback runs BEFORE jwt callback - use to block unauthorized users
    async signIn({ user, account }: { user: any; account?: any }) {
      // For Google OAuth, check waitlist status before allowing sign-in
      if (account?.provider === 'google' && user?.email) {
        // Check if user already exists
        const dbUser = await prisma.user.findUnique({
          where: { email: user.email },
        });

        // If user exists and is deleted, block sign-in
        if (dbUser?.deletedAt) {
          console.log('Google user account is deleted:', user.email);
          return '/?error=AccountDeleted';
        }

        // If user doesn't exist, check waitlist
        if (!dbUser) {
          const waitlistEntry = await prisma.waitlistEntry.findUnique({
            where: { email: user.email },
          });

          if (!waitlistEntry) {
            console.log('Google user not on waitlist:', user.email);
            return '/?error=NotOnWaitlist';
          }

          if (waitlistEntry.status !== 'approved') {
            console.log('Google user waitlist pending:', user.email, waitlistEntry.status);
            return '/?error=WaitlistPending';
          }
        }
      }
      
      // Allow sign-in
      return true;
    },
    async jwt({ token, user, account }: { token: any; user?: any; account?: any }) {
      // For OAuth providers (like Google), create/find user in DB
      if (account?.provider === 'google' && user?.email) {
        let dbUser = await prisma.user.findUnique({
          where: { email: user.email },
        });

        // Note: Deleted/waitlist checks are now in signIn callback
        // This code only runs if signIn callback returned true

        if (!dbUser) {
          // User is approved on waitlist (checked in signIn callback) - create account
          // NOTE: For desktop, we defer org/workspace creation until user completes setup
          // For mobile, org/workspace is created automatically in the mobile callback
          const displayName = user.name || user.email.split('@')[0];

          const result = await prisma.$transaction(async (tx) => {
            // Create user
            const newUser = await tx.user.create({
              data: {
                id: crypto.randomUUID(),
                email: user.email,
                googleId: user.id,
                emailVerified: true,
                isOnboarded: false,
                displayName,
              },
            });

            return newUser;
          });

          // Check if user already has org/workspace (shouldn't happen for new users, but check anyway)
          const hasOrg = await prisma.orgMembership.findFirst({
            where: { userId: result.id },
          });
          const hasWorkspace = await prisma.workspaceMembership.findFirst({
            where: { userId: result.id },
          });

          // Only create org/workspace if they don't exist
          // For desktop Google OAuth, we'll redirect to setup page instead
          if (!hasOrg && !hasWorkspace) {
            // Don't create org/workspace here - let user complete setup on /setup page
            // This allows them to customize org/workspace names
            console.log('Created new Google user (desktop) - redirecting to setup:', user.email);
          } else {
            // User already has org/workspace (shouldn't happen, but handle gracefully)
            console.log('Created new Google user with existing org/workspace:', user.email);
          }

          dbUser = result;
        } else if (!dbUser.googleId) {
          // Link Google to existing account
          await prisma.user.update({
            where: { id: dbUser.id },
            data: { googleId: user.id },
          });
        }

        token.id = dbUser.id;
        token.email = dbUser.email;
      } else if (user) {
        // Credentials provider
        token.id = user.id;
        token.email = user.email;
      }
      return token;
    },
    async session({ session, token }: { session: any; token: any }) {
      if (session.user) {
        session.user.id = token.id as string;
        session.user.email = token.email as string;
      }
      return session;
    },
  },
  secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET,
};

const { handlers } = NextAuth(authOptions);

export const { GET, POST } = handlers;

