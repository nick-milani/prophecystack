'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';

interface MinScreenWarningProps {
  minWidth?: number; // minimum width in pixels, default 768 (tablet)
}

export const MinScreenWarning = ({ minWidth = 768 }: MinScreenWarningProps) => {
  const [isTooSmall, setIsTooSmall] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const checkSize = () => {
      setIsTooSmall(window.innerWidth < minWidth);
    };

    checkSize();
    window.addEventListener('resize', checkSize);
    return () => window.removeEventListener('resize', checkSize);
  }, [minWidth]);

  if (!isTooSmall || dismissed) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'linear-gradient(135deg, #0a0a10 0%, #12121a 100%)',
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem',
        textAlign: 'center',
      }}
    >
      <div
        style={{
          fontSize: '4rem',
          marginBottom: '1.5rem',
        }}
      >
        📱➡️💻
      </div>

      <h1
        style={{
          color: '#00ff41',
          fontSize: '1.5rem',
          fontWeight: 700,
          marginBottom: '1rem',
        }}
      >
        Screen Too Small
      </h1>

      <p
        style={{
          color: '#9a9ab5',
          fontSize: '1rem',
          maxWidth: '400px',
          lineHeight: 1.6,
          marginBottom: '1.5rem',
        }}
      >
        The Prophecy Builder requires a larger screen for the best experience. 
        Please use a tablet (iPad) or desktop computer.
      </p>

      <p
        style={{
          color: '#666',
          fontSize: '0.85rem',
          marginBottom: '2rem',
        }}
      >
        Minimum recommended: {minWidth}px width
      </p>

      <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', justifyContent: 'center' }}>
        <Link
          href="/prophecies"
          style={{
            padding: '12px 24px',
            background: '#00ff41',
            color: '#000',
            borderRadius: '8px',
            textDecoration: 'none',
            fontWeight: 600,
            fontSize: '0.95rem',
          }}
        >
          ← Back to Prophecies
        </Link>

        <button
          onClick={() => setDismissed(true)}
          style={{
            padding: '12px 24px',
            background: 'transparent',
            color: '#9a9ab5',
            border: '1px solid rgba(255,255,255,0.2)',
            borderRadius: '8px',
            cursor: 'pointer',
            fontSize: '0.95rem',
          }}
        >
          Continue Anyway
        </button>
      </div>
    </div>
  );
};

