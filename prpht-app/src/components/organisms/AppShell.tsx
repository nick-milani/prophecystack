'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { useAgentStore } from '@/lib/store';
import { GlobalNav } from './GlobalNav';
import { AgentView } from '../views/AgentView';
import { MascotWidget } from '../molecules/MascotWidget';

interface AppShellProps {
  children: React.ReactNode;
}

const publicPaths = ['/signup', '/', '/about', '/forgot-password', '/reset-password'];

export const AppShell = ({ children }: AppShellProps) => {
  const { currentMode } = useAgentStore();
  const pathname = usePathname();
  const isPublicPath = publicPaths.includes(pathname);
  const [is404, setIs404] = useState(false);
  
  // Check if this is a 404 page by looking for the data attribute
  useEffect(() => {
    const check404 = () => {
      const notFoundElement = document.querySelector('[data-page-type="not-found"]');
      setIs404(!!notFoundElement);
    };
    
    // Check immediately and after a short delay to catch async renders
    check404();
    const timer = setTimeout(check404, 100);
    return () => clearTimeout(timer);
  }, [pathname, children]);

  // Prevent body/html scroll when in agent mode
  useEffect(() => {
    if (currentMode === 'agent') {
      document.documentElement.style.overflow = 'hidden';
      document.body.style.overflow = 'hidden';
    } else {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    }
    return () => {
      document.documentElement.style.overflow = '';
      document.body.style.overflow = '';
    };
  }, [currentMode]);

  // Don't render shell for public pages (login/signup/about) or 404 page
  if (isPublicPath || is404) {
    return <>{children}</>;
  }

  return (
    <>
      <GlobalNav />
      
      {/* Main content - body padding-top handled by layout */}
      <main style={{ paddingTop: '64px', minHeight: '100vh', overflow: currentMode === 'agent' ? 'hidden' : 'auto' }}>
        {/* App Mode Content */}
        <div
          className={`
            transition-opacity duration-300
            ${currentMode === 'app' ? 'opacity-100' : 'opacity-0 pointer-events-none absolute inset-0'}
          `.replace(/\s+/g, ' ').trim()}
          style={{ minHeight: 'calc(100vh - 64px)' }}
        >
          {children}
        </div>

        {/* Agent Mode Content - only render when active */}
        {currentMode === 'agent' && (
          <div
            className="transition-opacity duration-300 opacity-100 h-full"
          >
            <AgentView />
          </div>
        )}
      </main>

      {/* Mascot Widget - only show in app mode, hidden on mobile */}
      {currentMode === 'app' && (
        <div className="desktop-only">
          <MascotWidget />
        </div>
      )}

    </>
  );
};

