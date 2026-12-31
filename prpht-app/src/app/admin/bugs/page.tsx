'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Link from 'next/link';
import { BugList } from '@/components/admin/BugList';
import { AddBugForm } from '@/components/admin/AddBugForm';

interface Bug {
  id: string;
  title: string;
  description: string;
  status: string;
  autoFix: boolean;
  priority: string;
  fixNotes: string | null;
  fixAttempts: number;
  lastFixAttempt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  fixedAt: Date | null;
  createdBy?: {
    id: string;
    email: string | null;
  } | null;
}

export default function AdminBugsPage() {
  const router = useRouter();
  const { data: session, status } = useSession();
  const [bugs, setBugs] = useState<Bug[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    if (status === 'loading') return;

    if (!session?.user?.id) {
      router.push('/login?callbackUrl=/admin/bugs');
      return;
    }

    // Check if user is admin and fetch bugs
    const fetchBugs = async () => {
      try {
        const res = await fetch('/api/admin/bugs');
        if (res.status === 403) {
          router.push('/');
          return;
        }
        if (!res.ok) {
          throw new Error('Failed to fetch bugs');
        }
        const data = await res.json();
        setBugs(data.bugs || []);
        setIsAdmin(true);
      } catch (error) {
        console.error('Error fetching bugs:', error);
      } finally {
        setIsLoading(false);
      }
    };

    fetchBugs();
  }, [session, status, router]);

  if (status === 'loading' || isLoading) {
    return (
      <div
        style={{
          padding: '2rem 2.5rem',
          minHeight: '100%',
          boxSizing: 'border-box',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div style={{ color: '#9a9ab5' }}>Loading...</div>
      </div>
    );
  }

  if (!isAdmin) {
    return null; // Will redirect
  }

  const stats = {
    total: bugs.length,
    open: bugs.filter((b) => b.status === 'open').length,
    fixed: bugs.filter((b) => b.status === 'fixed').length,
    reopened: bugs.filter((b) => b.status === 'reopened').length,
    wontfix: bugs.filter((b) => b.status === 'wontfix').length,
    autoFix: bugs.filter((b) => b.autoFix && b.status !== 'fixed' && b.status !== 'wontfix').length,
  };

  return (
    <div
      style={{
        padding: '2rem 2.5rem',
        minHeight: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* Header */}
      <div style={{ maxWidth: '1400px', margin: '0 auto 2.5rem auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
          <div>
            <p
              style={{
                fontSize: '0.8rem',
                textTransform: 'uppercase',
                letterSpacing: '0.12em',
                color: '#9a9ab5',
                marginBottom: '0.5rem',
              }}
            >
              Admin
            </p>
            <h1
              style={{
                fontSize: '1.8rem',
                fontWeight: 600,
                color: '#f2f2ff',
                marginTop: '0.5rem',
              }}
            >
              🐛 Bug Tracker
            </h1>
          </div>
          <Link
            href="/admin"
            style={{
              fontSize: '0.875rem',
              color: '#00ff41',
              textDecoration: 'none',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.textDecoration = 'underline';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.textDecoration = 'none';
            }}
          >
            ← Back to Admin
          </Link>
        </div>
      </div>

      <div style={{ maxWidth: '1400px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1.75rem' }}>
        {/* Stats */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(3, 1fr)',
          gap: '1rem',
        }}>
          <div style={{
            background: 'rgba(31, 41, 55, 0.95)',
            border: '1px solid rgba(0, 255, 65, 0.3)',
            borderRadius: '16px',
            padding: '1rem',
            textAlign: 'center',
            boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
          }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#f2f2ff' }}>{stats.total}</div>
            <div style={{ fontSize: '0.75rem', color: '#9a9ab5', marginTop: '0.25rem' }}>Total</div>
          </div>
          <div style={{
            background: 'rgba(31, 41, 55, 0.95)',
            border: '1px solid rgba(0, 255, 65, 0.3)',
            borderRadius: '16px',
            padding: '1rem',
            textAlign: 'center',
            boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
          }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#ff9800' }}>{stats.open}</div>
            <div style={{ fontSize: '0.75rem', color: '#9a9ab5', marginTop: '0.25rem' }}>Open</div>
          </div>
          <div style={{
            background: 'rgba(31, 41, 55, 0.95)',
            border: '1px solid rgba(0, 255, 65, 0.3)',
            borderRadius: '16px',
            padding: '1rem',
            textAlign: 'center',
            boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
          }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#00ff41' }}>{stats.fixed}</div>
            <div style={{ fontSize: '0.75rem', color: '#9a9ab5', marginTop: '0.25rem' }}>Fixed</div>
          </div>
          <div style={{
            background: 'rgba(31, 41, 55, 0.95)',
            border: '1px solid rgba(0, 255, 65, 0.3)',
            borderRadius: '16px',
            padding: '1rem',
            textAlign: 'center',
            boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
          }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#ef4444' }}>{stats.reopened}</div>
            <div style={{ fontSize: '0.75rem', color: '#9a9ab5', marginTop: '0.25rem' }}>Reopened</div>
          </div>
          <div style={{
            background: 'rgba(31, 41, 55, 0.95)',
            border: '1px solid rgba(0, 255, 65, 0.3)',
            borderRadius: '16px',
            padding: '1rem',
            textAlign: 'center',
            boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
          }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#9a9ab5' }}>{stats.wontfix}</div>
            <div style={{ fontSize: '0.75rem', color: '#9a9ab5', marginTop: '0.25rem' }}>Won't Fix</div>
          </div>
          <div style={{
            background: 'rgba(31, 41, 55, 0.95)',
            border: '1px solid rgba(0, 255, 65, 0.3)',
            borderRadius: '16px',
            padding: '1rem',
            textAlign: 'center',
            boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
          }}>
            <div style={{ fontSize: '1.5rem', fontWeight: 700, color: '#00bfff' }}>{stats.autoFix}</div>
            <div style={{ fontSize: '0.75rem', color: '#9a9ab5', marginTop: '0.25rem' }}>Auto-Fix Queue</div>
          </div>
        </div>

        {/* Add Bug Form */}
        <div style={{
          background: 'rgba(31, 41, 55, 0.95)',
          border: '1px solid rgba(0, 255, 65, 0.3)',
          borderRadius: '16px',
          padding: '1.75rem',
          boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
        }}>
          <h2 style={{
            fontSize: '1.25rem',
            fontWeight: 600,
            color: '#00ff41',
            marginBottom: '1rem',
          }}>
            Report New Bug
          </h2>
          <AddBugForm />
        </div>

        {/* Bug List */}
        <div style={{
          background: 'rgba(31, 41, 55, 0.95)',
          border: '1px solid rgba(0, 255, 65, 0.3)',
          borderRadius: '16px',
          boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
        }}>
          <div style={{
            padding: '1rem 1.5rem',
            borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
          }}>
            <h2 style={{
              fontSize: '1.25rem',
              fontWeight: 600,
              color: '#00ff41',
            }}>
              All Bugs
            </h2>
          </div>
          <BugList bugs={bugs} />
        </div>
      </div>
    </div>
  );
}
