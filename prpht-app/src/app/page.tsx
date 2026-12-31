'use client';

import { useState, useEffect, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { LandingHero, LoginCard, WaitlistCard } from '@/components/molecules';

type SlideType = 'hero' | 'login' | 'waitlist';

const slides: { type: SlideType; nextLabel: string }[] = [
  { type: 'hero', nextLabel: 'Login' },
  { type: 'login', nextLabel: 'Join Waitlist' },
  { type: 'waitlist', nextLabel: 'ps' },
];

// Error messages for auth failures
const errorMessages: Record<string, { title: string; message: string; showWaitlist?: boolean }> = {
  NotOnWaitlist: {
    title: 'Access Restricted',
    message: 'Your email is not on our waitlist yet. Join below to request access.',
    showWaitlist: true,
  },
  WaitlistPending: {
    title: 'Access Pending',
    message: 'Your access request is pending approval. We\'ll notify you by email once you\'re approved.',
  },
  AccountDeleted: {
    title: 'Account Unavailable',
    message: 'This account has been deleted. Please contact support if you believe this is an error.',
  },
  OAuthAccountNotLinked: {
    title: 'Account Already Exists',
    message: 'An account with this email already exists. Please sign in with your original method.',
  },
  AccessDenied: {
    title: 'Access Denied',
    message: 'You do not have permission to access this application.',
  },
  Default: {
    title: 'Sign In Error',
    message: 'An error occurred during sign in. Please try again.',
  },
};

// Wrapper component to handle Suspense for useSearchParams
export default function Home() {
  return (
    <Suspense fallback={
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#000000' }}>
        <div style={{ color: '#9a9ab5' }}>Loading...</div>
      </div>
    }>
      <HomeContent />
    </Suspense>
  );
}

function HomeContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { data: session, status } = useSession();
  const [currentSlide, setCurrentSlide] = useState(0);
  const [sessionTimeout, setSessionTimeout] = useState(false);
  const [authError, setAuthError] = useState<{ title: string; message: string; showWaitlist?: boolean } | null>(null);

  // Check for auth error in URL
  useEffect(() => {
    const error = searchParams.get('error');
    if (error) {
      const errorInfo = errorMessages[error] || errorMessages.Default;
      setAuthError(errorInfo);
      
      // If the error suggests joining waitlist, switch to waitlist slide
      if (errorInfo.showWaitlist) {
        setCurrentSlide(2); // Waitlist slide
      }
      
      // Clear the error from URL without refreshing
      const url = new URL(window.location.href);
      url.searchParams.delete('error');
      window.history.replaceState({}, '', url.toString());
    }
  }, [searchParams]);

  // Timeout for session check - if it takes more than 5 seconds, assume unauthenticated
  useEffect(() => {
    if (status === 'loading') {
      const timeout = setTimeout(() => {
        setSessionTimeout(true);
      }, 5000);
      return () => clearTimeout(timeout);
    } else {
      setSessionTimeout(false);
    }
  }, [status]);

  // Redirect authenticated users to dashboard
  useEffect(() => {
    if (status === 'authenticated' && session) {
      router.push('/dashboard');
    }
  }, [status, session, router]);

  const handleNext = () => {
    setCurrentSlide((prev) => (prev + 1) % slides.length);
    // Clear error when navigating
    setAuthError(null);
  };
  
  const dismissError = () => {
    setAuthError(null);
  };

  // Show loading while checking auth, but timeout after 5 seconds
  if (status === 'loading' && !sessionTimeout) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ color: '#9a9ab5' }}>Loading...</div>
      </div>
    );
  }

  // If session check timed out, treat as unauthenticated
  if (sessionTimeout && status === 'loading') {
    // Continue to render the landing page
  }

  // Don't render if authenticated (will redirect)
  if (status === 'authenticated') {
    return null;
  }

  const currentSlideData = slides[currentSlide];

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#000000',
        color: '#ffffff',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '4rem 1rem',
      }}
    >
      {/* Auth Error Banner */}
      {authError && (
        <div
          style={{
            position: 'fixed',
            top: '1.5rem',
            left: '50%',
            transform: 'translateX(-50%)',
            background: 'linear-gradient(135deg, rgba(30, 30, 35, 0.98) 0%, rgba(20, 20, 25, 0.98) 100%)',
            border: '1px solid rgba(239, 68, 68, 0.4)',
            borderRadius: '12px',
            padding: '1rem 1.5rem',
            maxWidth: '90%',
            width: '420px',
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5), 0 0 0 1px rgba(239, 68, 68, 0.1)',
            zIndex: 1000,
            animation: 'slideDown 0.3s ease-out',
          }}
        >
          <style>{`
            @keyframes slideDown {
              from { opacity: 0; transform: translateX(-50%) translateY(-20px); }
              to { opacity: 1; transform: translateX(-50%) translateY(0); }
            }
          `}</style>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
            <div
              style={{
                width: '24px',
                height: '24px',
                borderRadius: '50%',
                background: 'rgba(239, 68, 68, 0.15)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600, color: '#ffffff', marginBottom: '0.25rem', fontSize: '0.95rem' }}>
                {authError.title}
              </div>
              <div style={{ color: '#9a9ab5', fontSize: '0.85rem', lineHeight: 1.5 }}>
                {authError.message}
              </div>
            </div>
            <button
              onClick={dismissError}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#6b7280',
                cursor: 'pointer',
                padding: '4px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '4px',
                transition: 'color 0.2s',
              }}
              onMouseEnter={(e) => e.currentTarget.style.color = '#ffffff'}
              onMouseLeave={(e) => e.currentTarget.style.color = '#6b7280'}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>
      )}

      {/* Carousel Content */}
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '2.5rem' }}>
        {currentSlideData.type === 'hero' && <LandingHero />}
        {currentSlideData.type === 'login' && <LoginCard />}
        {currentSlideData.type === 'waitlist' && <WaitlistCard />}
      </div>

      {/* Next Button */}
      <button
        onClick={handleNext}
        style={{
          marginTop: '2.5rem',
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.5rem',
          color: '#00ff41',
          cursor: 'pointer',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas',
          textTransform: 'uppercase',
          letterSpacing: '0.3em',
          fontSize: '0.75rem',
          padding: '0.75rem 1.25rem',
          border: '1px solid rgba(0, 255, 65, 0.3)',
          borderRadius: '999px',
          background: 'transparent',
          transition: 'background 0.2s ease, color 0.2s ease',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = 'rgba(0, 255, 65, 0.15)';
          e.currentTarget.style.color = '#00ff41';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = 'transparent';
          e.currentTarget.style.color = '#00ff41';
        }}
      >
        <span>{currentSlideData.nextLabel}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M12 5v14" />
          <path d="M19 12l-7 7-7-7" />
        </svg>
      </button>
    </div>
  );
}
