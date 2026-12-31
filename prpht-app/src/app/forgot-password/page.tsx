'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'react-hot-toast';
import { AuthCard } from '@/components/molecules';

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [emailSent, setEmailSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const response = await fetch('/api/auth/password-reset/request', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });

      const data = await response.json();

      if (!response.ok) {
        toast.error(data.error || 'Failed to send reset email');
        return;
      }

      setEmailSent(true);
      toast.success('If an account exists, a password reset link has been sent to your email.');
    } catch (error) {
      toast.error('An error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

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

        <AuthCard>
          <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
            <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#f2f2ff' }}>
              Forgot Password?
            </h2>
            <p style={{ fontSize: '0.875rem', color: '#9a9ab5', marginTop: '0.5rem' }}>
              {emailSent
                ? "Check your email for a password reset link. If you don't see it, check your spam folder."
                : 'Enter your email address and we\'ll send you a link to reset your password.'}
            </p>
          </div>

          {!emailSent ? (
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
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="you@example.com"
                  style={{
                    width: '100%',
                    background: '#1f2937',
                    border: '1px solid rgba(255, 255, 255, 0.2)',
                    borderRadius: '8px',
                    padding: '0.75rem 1rem',
                    color: '#f2f2ff',
                    fontSize: '0.875rem',
                  }}
                />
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
                {isLoading ? 'Sending...' : 'Send Reset Link'}
              </button>
            </form>
          ) : (
            <div style={{ textAlign: 'center' }}>
              <button
                onClick={() => {
                  setEmailSent(false);
                  setEmail('');
                }}
                style={{
                  width: '100%',
                  background: '#00ff41',
                  color: '#ffffff',
                  fontWeight: 700,
                  fontSize: '0.9375rem',
                  padding: '0.75rem 1rem',
                  borderRadius: '8px',
                  border: 'none',
                  cursor: 'pointer',
                  marginTop: '1rem',
                }}
              >
                Send Another Email
              </button>
            </div>
          )}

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
      </div>
    </div>
  );
}

