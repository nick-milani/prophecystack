'use client';

import React, { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'react-hot-toast';
import { AuthCard } from './AuthCard';
import { GoogleOAuthButton } from './GoogleOAuthButton';
import { Divider } from './Divider';

export const LoginCard: React.FC = () => {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [isLoading, setIsLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const result = await signIn('credentials', {
        email,
        password,
        redirect: false,
      });

      if (result?.error) {
        // Parse specific error messages
        const errorMessage = result.error;
        if (errorMessage.includes('waitlist')) {
          toast.error('Please join the waitlist first');
        } else if (errorMessage.includes('pending')) {
          toast.error('Your access request is pending approval');
        } else if (errorMessage.includes('create an account')) {
          toast.error('Please create an account first');
        } else {
          toast.error('Invalid email or password');
        }
      } else if (result?.ok) {
        router.push('/dashboard');
        router.refresh();
      }
    } catch (error) {
      toast.error('An error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <AuthCard>
      <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#f2f2ff' }}>
          Sign in
        </h2>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <GoogleOAuthButton text="Sign in with Google" />

        <Divider />

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', textAlign: 'left' }}>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="Email"
            required
            style={{
              width: '100%',
              background: '#1f2937',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              borderRadius: '8px',
              padding: '0.5rem 1rem',
              color: '#f2f2ff',
              fontSize: '0.875rem',
            }}
          />
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            required
            style={{
              width: '100%',
              background: '#1f2937',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              borderRadius: '8px',
              padding: '0.5rem 1rem',
              color: '#f2f2ff',
              fontSize: '0.875rem',
            }}
          />
          <div style={{ textAlign: 'right', marginTop: '-0.5rem' }}>
            <Link
              href="/forgot-password"
              style={{
                color: '#00ff41',
                textDecoration: 'none',
                fontSize: '0.75rem',
              }}
            >
              Forgot password?
            </Link>
          </div>
          <button
            type="submit"
            disabled={isLoading}
            style={{
              width: '100%',
              background: '#00ff41',
              color: '#050505',
              fontWeight: 700,
              fontSize: '0.9375rem',
              padding: '0.5rem 1rem',
              borderRadius: '8px',
              border: 'none',
              cursor: isLoading ? 'not-allowed' : 'pointer',
              opacity: isLoading ? 0.6 : 1,
              transition: 'opacity 0.2s',
            }}
          >
            {isLoading ? 'Signing in...' : 'Sign in'}
          </button>
        </form>
      </div>
    </AuthCard>
  );
};

