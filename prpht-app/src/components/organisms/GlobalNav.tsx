'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { signOut, useSession } from 'next-auth/react';
import { useAgentStore, useNavigationStore, useAlertStore, useWorkspaceStore } from '@/lib/store';
import { getProphecyRuns } from '@/lib/api';
import { apiRequest } from '@/lib/api/client';
import { MobileNav } from '../molecules/MobileNav';
import { UserAvatar } from '../molecules/UserAvatar';
import { NotificationsPanel } from './NotificationsPanel';
import { clearUserSpecificData } from '@/lib/store/clearUserData';

export const GlobalNav = () => {
  const pathname = usePathname();
  const router = useRouter();
  const { data: session, status: sessionStatus } = useSession();
  const { currentMode, setMode, setLastAppView } = useAgentStore();
  const { currentView } = useNavigationStore();
  const { unacknowledgedCount, mergeAlerts, acknowledgeAll } = useAlertStore();
  const { workspaces, currentWorkspace, setWorkspaces, switchWorkspace, setLoading } = useWorkspaceStore();
  const [isUserMenuOpen, setIsUserMenuOpen] = useState(false);
  const [isWorkspaceMenuOpen, setIsWorkspaceMenuOpen] = useState(false);
  const [workspaceSwitchConfirm, setWorkspaceSwitchConfirm] = useState<{ slug: string; name: string } | null>(null);
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);

  // Check if user is in the Prophecy Builder (editing a specific prophecy)
  const isInProphecyBuilder = pathname?.match(/^\/prophecies\/[^/]+/) && !pathname?.endsWith('/prophecies');

  // Load workspaces on mount
  useEffect(() => {
    const loadWorkspaces = async () => {
      try {
        const ws = await apiRequest<{ id: string; name: string; slug: string; role: string; orgName?: string; orgSlug?: string }[]>('/api/workspaces');
        setWorkspaces(ws);
      } catch (error) {
        console.error('Failed to load workspaces:', error);
      } finally {
        setLoading(false);
      }
    };

    if (session?.user) {
      loadWorkspaces();
    }
  }, [session, setWorkspaces, setLoading]);

  // Fetch unacknowledged count from server (persisted across logins)
  const isAuthenticated = sessionStatus === 'authenticated' && !!session?.user;
  const [serverUnacknowledgedCount, setServerUnacknowledgedCount] = useState(0);
  
  useEffect(() => {
    // Don't check for failures if not authenticated or session is still loading
    if (!isAuthenticated) {
      return;
    }

    const checkForFailures = async () => {
      try {
        // Fetch unacknowledged count from server (this persists across logins)
        const response = await fetch('/api/runs/acknowledge');
        if (response.ok) {
          const data = await response.json();
          setServerUnacknowledgedCount(data.unacknowledgedCount || 0);
        }
      } catch (error) {
        // Silently fail - don't spam console
      }
    };

    // Check immediately and then every 30 seconds
    checkForFailures();
    const interval = setInterval(checkForFailures, 30000);
    return () => clearInterval(interval);
  }, [isAuthenticated]);

  // Fetch notifications
  useEffect(() => {
    if (!isAuthenticated) return;
    
    const checkNotifications = async () => {
      try {
        const data = await apiRequest<{ notifications: any[] }>('/api/notifications');
        const unread = data.notifications.filter(n => !n.isRead).length;
        setUnreadNotificationCount(unread);
      } catch (e) {
        // ignore
      }
    };
    
    checkNotifications();
    const interval = setInterval(checkNotifications, 60000);
    return () => clearInterval(interval);
  }, [isAuthenticated]);
  
  // Use server count as the source of truth
  const alertCount = serverUnacknowledgedCount;

  const navLinks = [
    { href: '/dashboard', label: 'Dashboard' },
    { href: '/prophecies', label: 'Prophecies' },
    { href: '/integrations', label: 'Integrations' },
    { href: '/environments', label: 'Environments' },
    { href: '/monitoring', label: 'Monitoring', alertCount: alertCount },
  ];

  const handleModeSwitch = (mode: 'app' | 'agent') => {
    if (mode === 'agent' && currentMode === 'app') {
      setLastAppView(currentView);
    }
    setMode(mode);
  };

  const handleLogout = () => {
    setIsUserMenuOpen(false);
    setMode('app'); // Switch to app mode before logout
    
    // Clear all user-specific data from localStorage (chat history, alerts, etc.)
    clearUserSpecificData();
    
    // Use redirect: false for faster logout, then redirect immediately
    // Don't await - let signOut happen in background while we redirect
    signOut({ redirect: false }).then(() => {
      // Session cleared
    }).catch((error) => {
      console.error('Logout error:', error);
    });
    
    // Redirect immediately without waiting for signOut to complete
    router.push('/');
  };

  return (
    <div 
      className="nav-container fixed top-0 left-0 right-0 bg-[rgba(10,10,16,0.95)] border-b border-[rgba(0,255,65,0.25)] flex items-center justify-between z-[100] backdrop-blur-[16px]"
      style={{ height: '64px', padding: '0 1.75rem', overflow: 'visible' }}
    >
      {/* Left: Logo + Mode Toggle */}
      <div className="flex items-center">
        <button 
          onClick={() => {
            setMode('app');
            router.push('/dashboard');
          }}
          className="cursor-pointer" 
          style={{ 
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
            fontSize: '1.1rem',
            fontWeight: 700,
            color: '#00ff41',
            letterSpacing: '0.025em',
            background: 'none',
            border: 'none',
            padding: '8px 12px',
            margin: '-8px -12px',
            touchAction: 'manipulation',
            WebkitTapHighlightColor: 'transparent',
          }}
        >
          &gt; ps
        </button>
        
        {/* Desktop Mode Toggle */}
        <div className="desktop-only gap-[0.5rem]" style={{ marginLeft: '1.5rem' }}>
          <button
            onClick={() => handleModeSwitch('app')}
            className={`
              text-[0.85rem] rounded-lg cursor-pointer
              transition-all duration-200 font-semibold tracking-[0.02em] border
              ${
                currentMode === 'app'
                  ? 'bg-[rgba(0,255,65,0.2)] border-[#00ff41] text-[#00ff41] shadow-[0_0_12px_rgba(0,255,65,0.3)] hover:bg-[rgba(0,255,65,0.25)]'
                  : 'bg-[rgba(255,255,255,0.05)] border-[rgba(255,255,255,0.15)] text-[#9a9ab5] hover:bg-[rgba(255,255,255,0.08)] hover:border-[rgba(255,255,255,0.25)] hover:text-[#f2f2ff]'
              }
            `}
            style={{ padding: '0.4rem 1rem' }}
          >
            App
          </button>
          <button
            onClick={() => handleModeSwitch('agent')}
            className={`
              text-[0.85rem] rounded-lg cursor-pointer
              transition-all duration-200 font-semibold tracking-[0.02em] border
              ${
                currentMode === 'agent'
                  ? 'bg-[rgba(0,255,65,0.2)] border-[#00ff41] text-[#00ff41] shadow-[0_0_12px_rgba(0,255,65,0.3)] hover:bg-[rgba(0,255,65,0.25)]'
                  : 'bg-[rgba(255,255,255,0.05)] border-[rgba(255,255,255,0.15)] text-[#9a9ab5] hover:bg-[rgba(255,255,255,0.08)] hover:border-[rgba(255,255,255,0.25)] hover:text-[#f2f2ff]'
              }
            `}
            style={{ padding: '0.4rem 1rem' }}
          >
            Agent
          </button>
        </div>
      </div>

      {/* Center: Nav Links (Desktop Only) */}
      <nav 
        className="desktop-only items-center" 
        style={{ 
          display: currentMode === 'app' ? undefined : 'none',
          gap: '0.75rem'
        }}
      >
        {navLinks.map((link) => {
          const isActive = pathname === link.href || pathname.startsWith(link.href + '/');
          const hasAlert = 'alertCount' in link && (link as any).alertCount > 0;
          return (
            <Link
              key={link.href}
              href={link.href}
              className={`
                border rounded-full cursor-pointer
                !hover:border-[rgba(0,255,65,0.4)] !hover:text-[#00ff41] !hover:bg-[rgba(0,255,65,0.08)]
                ${
                  isActive
                    ? 'border-[rgba(0,255,65,0.4)] bg-[rgba(0,255,65,0.08)]'
                    : 'border-transparent'
                }
              `}
              style={{ 
                textDecoration: 'none',
                background: hasAlert && !isActive 
                  ? 'rgba(255,68,68,0.1)' 
                  : isActive ? 'rgba(0,255,65,0.08)' : 'none',
                padding: '0.35rem 0.85rem',
                borderRadius: '999px',
                fontSize: '0.85rem',
                color: hasAlert && !isActive ? '#ff4444' : isActive ? '#00ff41' : '#9a9ab5',
                border: hasAlert && !isActive 
                  ? '1px solid rgba(255,68,68,0.4)' 
                  : isActive ? '1px solid rgba(0,255,65,0.4)' : '1px solid transparent',
                transition: 'border-color 0.2s ease, color 0.2s ease, background 0.2s ease',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
              }}
              onMouseEnter={(e) => {
                if (!isActive) {
                  e.currentTarget.style.borderColor = hasAlert ? 'rgba(255,68,68,0.6)' : 'rgba(0,255,65,0.4)';
                  e.currentTarget.style.color = hasAlert ? '#ff4444' : '#00ff41';
                  e.currentTarget.style.background = hasAlert ? 'rgba(255,68,68,0.15)' : 'rgba(0,255,65,0.08)';
                }
              }}
              onMouseLeave={(e) => {
                if (!isActive) {
                  e.currentTarget.style.borderColor = hasAlert ? 'rgba(255,68,68,0.4)' : 'transparent';
                  e.currentTarget.style.color = hasAlert ? '#ff4444' : '#9a9ab5';
                  e.currentTarget.style.background = hasAlert ? 'rgba(255,68,68,0.1)' : 'none';
                }
              }}
            >
              {link.label}
              {hasAlert && (
                <span
                  style={{
                    background: '#ff4444',
                    color: '#fff',
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    padding: '0.1rem 0.4rem',
                    borderRadius: '999px',
                    minWidth: '18px',
                    textAlign: 'center',
                  }}
                >
                  {(link as any).alertCount}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Right: Workspace + User (Desktop) and Mobile Nav */}
      <div className="flex items-center gap-4">
        {/* Mobile: Notification Bell + Hamburger */}
        <div className="mobile-only flex items-center gap-2">
          {/* Mobile Notification Bell */}
          <div className="relative">
            <button
              onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
              style={{
                background: 'transparent',
                border: 'none',
                cursor: 'pointer',
                padding: '10px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              aria-label="Notifications"
            >
              <span style={{ fontSize: '1.3rem' }}>🔔</span>
              {unreadNotificationCount > 0 && (
                <span 
                  style={{
                    position: 'absolute',
                    top: '4px',
                    right: '4px',
                    background: '#ff4444',
                    color: '#fff',
                    fontSize: '0.6rem',
                    fontWeight: 'bold',
                    minWidth: '14px',
                    height: '14px',
                    borderRadius: '7px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '0 3px',
                    border: '2px solid #0a0a0f'
                  }}
                >
                  {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                </span>
              )}
            </button>
            {isNotificationsOpen && (
              <NotificationsPanel onClose={() => {
                setIsNotificationsOpen(false);
                setUnreadNotificationCount(0);
              }} />
            )}
          </div>
          <MobileNav userEmail={session?.user?.email || undefined} />
        </div>

        {/* Desktop: Workspace Switcher */}
        {workspaces.length > 0 && (
          <div className="relative desktop-only">
            <button
              onClick={() => setIsWorkspaceMenuOpen(!isWorkspaceMenuOpen)}
              className="flex items-center gap-2 hover:bg-[rgba(0,255,65,0.1)]"
              style={{
                padding: '0.4rem 0.75rem',
                background: 'rgba(0,255,65,0.05)',
                border: '1px solid rgba(0,255,65,0.3)',
                borderRadius: '8px',
                color: '#00ff41',
                fontSize: '0.85rem',
                cursor: 'pointer',
                transition: 'all 0.2s ease',
              }}
            >
              <span style={{ maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {currentWorkspace?.name || 'Select Workspace'}
              </span>
              <span style={{ fontSize: '0.7rem', opacity: 0.7 }}>▾</span>
            </button>

            {isWorkspaceMenuOpen && (
              <>
                <div 
                  className="fixed inset-0 z-[9999]" 
                  onClick={() => setIsWorkspaceMenuOpen(false)}
                />
                <div
                  className="absolute right-0 z-[10000]"
                  style={{
                    top: 'calc(100% + 8px)',
                    minWidth: '200px',
                    background: '#0a0a0f',
                    border: '1px solid rgba(0,255,65,0.4)',
                    borderRadius: '8px',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.8)',
                    overflow: 'hidden',
                  }}
                >
                  <div style={{ padding: '0.5rem 0.75rem', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                    <span style={{ color: '#6b6b80', fontSize: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Workspaces
                    </span>
                  </div>
                  {workspaces.map((ws) => (
                    <button
                      key={ws.id}
                      onClick={() => {
                        // If in the Prophecy Builder and switching to a different workspace, show confirmation
                        if (isInProphecyBuilder && currentWorkspace?.id !== ws.id) {
                          setWorkspaceSwitchConfirm({ slug: ws.slug, name: ws.name });
                          setIsWorkspaceMenuOpen(false);
                          return;
                        }
                        switchWorkspace(ws.slug);
                        setIsWorkspaceMenuOpen(false);
                      }}
                      className="w-full text-left hover:bg-[rgba(0,255,65,0.1)]"
                      style={{
                        padding: '0.6rem 0.75rem',
                        background: currentWorkspace?.id === ws.id ? 'rgba(0,255,65,0.15)' : 'transparent',
                        border: 'none',
                        color: currentWorkspace?.id === ws.id ? '#00ff41' : '#f2f2ff',
                        fontSize: '0.85rem',
                        cursor: 'pointer',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'flex-start',
                        gap: '0.2rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', width: '100%' }}>
                        <span style={{ fontWeight: 500 }}>{ws.name}</span>
                      {currentWorkspace?.id === ws.id && (
                        <span style={{ color: '#00ff41', fontSize: '0.8rem' }}>✓</span>
                        )}
                      </div>
                      {ws.orgName && (
                        <span style={{ 
                          color: '#6b6b80', 
                          fontSize: '0.75rem',
                          fontWeight: 400,
                        }}>
                          {ws.orgName}
                        </span>
                      )}
                    </button>
                  ))}
                  <div style={{ borderTop: '1px solid rgba(255,255,255,0.1)', padding: '0.5rem 0.75rem' }}>
                    <Link
                      href="/settings"
                      onClick={() => {
                        setIsWorkspaceMenuOpen(false);
                        setMode('app'); // Switch to app mode when navigating to settings
                      }}
                      style={{
                        color: '#9a9ab5',
                        fontSize: '0.8rem',
                        textDecoration: 'none',
                      }}
                    >
                      + New Workspace
                    </Link>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        {/* User Profile (Desktop Only) */}
        <div className="flex items-center gap-3 desktop-only">
          {/* Notification Bell */}
          <div className="relative text-[0.85rem] cursor-pointer select-none">
            <div
              onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
              className="hover:opacity-80"
              style={{
                transition: 'opacity 0.2s ease',
                display: 'flex',
                alignItems: 'center',
                padding: '0.5rem',
              }}
            >
              <svg 
                width="20" 
                height="20" 
                viewBox="0 0 24 24" 
                fill="none" 
                stroke="#00ff41" 
                strokeWidth="2" 
                strokeLinecap="round" 
                strokeLinejoin="round"
              >
                <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                <path d="M13.73 21a2 2 0 0 1-3.46 0" />
              </svg>
              {unreadNotificationCount > 0 && (
                <span 
                  style={{
                    position: 'absolute',
                    top: '-2px',
                    right: '-2px',
                    background: '#ff4444',
                    color: '#fff',
                    fontSize: '0.65rem',
                    fontWeight: 'bold',
                    minWidth: '16px',
                    height: '16px',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '0 4px',
                    border: '2px solid #0a0a0f'
                  }}
                >
                  {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                </span>
              )}
            </div>
            {isNotificationsOpen && (
              <NotificationsPanel onClose={() => {
                setIsNotificationsOpen(false);
                setUnreadNotificationCount(0);
              }} />
            )}
          </div>

          <div className="relative text-[0.85rem] cursor-pointer select-none" style={{ color: '#9a9ab5' }}>
            <div
              onClick={() => setIsUserMenuOpen(!isUserMenuOpen)}
              className="hover:text-[#f2f2ff]"
              style={{ 
                transition: 'color 0.2s ease',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
              }}
            >
              <UserAvatar size={28} />
              <span>{session?.user?.email || 'User'}</span>
              <span>▾</span>
            </div>

        <div
          className={`
            absolute right-0 backdrop-blur-[10px] z-[10000]
            transition-[opacity,visibility,transform] duration-200
            ${isUserMenuOpen ? 'opacity-100 visible translate-y-0' : 'opacity-0 invisible -translate-y-2'}
          `}
          style={{
            top: 'calc(100% + 8px)',
            minWidth: '180px',
            background: '#0a0a0f',
            border: '1px solid rgba(0,255,65,0.6)',
            borderRadius: '8px',
            boxShadow: '0 8px 24px rgba(0,0,0,0.8), 0 0 0 1px rgba(0,255,65,0.2)',
            transition: 'opacity 0.2s ease, visibility 0.2s ease, transform 0.2s ease',
          }}
        >
          <Link
            href="/settings"
            className="block w-full text-left cursor-pointer hover:bg-[rgba(0,255,65,0.1)]"
            style={{
              padding: '0.75rem 1rem',
              color: '#f2f2ff',
              textDecoration: 'none',
              fontSize: '0.9rem',
              border: 'none',
              background: 'none',
              borderRadius: '8px 8px 0 0',
              transition: 'background 0.15s ease',
            }}
            onClick={() => {
              setIsUserMenuOpen(false);
              setMode('app'); // Switch to app mode when navigating to settings
            }}
          >
            Settings
          </Link>
          <div 
            className="bg-[rgba(0,255,65,0.2)]"
            style={{ height: '1px', margin: '0.25rem 0' }}
          />
          <button
            className="block w-full text-left cursor-pointer hover:bg-[rgba(255,107,107,0.15)] hover:text-[#ff5252]"
            style={{
              padding: '0.75rem 1rem',
              color: '#ff6b6b',
              border: 'none',
              background: 'none',
              textDecoration: 'none',
              fontSize: '0.9rem',
              borderRadius: '0 0 8px 8px',
              transition: 'background 0.15s ease, color 0.15s ease',
            }}
            onClick={handleLogout}
          >
            Logout
          </button>
        </div>
        </div>
        </div>
      </div>

      {/* Workspace Switch Confirmation Dialog */}
      {workspaceSwitchConfirm && (
        <>
          <div 
            className="fixed inset-0 z-[10001] bg-black/70 backdrop-blur-sm"
            onClick={() => setWorkspaceSwitchConfirm(null)}
          />
          <div
            className="fixed z-[10002]"
            style={{
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              background: '#0a0a0f',
              border: '1px solid rgba(0,255,65,0.4)',
              borderRadius: '12px',
              padding: '1.5rem',
              minWidth: '360px',
              maxWidth: '90vw',
              boxShadow: '0 20px 60px rgba(0,0,0,0.9), 0 0 40px rgba(0,255,65,0.1)',
            }}
          >
            <h3 style={{ 
              color: '#f2f2ff', 
              fontSize: '1.1rem', 
              fontWeight: 600, 
              marginBottom: '0.75rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}>
              <span style={{ color: '#f59e0b' }}>⚠</span> Switch Workspace?
            </h3>
            <p style={{ 
              color: '#9a9ab5', 
              fontSize: '0.9rem', 
              marginBottom: '1.25rem',
              lineHeight: 1.5,
            }}>
              You are currently editing a prophecy. Switching to <strong style={{ color: '#00ff41' }}>{workspaceSwitchConfirm.name}</strong> will take you back to the Prophecies list, as this prophecy may not be available in the new workspace.
            </p>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setWorkspaceSwitchConfirm(null)}
                style={{
                  padding: '0.5rem 1rem',
                  background: 'rgba(255,255,255,0.05)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  borderRadius: '6px',
                  color: '#9a9ab5',
                  fontSize: '0.875rem',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'rgba(255,255,255,0.1)';
                  e.currentTarget.style.color = '#f2f2ff';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
                  e.currentTarget.style.color = '#9a9ab5';
                }}
              >
                Cancel
              </button>
              <button
                onClick={() => {
                  switchWorkspace(workspaceSwitchConfirm.slug);
                  setWorkspaceSwitchConfirm(null);
                  router.push('/prophecies');
                }}
                style={{
                  padding: '0.5rem 1rem',
                  background: 'rgba(0,255,65,0.15)',
                  border: '1px solid rgba(0,255,65,0.4)',
                  borderRadius: '6px',
                  color: '#00ff41',
                  fontSize: '0.875rem',
                  fontWeight: 500,
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'rgba(0,255,65,0.25)';
                  e.currentTarget.style.boxShadow = '0 0 12px rgba(0,255,65,0.3)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'rgba(0,255,65,0.15)';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              >
                Switch Workspace
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
};
