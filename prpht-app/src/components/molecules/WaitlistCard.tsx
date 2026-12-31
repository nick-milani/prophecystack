'use client';

import React, { useState } from 'react';
import { toast } from 'react-hot-toast';
import { AuthCard } from './AuthCard';

export const WaitlistCard: React.FC = () => {
  const [email, setEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) {
      toast.error('Please enter your email');
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to join waitlist');
      }

      setShowSuccess(true);
      setEmail('');
      toast.success('You\'ve been added to the waitlist! We\'ll notify you when you\'re approved.');
      
      setTimeout(() => {
        setShowSuccess(false);
      }, 5000);
    } catch (error: any) {
      toast.error(error.message || 'Something went wrong. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <AuthCard>
      <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#f2f2ff', marginBottom: '0.5rem' }}>
          Join the Waitlist
        </h2>
        <p style={{ fontSize: '0.875rem', color: '#9a9ab5' }}>
          Be among the first to experience prophecystack
        </p>
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', textAlign: 'left' }}>
        <input
          type="email"
          id="waitlistEmail"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Enter your email"
          required
          disabled={isSubmitting}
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
        <button
          type="submit"
          disabled={isSubmitting}
          style={{
            width: '100%',
            background: '#00ff41',
            color: '#050505',
            fontWeight: 600,
            padding: '0.5rem 1rem',
            borderRadius: '8px',
            border: 'none',
            cursor: isSubmitting ? 'not-allowed' : 'pointer',
            opacity: isSubmitting ? 0.6 : 1,
            transition: 'opacity 0.2s',
          }}
        >
          {isSubmitting ? 'Joining...' : 'Join Waitlist'}
        </button>
      </form>

      {showSuccess && (
        <div
          style={{
            marginTop: '0.75rem',
            padding: '0.75rem',
            background: 'rgba(34, 197, 94, 0.1)',
            border: '1px solid rgba(34, 197, 94, 0.5)',
            borderRadius: '8px',
            fontSize: '0.875rem',
            textAlign: 'center',
            color: '#86efac',
          }}
        >
          ✓ You're on the waitlist! We'll notify you when you're approved.
        </div>
      )}
    </AuthCard>
  );
};

