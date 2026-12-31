'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'react-hot-toast';
import { AuthCard } from '@/components/molecules';

function ResetPasswordForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [token, setToken] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    const tokenParam = searchParams.get('token');
    if (tokenParam) {
      setToken(tokenParam);
    } else {
      toast.error('Invalid reset link. Please request a new password reset.');
      router.push('/');
    }
  }, [searchParams, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!token) {
      toast.error('Invalid reset token');
      return;
    }

    if (password.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }

    if (password !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    setIsLoading(true);

    try {
      const response = await fetch('/api/auth/password-reset/reset', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        toast.error(data.error || 'Failed to reset password');
        return;
      }

      toast.success('Password reset successfully! Redirecting to login...');
      setTimeout(() => {
        router.push('/');
      }, 1500);
    } catch (error) {
      toast.error('An error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  if (!token) {
    return (
      <AuthCard>
        <div style={{ textAlign: 'center' }}>
          <p style={{ color: '#f2f2ff' }}>Loading...</p>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard>
      <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#f2f2ff' }}>
          Reset Your Password
        </h2>
        <p style={{ fontSize: '0.875rem', color: '#9a9ab5', marginTop: '0.5rem' }}>
          Enter your new password below
        </p>
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', textAlign: 'left' }}>
        <div>
          <label
            style={{
              display: 'block',
              fontSize: '0.875rem',
              fontWeight: 500,
              color: '#f2f2ff',
              marginBottom: '0.5rem',
            }}
          >
            New Password
          </label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            placeholder="••••••••"
            style={{
              width: '100%',
              background: '#1f2937',
              border: password && confirmPassword && password !== confirmPassword ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.2)',
              borderRadius: '8px',
              padding: '0.75rem 1rem',
              color: '#f2f2ff',
              fontSize: '0.875rem',
            }}
          />
          <p style={{ fontSize: '0.75rem', color: '#6b7280', marginTop: '0.25rem' }}>
            At least 8 characters
          </p>
        </div>

        <div>
          <label
            style={{
              display: 'block',
              fontSize: '0.875rem',
              fontWeight: 500,
              color: '#f2f2ff',
              marginBottom: '0.5rem',
            }}
          >
            Confirm New Password
          </label>
          <input
            type="password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            required
            minLength={8}
            placeholder="••••••••"
            style={{
              width: '100%',
              background: '#1f2937',
              border: password && confirmPassword && password !== confirmPassword ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.2)',
              borderRadius: '8px',
              padding: '0.75rem 1rem',
              color: '#f2f2ff',
              fontSize: '0.875rem',
            }}
          />
          {password && confirmPassword && password !== confirmPassword && (
            <p style={{ fontSize: '0.75rem', color: '#ef4444', marginTop: '0.25rem' }}>
              Passwords do not match
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={isLoading}
          style={{
            width: '100%',
            background: '#00ff41',
            color: '#ffffff',
            fontWeight: 700,
            fontSize: '0.9375rem',
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            border: 'none',
            cursor: isLoading ? 'not-allowed' : 'pointer',
            opacity: isLoading ? 0.6 : 1,
            transition: 'opacity 0.2s',
            textShadow: '0 1px 2px rgba(0, 0, 0, 0.3)',
            marginTop: '0.5rem',
          }}
        >
          {isLoading ? 'Resetting...' : 'Reset Password'}
        </button>
      </form>

      <div style={{ textAlign: 'center', marginTop: '1.5rem' }}>
        <Link
          href="/"
          style={{
            color: '#00ff41',
            textDecoration: 'none',
            fontSize: '0.875rem',
          }}
        >
          ← Back to Login
        </Link>
      </div>
    </AuthCard>
  );
}

function ResetPasswordFormFallback() {
  return (
    <AuthCard>
      <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#f2f2ff' }}>
          Reset Your Password
        </h2>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}>
        <div style={{ color: '#6b7280' }}>Loading...</div>
      </div>
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#000000',
        padding: '2rem',
      }}
    >
      <div style={{ width: '100%', maxWidth: '28rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
          <h1
            style={{
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas',
              fontSize: '3rem',
              fontWeight: 700,
              color: '#00ff41',
              marginBottom: '0.5rem',
              lineHeight: '4rem',
              letterSpacing: '0.025em',
            }}
          >
            &gt; ps
          </h1>
        </div>

        <Suspense fallback={<ResetPasswordFormFallback />}>
          <ResetPasswordForm />
        </Suspense>
      </div>
    </div>
  );
}

