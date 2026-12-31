'use client';

import Link from 'next/link';
import { useNavigationStore } from '@/lib/store';

export const Breadcrumbs = () => {
  const { breadcrumbs } = useNavigationStore();

  if (breadcrumbs.length === 0) return null;

  return (
    <nav
      style={{
        padding: '0.5rem 2rem',
        background: 'rgba(10,10,16,0.95)',
        display: 'flex',
        gap: '0.4rem',
        alignItems: 'center',
        fontSize: '0.9rem',
      }}
    >
      {breadcrumbs.map((crumb, index) => {
        const isLast = index === breadcrumbs.length - 1;
        const hasValidHref = crumb.href && crumb.href.trim() !== '';
        
        return (
          <span key={index} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            {hasValidHref ? (
              <Link
                href={crumb.href!}
                prefetch={false}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#00ff41',
                  cursor: 'pointer',
                  textDecoration: 'none',
                  fontSize: 'inherit',
                  fontFamily: 'inherit',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.textDecoration = 'underline';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.textDecoration = 'none';
                }}
              >
                {crumb.label}
              </Link>
            ) : (
              <span
                style={{
                  color: isLast ? '#f2f2ff' : '#9a9ab5',
                }}
              >
                {crumb.label}
              </span>
            )}
            {!isLast && (
              <span style={{ color: '#9a9ab5' }}>/</span>
            )}
          </span>
        );
      })}
    </nav>
  );
};

