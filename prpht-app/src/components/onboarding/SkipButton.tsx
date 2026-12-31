'use client';

import { useState } from 'react';
import { useOnboardingStore, useOnboardingProgress } from '@/lib/store';

/**
 * Skip button shown during onboarding.
 * Includes a confirmation modal before actually skipping.
 */
export function SkipButton() {
  const { skipOnboarding } = useOnboardingStore();
  const { progress, total, percentage } = useOnboardingProgress();
  const [showConfirm, setShowConfirm] = useState(false);

  return (
    <>
      {/* Skip button - top right corner */}
      <button
        onClick={() => setShowConfirm(true)}
        style={{
          position: 'fixed',
          top: '1rem',
          right: '1rem',
          zIndex: 9999,
          padding: '0.5rem 1rem',
          background: 'rgba(10,10,16,0.9)',
          border: '1px solid rgba(255,255,255,0.2)',
          borderRadius: '8px',
          color: '#9a9ab5',
          fontSize: '0.85rem',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          transition: 'all 0.15s ease',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = 'rgba(255,255,255,0.4)';
          e.currentTarget.style.color = '#f2f2ff';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)';
          e.currentTarget.style.color = '#9a9ab5';
        }}
      >
        <span>Skip Tutorial</span>
        <span style={{ fontSize: '0.75rem', color: '#666' }}>
          ({progress + 1}/{total})
        </span>
      </button>

      {/* Progress bar */}
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          height: '3px',
          background: 'rgba(0,255,65,0.1)',
          zIndex: 9999,
        }}
      >
        <div
          style={{
            width: `${percentage}%`,
            height: '100%',
            background: 'linear-gradient(90deg, #00ff41, #39ff14)',
            transition: 'width 0.3s ease',
          }}
        />
      </div>

      {/* Confirmation Modal */}
      {showConfirm && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.8)',
            animation: 'fadeIn 0.15s ease',
          }}
          onClick={() => setShowConfirm(false)}
        >
          <div
            style={{
              background: '#0a0a0f',
              border: '1px solid rgba(0,255,65,0.3)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '400px',
              textAlign: 'center',
              animation: 'scaleIn 0.2s ease',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: '2.5rem', marginBottom: '1rem' }}>🤔</div>
            <h3 style={{ 
              color: '#f2f2ff', 
              fontSize: '1.25rem', 
              marginBottom: '0.75rem' 
            }}>
              Skip the tutorial?
            </h3>
            <p style={{ 
              color: '#9a9ab5', 
              fontSize: '0.9rem', 
              marginBottom: '1.5rem',
              lineHeight: 1.5,
            }}>
              You can always replay it from the Settings page. But hey, you're {percentage}% through—might as well finish!
            </p>
            
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
              <button
                onClick={() => setShowConfirm(false)}
                style={{
                  padding: '0.75rem 1.5rem',
                  background: 'transparent',
                  border: '1px solid rgba(255,255,255,0.2)',
                  color: '#f2f2ff',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontSize: '0.9rem',
                  fontWeight: 500,
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = '#00ff41';
                  e.currentTarget.style.color = '#00ff41';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)';
                  e.currentTarget.style.color = '#f2f2ff';
                }}
              >
                Keep Going
              </button>
              <button
                onClick={() => {
                  setShowConfirm(false);
                  skipOnboarding();
                }}
                style={{
                  padding: '0.75rem 1.5rem',
                  background: 'rgba(255,255,255,0.1)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  color: '#9a9ab5',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontSize: '0.9rem',
                  fontWeight: 500,
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'rgba(255,255,255,0.15)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'rgba(255,255,255,0.1)';
                }}
              >
                Skip for Now
              </button>
            </div>
          </div>
        </div>
      )}

      <style>{`
        @keyframes fadeIn {
          from { opacity: 0; }
          to { opacity: 1; }
        }
        @keyframes scaleIn {
          from { 
            opacity: 0;
            transform: scale(0.95);
          }
          to { 
            opacity: 1;
            transform: scale(1);
          }
        }
      `}</style>
    </>
  );
}
