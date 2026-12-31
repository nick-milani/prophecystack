'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import Link from 'next/link';

interface AdminLink {
  href: string;
  icon: string;
  title: string;
  description: string;
}

const adminLinks: AdminLink[] = [
  {
    href: '/admin/jobs',
    icon: '🚀',
    title: 'Run Jobs',
    description: 'Trigger system jobs on demand (template rotation, reports)',
  },
  {
    href: '/admin/templates',
    icon: '🧪',
    title: 'Template Evaluations',
    description: 'View, evaluate, and generate AI templates',
  },
  {
    href: '/admin/bugs',
    icon: '🐛',
    title: 'Bug Tracker',
    description: 'Manage bugs and feature requests',
  },
  {
    href: '/admin/users',
    icon: '👥',
    title: 'User Management',
    description: 'Manage users and permissions',
  },
  {
    href: '/admin/waitlist',
    icon: '📋',
    title: 'Waitlist',
    description: 'Manage waitlist signups',
  },
  {
    href: '/admin/triggers',
    icon: '⚡',
    title: 'Global Triggers',
    description: 'View and manage all triggers',
  },
];

export default function AdminPage() {
  const router = useRouter();
  const { data: session, status } = useSession();
  const [isAdmin, setIsAdmin] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (status === 'loading') return;

    if (!session?.user?.id) {
      router.push('/login?callbackUrl=/admin');
      return;
    }

    // Check if user is admin
    const checkAdmin = async () => {
      try {
        // Try to fetch any admin endpoint to verify access
        const res = await fetch('/api/admin/bugs');
        if (res.status === 403) {
          router.push('/');
          return;
        }
        setIsAdmin(true);
      } catch (error) {
        console.error('Error checking admin:', error);
        router.push('/');
      } finally {
        setIsLoading(false);
      }
    };

    checkAdmin();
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
    return null;
  }

  return (
    <div
      style={{
        padding: '2rem 2.5rem',
        minHeight: '100%',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ maxWidth: '900px', margin: '0 auto' }}>
        {/* Header */}
        <div style={{ marginBottom: '2.5rem' }}>
          <p
            style={{
              fontSize: '0.8rem',
              textTransform: 'uppercase',
              letterSpacing: '0.12em',
              color: '#9a9ab5',
              marginBottom: '0.5rem',
            }}
          >
            System Administration
          </p>
          <h1
            style={{
              fontSize: '1.8rem',
              fontWeight: 600,
              color: '#f2f2ff',
              marginTop: '0.5rem',
            }}
          >
            ⚙️ Admin Dashboard
          </h1>
        </div>

        {/* Admin Links Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
            gap: '1.25rem',
          }}
        >
          {adminLinks.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              style={{
                textDecoration: 'none',
                display: 'block',
              }}
            >
              <div
                style={{
                  background: 'rgba(31, 41, 55, 0.95)',
                  border: '1px solid rgba(0, 255, 65, 0.3)',
                  borderRadius: '16px',
                  padding: '1.5rem',
                  boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
                  transition: 'all 0.2s ease',
                  cursor: 'pointer',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.6)';
                  e.currentTarget.style.boxShadow = '0 0 30px rgba(0, 255, 65, 0.2)';
                  e.currentTarget.style.transform = 'translateY(-2px)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.3)';
                  e.currentTarget.style.boxShadow = '0 0 20px rgba(0, 255, 65, 0.12)';
                  e.currentTarget.style.transform = 'translateY(0)';
                }}
              >
                <div style={{ fontSize: '2rem', marginBottom: '0.75rem' }}>{link.icon}</div>
                <h2
                  style={{
                    fontSize: '1.1rem',
                    fontWeight: 600,
                    color: '#00ff41',
                    marginBottom: '0.5rem',
                  }}
                >
                  {link.title}
                </h2>
                <p
                  style={{
                    fontSize: '0.875rem',
                    color: '#9a9ab5',
                    lineHeight: 1.5,
                  }}
                >
                  {link.description}
                </p>
              </div>
            </Link>
          ))}
        </div>

        {/* Back to Settings Link */}
        <div style={{ marginTop: '2.5rem', textAlign: 'center' }}>
          <Link
            href="/settings"
            style={{
              fontSize: '0.875rem',
              color: '#9a9ab5',
              textDecoration: 'none',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = '#00ff41';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = '#9a9ab5';
            }}
          >
            ← Back to Settings
          </Link>
        </div>
      </div>
    </div>
  );
}

