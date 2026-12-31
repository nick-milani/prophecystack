'use client';

import Link from 'next/link';
import Image from 'next/image';

export default function NotFound() {
  return (
    <div
      data-page-type="not-found"
      style={{
        minHeight: '100vh',
        background: '#0a0a0f',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '2rem',
      }}
    >
      {/* 3D Head */}
      <div
        style={{
          width: '100%',
          maxWidth: '420px',
          height: '420px',
          position: 'relative',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '3rem',
        }}
      >
        <Image
          src="/head-wireframe.png"
          alt="The Prophet"
          width={380}
          height={380}
          style={{
            objectFit: 'contain',
            filter: 'brightness(1.1) drop-shadow(0 0 30px rgba(0,255,65,0.5))',
            animation: 'float 6s ease-in-out infinite',
          }}
          priority
        />
      </div>

      {/* 404 Message */}
      <div style={{ textAlign: 'center', marginBottom: '3rem' }}>
        <h1
          style={{
            fontSize: '4rem',
            fontWeight: 'bold',
            color: '#00ff41',
            fontFamily: '"Courier New", "Monaco", "Menlo", monospace',
            marginBottom: '1rem',
            letterSpacing: '0.1em',
          }}
        >
          404
        </h1>
        <p
          style={{
            fontSize: '1.25rem',
            color: '#9a9ab5',
            marginBottom: '2rem',
            fontFamily: '"Courier New", "Monaco", "Menlo", monospace',
          }}
        >
          Page not found
        </p>
      </div>

      {/* Link Back to Landing */}
      <Link
        href="/"
        style={{
          color: '#00ff41',
          textDecoration: 'none',
          fontSize: '1rem',
          border: '1px solid #00ff41',
          padding: '0.75rem 2rem',
          display: 'inline-block',
          transition: 'background 0.2s',
          cursor: 'pointer',
          fontFamily: '"Courier New", "Monaco", "Menlo", monospace',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = 'rgba(0, 255, 65, 0.1)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = 'transparent';
        }}
      >
        Back to Home →
      </Link>
    </div>
  );
}

