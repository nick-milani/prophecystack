'use client';

import { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { useAlertStore, useWorkspaceStore, useAgentStore } from '@/lib/store';
import { apiRequest } from '@/lib/api/client';
import { UserAvatar } from './UserAvatar';
import { clearUserSpecificData } from '@/lib/store/clearUserData';

type FeedbackType = 'bug' | 'feature' | 'general';

interface MobileNavProps {
  userEmail?: string;
  isAdmin?: boolean;
}

export const MobileNav = ({ userEmail, isAdmin }: MobileNavProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedbackType, setFeedbackType] = useState<FeedbackType>('general');
  const [feedbackTitle, setFeedbackTitle] = useState('');
  const [feedbackDescription, setFeedbackDescription] = useState('');
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [feedbackError, setFeedbackError] = useState('');
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();
  const { unacknowledgedCount } = useAlertStore();
  const { currentWorkspace, workspaces, switchWorkspace } = useWorkspaceStore();
  const { currentMode, setMode } = useAgentStore();

  // For portal - need to wait for client mount
  useEffect(() => {
    setMounted(true);
  }, []);

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedbackError('');
    
    if (!feedbackTitle.trim() || !feedbackDescription.trim()) {
      setFeedbackError('Please fill in all fields');
      return;
    }

    setFeedbackSubmitting(true);
    try {
      await apiRequest('/api/feedback', {
        method: 'POST',
        body: JSON.stringify({
          title: feedbackTitle.trim(),
          description: feedbackDescription.trim(),
          type: feedbackType,
        }),
      });
      setFeedbackSubmitted(true);
      setTimeout(() => {
        setShowFeedback(false);
        setFeedbackSubmitted(false);
        setFeedbackTitle('');
        setFeedbackDescription('');
        setFeedbackType('general');
      }, 2000);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Failed to submit feedback');
    } finally {
      setFeedbackSubmitting(false);
    }
  };

  // Single feedback button defaults to 'general' type
  // feedbackType state is kept for API compatibility

  // Close menu on route change
  useEffect(() => {
    setIsOpen(false);
  }, [pathname]);

  // Prevent body scroll when menu is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  const navLinks = [
    { href: '/dashboard', label: 'Dashboard', icon: '📊' },
    { href: '/prophecies', label: 'Prophecies', icon: '🔮' },
    { href: '/integrations', label: 'Integrations', icon: '🔗' },
    { href: '/environments', label: 'Environments', icon: '🌍' },
    { href: '/monitoring', label: 'Monitoring', icon: '📈', alertCount: unacknowledgedCount },
  ];

  const settingsLinks = [
    { href: '/settings', label: 'Settings', icon: '⚙️' },
    ...(isAdmin ? [{ href: '/admin/bugs', label: 'Bug Tracker', icon: '🐛' }] : []),
  ];

  return (
    <>
      {/* Hamburger Button */}
      <button
        onClick={() => setIsOpen(!isOpen)}
        aria-label="Toggle menu"
        style={{
          position: 'relative',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          width: '44px',
          height: '44px',
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          padding: '10px',
          gap: '5px',
        }}
      >
        <span
          style={{
            width: '22px',
            height: '2px',
            background: '#00ff41',
            transition: 'all 0.3s ease',
            transform: isOpen ? 'rotate(45deg) translateY(7px)' : 'none',
          }}
        />
        <span
          style={{
            width: '22px',
            height: '2px',
            background: '#00ff41',
            transition: 'all 0.3s ease',
            opacity: isOpen ? 0 : 1,
          }}
        />
        <span
          style={{
            width: '22px',
            height: '2px',
            background: '#00ff41',
            transition: 'all 0.3s ease',
            transform: isOpen ? 'rotate(-45deg) translateY(-7px)' : 'none',
          }}
        />
        {/* Alert badge on hamburger */}
        {unacknowledgedCount > 0 && !isOpen && (
          <span
            style={{
              position: 'absolute',
              top: '8px',
              right: '8px',
              width: '8px',
              height: '8px',
              background: '#ff4444',
              borderRadius: '50%',
            }}
          />
        )}
      </button>

      {/* Full-screen Modal Overlay - rendered via Portal to escape parent container */}
      {isOpen && mounted && createPortal(
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(3, 3, 3, 0.98)',
            zIndex: 99999,
            display: 'flex',
            flexDirection: 'column',
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          {/* Close Button */}
          <div style={{ 
            display: 'flex', 
            justifyContent: 'space-between', 
            alignItems: 'center',
            padding: '16px 20px',
            borderBottom: '1px solid rgba(0, 255, 65, 0.2)',
          }}>
            <span style={{ 
              color: '#00ff41', 
              fontFamily: 'ui-monospace, monospace',
              fontWeight: 700,
              fontSize: '1.1rem',
            }}>
              &gt; ps
            </span>
            <button
              onClick={() => setIsOpen(false)}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#00ff41',
                fontSize: '2rem',
                cursor: 'pointer',
                padding: '8px',
                lineHeight: 1,
              }}
            >
              ×
            </button>
          </div>
        
          {/* Menu Content */}
          <div style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
        {/* Mode Switcher */}
        <div style={{ padding: '16px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button
              onClick={() => { setMode('app'); setIsOpen(false); }}
              style={{
                flex: 1,
                padding: '10px',
                background: currentMode === 'app' ? '#00ff41' : 'rgba(255,255,255,0.05)',
                color: currentMode === 'app' ? '#000' : '#888',
                border: 'none',
                borderRadius: '8px',
                fontWeight: 600,
                fontSize: '0.9rem',
              }}
            >
              App
            </button>
            <button
              onClick={() => { setMode('agent'); setIsOpen(false); }}
              style={{
                flex: 1,
                padding: '10px',
                background: currentMode === 'agent' ? '#00ff41' : 'rgba(255,255,255,0.05)',
                color: currentMode === 'agent' ? '#000' : '#888',
                border: 'none',
                borderRadius: '8px',
                fontWeight: 600,
                fontSize: '0.9rem',
              }}
            >
              Agent
            </button>
          </div>
        </div>

        {/* Workspace Switcher */}
        {workspaces.length > 1 && (
          <div style={{ padding: '16px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
            <p style={{ color: '#666', fontSize: '0.75rem', marginBottom: '8px', textTransform: 'uppercase' }}>
              Workspace
            </p>
            <select
              value={currentWorkspace?.slug || ''}
              onChange={(e) => {
                switchWorkspace(e.target.value);
                setIsOpen(false);
              }}
              style={{
                width: '100%',
                padding: '10px 12px',
                background: 'rgba(0, 255, 65, 0.05)',
                border: '1px solid rgba(0, 255, 65, 0.3)',
                borderRadius: '8px',
                color: '#00ff41',
                fontSize: '0.9rem',
              }}
            >
              {workspaces.map((ws) => (
                <option key={ws.slug} value={ws.slug}>
                  {ws.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Navigation Links */}
        <nav style={{ padding: '16px', flex: 1 }}>
          <p style={{ color: '#666', fontSize: '0.75rem', marginBottom: '12px', textTransform: 'uppercase' }}>
            Navigation
          </p>
          {navLinks.map((link) => {
            const isActive = pathname === link.href || pathname.startsWith(link.href + '/');
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setIsOpen(false)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px',
                  marginBottom: '4px',
                  borderRadius: '8px',
                  textDecoration: 'none',
                  color: isActive ? '#00ff41' : link.alertCount ? '#ff4444' : '#f2f2ff',
                  background: isActive 
                    ? 'rgba(0, 255, 65, 0.1)' 
                    : link.alertCount 
                      ? 'rgba(255, 68, 68, 0.1)' 
                      : 'transparent',
                  border: isActive 
                    ? '1px solid rgba(0, 255, 65, 0.3)' 
                    : link.alertCount 
                      ? '1px solid rgba(255, 68, 68, 0.3)' 
                      : '1px solid transparent',
                  fontSize: '0.95rem',
                }}
              >
                <span style={{ fontSize: '1.2rem' }}>{link.icon}</span>
                <span style={{ flex: 1 }}>{link.label}</span>
                {(link.alertCount ?? 0) > 0 && (
                  <span
                    style={{
                      background: '#ff4444',
                      color: '#fff',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: '999px',
                    }}
                  >
                    {link.alertCount}
                  </span>
                )}
              </Link>
            );
          })}

          {/* Settings Section */}
          <p style={{ color: '#666', fontSize: '0.75rem', marginTop: '20px', marginBottom: '12px', textTransform: 'uppercase' }}>
            Account
          </p>
          {settingsLinks.map((link) => {
            const isActive = pathname === link.href;
            return (
              <Link
                key={link.href}
                href={link.href}
                onClick={() => setIsOpen(false)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '12px',
                  padding: '12px',
                  marginBottom: '4px',
                  borderRadius: '8px',
                  textDecoration: 'none',
                  color: isActive ? '#00ff41' : '#f2f2ff',
                  background: isActive ? 'rgba(0, 255, 65, 0.1)' : 'transparent',
                  border: isActive ? '1px solid rgba(0, 255, 65, 0.3)' : '1px solid transparent',
                  fontSize: '0.95rem',
                }}
              >
                <span style={{ fontSize: '1.2rem' }}>{link.icon}</span>
                <span>{link.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* User Info & Logout */}
        <div style={{ 
          padding: '16px', 
          borderTop: '1px solid rgba(255,255,255,0.1)',
          background: 'rgba(0,0,0,0.3)',
        }}>
          {/* Feedback Button */}
          <button
            onClick={() => { setIsOpen(false); setShowFeedback(true); }}
            style={{
              width: '100%',
              padding: '12px',
              marginBottom: '12px',
              background: 'rgba(0, 255, 65, 0.1)',
              border: '1px solid rgba(0, 255, 65, 0.3)',
              borderRadius: '8px',
              color: '#00ff41',
              fontSize: '0.9rem',
              fontWeight: 500,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '8px',
            }}
          >
            <span>💬</span> Send Feedback
          </button>
          
          {userEmail && (
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '10px', 
              marginBottom: '12px',
            }}>
              <UserAvatar size={32} />
              <p style={{ 
                color: '#9a9ab5', 
                fontSize: '0.85rem', 
                overflow: 'hidden', 
                textOverflow: 'ellipsis',
                margin: 0,
              }}>
                {userEmail}
              </p>
            </div>
          )}
          <button
            onClick={() => {
              clearUserSpecificData();
              signOut({ callbackUrl: '/' });
            }}
            style={{
              width: '100%',
              padding: '12px',
              background: 'rgba(255, 68, 68, 0.1)',
              border: '1px solid rgba(255, 68, 68, 0.3)',
              borderRadius: '8px',
              color: '#ff4444',
              fontSize: '0.9rem',
              fontWeight: 500,
              cursor: 'pointer',
            }}
          >
            Sign Out
          </button>
        </div>
          </div>
        </div>,
        document.body
      )}

      {/* Feedback Modal - also via Portal */}
      {showFeedback && mounted && createPortal(
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.9)',
            backdropFilter: 'blur(4px)',
            zIndex: 999999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
          }}
          onClick={() => setShowFeedback(false)}
        >
          <div
            style={{
              background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
              border: '1px solid rgba(0, 255, 65, 0.2)',
              borderRadius: '16px',
              padding: '20px',
              width: '100%',
              maxWidth: '400px',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {feedbackSubmitted ? (
              <div style={{ textAlign: 'center', padding: '30px 20px' }}>
                <div style={{ fontSize: '2.5rem', marginBottom: '12px' }}>✅</div>
                <h3 style={{ color: '#00ff41', margin: 0 }}>Thank you!</h3>
                <p style={{ color: '#888', margin: '8px 0 0 0', fontSize: '0.9rem' }}>Feedback submitted.</p>
              </div>
            ) : (
              <form onSubmit={handleFeedbackSubmit}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px' }}>
                  <h2 style={{ color: '#fff', margin: 0, fontSize: '1.1rem' }}>
                    💬 Send Feedback
                  </h2>
                  <button
                    type="button"
                    onClick={() => setShowFeedback(false)}
                    style={{
                      background: 'transparent',
                      border: 'none',
                      color: '#666',
                      fontSize: '1.5rem',
                      cursor: 'pointer',
                      padding: '4px',
                      lineHeight: 1,
                    }}
                  >
                    ×
                  </button>
                </div>

                {/* Title Input */}
                <input
                  type="text"
                  placeholder="Brief summary..."
                  value={feedbackTitle}
                  onChange={(e) => setFeedbackTitle(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '12px',
                    background: 'rgba(0, 0, 0, 0.3)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '16px', // Prevent iOS zoom
                    marginBottom: '10px',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />

                {/* Description Textarea */}
                <textarea
                  placeholder="Tell us more..."
                  value={feedbackDescription}
                  onChange={(e) => setFeedbackDescription(e.target.value)}
                  rows={4}
                  style={{
                    width: '100%',
                    padding: '12px',
                    background: 'rgba(0, 0, 0, 0.3)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '16px', // Prevent iOS zoom
                    marginBottom: '14px',
                    outline: 'none',
                    resize: 'vertical',
                    minHeight: '80px',
                    boxSizing: 'border-box',
                    fontFamily: 'inherit',
                  }}
                />

                {feedbackError && (
                  <p style={{ color: '#ff4444', fontSize: '0.85rem', margin: '0 0 10px 0' }}>
                    {feedbackError}
                  </p>
                )}

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={feedbackSubmitting}
                  style={{
                    width: '100%',
                    padding: '12px',
                    background: feedbackSubmitting ? '#333' : '#00ff41',
                    border: 'none',
                    borderRadius: '8px',
                    color: feedbackSubmitting ? '#666' : '#000',
                    fontSize: '0.95rem',
                    fontWeight: 600,
                    cursor: feedbackSubmitting ? 'not-allowed' : 'pointer',
                  }}
                >
                  {feedbackSubmitting ? 'Sending...' : 'Send Feedback'}
                </button>
              </form>
            )}
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

