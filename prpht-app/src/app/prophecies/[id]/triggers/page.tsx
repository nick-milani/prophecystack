'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { TriggersPanel } from '@/components/organisms/TriggersPanel';

interface Prophecy {
  id: string;
  name: string;
  workspaceId: string;
}

export default function TriggersPage() {
  const params = useParams();
  const router = useRouter();
  const prophecyId = params.id as string;
  
  const [prophecy, setProphecy] = useState<Prophecy | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function fetchProphecy() {
      try {
        const response = await fetch(`/api/prophecies/${prophecyId}`);
        if (response.ok) {
          const data = await response.json();
          setProphecy(data);
        }
      } catch (error) {
        console.error('Failed to fetch prophecy:', error);
      } finally {
        setLoading(false);
      }
    }
    fetchProphecy();
  }, [prophecyId]);

  if (loading) {
    return (
      <div
        style={{
          height: 'calc(100vh - 64px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div style={{ color: '#9a9ab5' }}>Loading...</div>
      </div>
    );
  }

  return (
    <div
      style={{
        padding: '2rem',
        minHeight: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* Breadcrumbs */}
      <nav
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          fontSize: '0.85rem',
          color: '#9a9ab5',
          marginBottom: '1.5rem',
        }}
      >
        <Link
          href="/prophecies"
          style={{
            color: '#9a9ab5',
            textDecoration: 'none',
            cursor: 'pointer',
            transition: 'color 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = '#f2f2ff';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = '#9a9ab5';
          }}
        >
          Prophecies
        </Link>
        <span style={{ color: '#6b6b80' }}>/</span>
        <Link
          href={`/prophecies/${prophecyId}`}
          style={{
            color: '#9a9ab5',
            textDecoration: 'none',
            cursor: 'pointer',
            transition: 'color 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = '#f2f2ff';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = '#9a9ab5';
          }}
        >
          {prophecy?.name || 'Loading...'}
        </Link>
        <span style={{ color: '#6b6b80' }}>/</span>
        <span style={{ color: '#f2f2ff', fontWeight: 500 }}>Triggers</span>
      </nav>

      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <p
            style={{
              fontSize: '0.8rem',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: '#9a9ab5',
              marginBottom: '0.5rem',
            }}
          >
            Triggers
          </p>
          <h1
            style={{
              fontSize: '1.8rem',
              fontWeight: 600,
              color: '#f2f2ff',
              marginTop: '0.25rem',
            }}
          >
            Prophecy Triggers
          </h1>
        </div>
        <button
          onClick={() => router.push(`/prophecies/${prophecyId}`)}
          style={{
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.1)',
            color: '#f2f2ff',
            padding: '0.65rem 1.25rem',
            borderRadius: '10px',
            fontSize: '0.9rem',
            fontWeight: 500,
            cursor: 'pointer',
            transition: 'all 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
            e.currentTarget.style.borderColor = '#00ff41';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
            e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
          }}
        >
          ← Back to Builder
        </button>
      </div>

      {/* Content */}
      <div
        style={{
          background: 'rgba(10,10,16,0.95)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: '14px',
          overflow: 'hidden',
        }}
      >
        <TriggersPanel />
      </div>
    </div>
  );
}
