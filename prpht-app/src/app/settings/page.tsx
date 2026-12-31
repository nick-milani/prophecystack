'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { useNavigationStore, useMascotStore, useOnboardingStore } from '@/lib/store';
import { Toggle, Button } from '@/components/atoms';
import { ApiKeysManager } from '@/components/organisms/ApiKeysManager';
import { ProfilePictureUpload } from '@/components/molecules/ProfilePictureUpload';
import { apiRequest } from '@/lib/api/client';
import toast from 'react-hot-toast';

interface Workspace {
  id: string;
  name: string;
  slug: string;
  role: string;
  memberCount: number;
  prophecyCount: number;
  environmentCount: number;
  members: { id: string; email: string; role: string }[];
}

interface Prophecy {
  id: string;
  name: string;
  description: string | null;
  status: string;
}

interface WorkspaceMember {
  id: string;
  oderId: string;
  email: string;
  role: string;
  joinedAt: string;
}

export default function SettingsPage() {
  const router = useRouter();
  const { data: session } = useSession();
  const { setCurrentView, setBreadcrumbs } = useNavigationStore();
  const { isVisible, setVisible, resetSession } = useMascotStore();
  const { hasCompletedOnboarding, wasSkipped, startOnboarding, resetOnboarding } = useOnboardingStore();
  const [profilePictureUrl, setProfilePictureUrl] = useState<string | null>(null);
  const [isSystemAdmin, setIsSystemAdmin] = useState(false);
  const [username, setUsername] = useState<string | null>(null);
  const [showUsernameModal, setShowUsernameModal] = useState(false);
  const [newUsername, setNewUsername] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [isCheckingUsername, setIsCheckingUsername] = useState(false);
  const [isChangingUsername, setIsChangingUsername] = useState(false);
  const [showUsernameConfirm, setShowUsernameConfirm] = useState(false);
  
  // Feedback state
  const [showFeedback, setShowFeedback] = useState(false);
  const [feedbackType, setFeedbackType] = useState<'bug' | 'feature' | 'general'>('general');
  const [feedbackTitle, setFeedbackTitle] = useState('');
  const [feedbackDescription, setFeedbackDescription] = useState('');
  const [feedbackSubmitting, setFeedbackSubmitting] = useState(false);
  const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
  const [feedbackError, setFeedbackError] = useState('');
  
  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!feedbackTitle.trim() || !feedbackDescription.trim()) {
      setFeedbackError('Please fill in all fields');
      return;
    }
    setFeedbackSubmitting(true);
    setFeedbackError('');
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
      }, 2000);
    } catch {
      setFeedbackError('Failed to submit feedback');
    } finally {
      setFeedbackSubmitting(false);
    }
  };
  
  const openFeedback = (type: 'bug' | 'feature' | 'general') => {
    setFeedbackType(type);
    setFeedbackTitle('');
    setFeedbackDescription('');
    setFeedbackError('');
    setShowFeedback(true);
  };

  useEffect(() => {
    setCurrentView('settings');
    setBreadcrumbs([{ label: 'Settings' }]);
    
    // Fetch current user info including admin status
    fetch('/api/user/me')
      .then(res => res.json())
      .then(data => {
        if (data.user?.profilePictureUrl) {
          setProfilePictureUrl(data.user.profilePictureUrl);
        }
        if (data.user?.isSystemAdmin) {
          setIsSystemAdmin(true);
        }
        if (data.user?.username) {
          setUsername(data.user.username);
        }
      })
      .catch(console.error);
  }, [setCurrentView, setBreadcrumbs]);
  
  // Username validation
  const usernameRegex = /^[a-z][a-z0-9_]{2,29}$/;
  const isUsernameValid = newUsername.length >= 3 && newUsername.length <= 30 && usernameRegex.test(newUsername.toLowerCase());
  
  const checkUsernameAvailability = async (value: string) => {
    if (!value || value.length < 3) return;
    const normalized = value.toLowerCase();
    if (!usernameRegex.test(normalized)) return;
    
    setIsCheckingUsername(true);
    setUsernameError('');
    try {
      const res = await fetch(`/api/mobile/users/check-username?username=${encodeURIComponent(normalized)}`);
      const data = await res.json();
      if (!data.available) {
        setUsernameError(data.error || 'Username not available');
      }
    } catch {
      setUsernameError('Failed to check username');
    }
    setIsCheckingUsername(false);
  };
  
  const handleUsernameChange = async () => {
    if (!isUsernameValid || usernameError || isCheckingUsername) return;
    
    setIsChangingUsername(true);
    try {
      const res = await fetch('/api/mobile/users/change-username', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          newUsername: newUsername.toLowerCase().trim(),
          confirmChange: true,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setUsername(data.newUsername);
        toast.success(data.message || 'Username changed!');
        setShowUsernameModal(false);
        setShowUsernameConfirm(false);
        setNewUsername('');
      } else {
        setUsernameError(data.error || 'Failed to change username');
      }
    } catch {
      setUsernameError('Failed to change username');
    }
    setIsChangingUsername(false);
  };

  const handleMascotToggle = (checked: boolean) => {
    setVisible(checked);
    if (checked) {
      resetSession(); // Show mascot again if re-enabled
    }
  };

  // Shared card style
  const cardStyle = {
    background: 'rgba(31, 41, 55, 0.95)',
    border: '1px solid rgba(0, 255, 65, 0.3)',
    borderRadius: '16px',
    padding: '1.75rem',
    boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
  };

  const sectionTitleStyle = {
    fontSize: '1.25rem',
    fontWeight: 600,
    color: '#00ff41',
    marginBottom: '1.25rem',
  };

  const settingRowStyle = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '1rem 0',
    borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
  };

  const settingLabelStyle = {
    fontSize: '1rem',
    fontWeight: 500,
    color: '#f2f2ff',
    marginBottom: '0.25rem',
  };

  const settingDescStyle = {
    fontSize: '0.875rem',
    color: '#9a9ab5',
    lineHeight: '1.5',
  };

  return (
    <div
      style={{
        padding: '2rem 2.5rem',
        minHeight: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* Hero Section */}
      <div style={{ marginBottom: '2.5rem', maxWidth: '900px', margin: '0 auto 2.5rem auto' }}>
        <p
          style={{
            fontSize: '0.8rem',
            textTransform: 'uppercase',
            letterSpacing: '0.12em',
            color: '#9a9ab5',
            marginBottom: '0.5rem',
          }}
        >
          Settings
        </p>
        <h1
          style={{
            fontSize: '1.8rem',
            fontWeight: 600,
            color: '#f2f2ff',
            marginTop: '0.5rem',
          }}
        >
          Manage your account and preferences
        </h1>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1.75rem', maxWidth: '900px', margin: '0 auto' }}>
        {/* Account Section */}
        <div style={cardStyle}>
          <h2 style={sectionTitleStyle}>Account</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            {/* Profile Picture Row */}
            <div style={{ 
              padding: '1rem 0', 
              borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
            }}>
              <p style={{ fontSize: '0.875rem', color: '#9a9ab5', marginBottom: '0.75rem' }}>
                Profile Picture
              </p>
              <ProfilePictureUpload
                currentUrl={profilePictureUrl}
                onUploadComplete={(url) => setProfilePictureUrl(url)}
                onRemove={() => setProfilePictureUrl(null)}
              />
            </div>

            {/* Username Row */}
            <div style={{ 
              padding: '1rem 0', 
              borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}>
              <div>
                <p style={{ fontSize: '0.875rem', color: '#9a9ab5', marginBottom: '0.35rem' }}>
                  Username
                </p>
                <p style={{ fontSize: '1rem', color: '#00ff41', fontWeight: 500 }}>
                  {username ? `@${username}` : 'Not set'}
                </p>
              </div>
              <Button
                variant="ghost"
                onClick={() => {
                  setNewUsername('');
                  setUsernameError('');
                  setShowUsernameModal(true);
                }}
                style={{
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#9a9ab5',
                  padding: '0.6rem 1.25rem',
                  fontWeight: 500,
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.4)';
                  e.currentTarget.style.color = '#00ff41';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                  e.currentTarget.style.color = '#9a9ab5';
                }}
              >
                {username ? 'Change' : 'Set Username'}
              </Button>
            </div>

            {/* Email Row */}
            <div style={{ 
              padding: '1rem 0', 
              borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}>
              <div>
                <p style={{ fontSize: '0.875rem', color: '#9a9ab5', marginBottom: '0.35rem' }}>
                  Email Address
                </p>
                <p style={{ fontSize: '1rem', color: '#f2f2ff', fontWeight: 500 }}>
                  {session?.user?.email || 'Loading...'}
                </p>
              </div>
            </div>

            {/* Password Reset Row */}
            <div style={{ 
              padding: '1rem 0', 
              borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}>
              <div style={{ flex: 1, paddingRight: '1.5rem' }}>
                <p style={{ fontSize: '0.875rem', color: '#9a9ab5', marginBottom: '0.35rem' }}>
                  Password
                </p>
                <p style={{ fontSize: '0.875rem', color: '#9a9ab5' }}>
                  Reset your password via email
                </p>
              </div>
              <Button
                variant="ghost"
                onClick={async () => {
                  if (!session?.user?.email) {
                    toast.error('Email not found');
                    return;
                  }
                  
                  try {
                    const response = await fetch('/api/auth/password-reset/request', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ email: session.user.email }),
                    });

                    if (response.ok) {
                      toast.success('Password reset email sent! Check your inbox.');
                    } else {
                      const data = await response.json();
                      toast.error(data.error || 'Failed to send reset email');
                    }
                  } catch (error) {
                    toast.error('Failed to send reset email');
                  }
                }}
                style={{
                  border: '1px solid rgba(255, 255, 255, 0.1)',
                  color: '#9a9ab5',
                  padding: '0.6rem 1.25rem',
                  fontWeight: 500,
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.4)';
                  e.currentTarget.style.color = '#00ff41';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                  e.currentTarget.style.color = '#9a9ab5';
                }}
              >
                Reset Password
              </Button>
            </div>
            
            {/* Plan Row */}
            <div style={{ 
              padding: '1rem 0', 
              borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}>
              <div>
                <p style={{ fontSize: '0.875rem', color: '#9a9ab5', marginBottom: '0.35rem' }}>
                  Current Plan
                </p>
                <p style={{ fontSize: '1rem', color: '#f2f2ff', fontWeight: 500 }}>
                  Free Plan
                </p>
              </div>
              <Button
                variant="secondary"
                onClick={() => toast('🚧 Plan upgrades coming soon! Currently in alpha.', { icon: '✨' })}
                style={{
                  background: 'rgba(0, 255, 65, 0.15)',
                  border: '1px solid rgba(0, 255, 65, 0.4)',
                  color: '#00ff41',
                  padding: '0.6rem 1.25rem',
                  fontWeight: 500,
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'rgba(0, 255, 65, 0.25)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'rgba(0, 255, 65, 0.15)';
                }}
              >
                Upgrade Plan
              </Button>
            </div>
          </div>
        </div>

        {/* AI Assistant Section */}
        <div style={cardStyle}>
          <h2 style={sectionTitleStyle}>AI Assistant</h2>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <div style={{ ...settingRowStyle, borderBottom: 'none' }}>
              <div style={{ flex: 1, paddingRight: '1.5rem' }}>
                <h3 style={settingLabelStyle}>Show AI agent on login</h3>
                <p style={settingDescStyle}>
                  Display the floating AI assistant when you start the app
                </p>
              </div>
              <Toggle checked={isVisible} onChange={handleMascotToggle} />
            </div>
          </div>
        </div>

        {/* Tutorial & Help Section */}
        <div style={cardStyle}>
          <h2 style={sectionTitleStyle}>Tutorial & Help</h2>
          
          {/* Tutorial & Documentation Group */}
          <div style={{ 
            display: 'flex', 
            flexDirection: 'column', 
            gap: '0.75rem',
            marginBottom: '1.5rem',
          }}>
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'space-between',
              padding: '0.875rem 1rem',
              background: 'rgba(0, 0, 0, 0.2)',
              borderRadius: '8px',
              border: '1px solid rgba(255, 255, 255, 0.08)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1 }}>
                <span style={{ fontSize: '1.25rem' }}>🎓</span>
                <div style={{ flex: 1 }}>
                  <div style={{ 
                    fontSize: '0.9rem', 
                    fontWeight: 500, 
                    color: '#f2f2ff',
                    marginBottom: '0.125rem',
                  }}>
                    Replay Tutorial
                  </div>
                  <div style={{ 
                    fontSize: '0.75rem', 
                    color: '#6b6b80',
                  }}>
                    Learn how to use ProphecyStack
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ 
                  fontSize: '0.75rem', 
                  color: hasCompletedOnboarding 
                    ? (wasSkipped ? '#ffba0a' : '#00f7a0')
                    : '#6b6b80',
                  padding: '0.25rem 0.625rem',
                  background: hasCompletedOnboarding 
                    ? (wasSkipped ? 'rgba(255,186,10,0.15)' : 'rgba(0,247,160,0.15)')
                    : 'rgba(107,107,128,0.15)',
                  borderRadius: '4px',
                  fontWeight: 500,
                }}>
                  {hasCompletedOnboarding 
                    ? (wasSkipped ? 'Skipped' : 'Completed')
                    : 'Not Started'}
                </span>
                <button
                  onClick={async () => {
                    resetOnboarding();
                    await fetch('/api/user/onboarding', { method: 'DELETE' }).catch(console.error);
                    toast.success('Starting tutorial...');
                    router.push('/dashboard');
                  }}
                  style={{
                    background: 'rgba(0, 255, 65, 0.1)',
                    border: '1px solid rgba(0, 255, 65, 0.3)',
                    borderRadius: '6px',
                    padding: '0.5rem 1rem',
                    color: '#00ff41',
                    fontSize: '0.85rem',
                    fontWeight: 500,
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(0, 255, 65, 0.2)';
                    e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.5)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'rgba(0, 255, 65, 0.1)';
                    e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.3)';
                  }}
                >
                  Start
                </button>
              </div>
            </div>

            <button
              onClick={() => router.push('/docs')}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.875rem 1rem',
                background: 'rgba(0, 0, 0, 0.2)',
                borderRadius: '8px',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                cursor: 'pointer',
                width: '100%',
                transition: 'all 0.2s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(0, 255, 65, 0.08)';
                e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.3)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(0, 0, 0, 0.2)';
                e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.08)';
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flex: 1 }}>
                <span style={{ fontSize: '1.25rem' }}>📚</span>
                <div>
                  <div style={{ 
                    fontSize: '0.9rem', 
                    fontWeight: 500, 
                    color: '#f2f2ff',
                  }}>
                    View Documentation
                  </div>
                </div>
              </div>
              <span style={{ color: '#9a9ab5', fontSize: '0.85rem' }}>→</span>
            </button>
          </div>

          {/* Feedback Group */}
          <div style={{ marginBottom: '1.5rem' }}>
            <div style={{ 
              fontSize: '0.75rem', 
              textTransform: 'uppercase', 
              letterSpacing: '0.05em',
              color: '#6b6b80',
              marginBottom: '0.75rem',
              fontWeight: 600,
            }}>
              Feedback & Support
            </div>
            <div style={{ 
              display: 'grid', 
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: '0.75rem',
            }}>
              {[
                { icon: '🐛', label: 'Report Bug', type: 'bug' as const },
                { icon: '✨', label: 'Request Feature', type: 'feature' as const },
                { icon: '💬', label: 'Send Feedback', type: 'general' as const },
              ].map((item) => (
                <button
                  key={item.type}
                  onClick={() => openFeedback(item.type)}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '1rem 0.75rem',
                    background: 'rgba(0, 0, 0, 0.2)',
                    border: '1px solid rgba(255, 255, 255, 0.08)',
                    borderRadius: '8px',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(0, 255, 65, 0.08)';
                    e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.3)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'rgba(0, 0, 0, 0.2)';
                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.08)';
                  }}
                >
                  <span style={{ fontSize: '1.5rem' }}>{item.icon}</span>
                  <span style={{ 
                    fontSize: '0.8rem', 
                    color: '#f2f2ff',
                    fontWeight: 500,
                    textAlign: 'center',
                  }}>
                    {item.label}
                  </span>
                </button>
              ))}
            </div>
          </div>

          {/* Support Contact */}
          <div style={{ 
            padding: '1rem',
            background: 'rgba(0, 255, 65, 0.05)',
            border: '1px solid rgba(0, 255, 65, 0.2)',
            borderRadius: '8px',
          }}>
            <div style={{ 
              fontSize: '0.75rem', 
              textTransform: 'uppercase', 
              letterSpacing: '0.05em',
              color: '#6b6b80',
              marginBottom: '0.5rem',
              fontWeight: 600,
            }}>
              Contact Support
            </div>
            <div style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '0.75rem',
            }}>
              <a
                href="mailto:support@prophecystack.ai"
                style={{
                  fontSize: '0.9rem',
                  color: '#00ff41',
                  textDecoration: 'none',
                  flex: 1,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  fontWeight: 500,
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.color = '#00ff88';
                  e.currentTarget.style.textDecoration = 'underline';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.color = '#00ff41';
                  e.currentTarget.style.textDecoration = 'none';
                }}
              >
                <span>✉</span>
                <span>support@prophecystack.ai</span>
              </a>
              <button
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText('support@prophecystack.ai');
                    toast.success('Email copied!');
                  } catch (err) {
                    toast.error('Failed to copy email');
                  }
                }}
                style={{
                  background: 'rgba(0, 255, 65, 0.15)',
                  border: '1px solid rgba(0, 255, 65, 0.3)',
                  borderRadius: '6px',
                  padding: '0.5rem 0.875rem',
                  color: '#00ff41',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  transition: 'all 0.2s ease',
                  fontWeight: 500,
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'rgba(0, 255, 65, 0.25)';
                  e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.5)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'rgba(0, 255, 65, 0.15)';
                  e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.3)';
                }}
              >
                <span>📋</span>
                <span>Copy</span>
              </button>
            </div>
          </div>
        </div>

        {/* Workspaces Section */}
        <WorkspacesManager />

        {/* API Keys Section */}
        <ApiKeysSection />

        {/* Admin Section - Only visible to System Admins */}
        {isSystemAdmin && (
          <div style={cardStyle}>
            <h2 style={sectionTitleStyle}>Admin</h2>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <Link href="/admin/waitlist" style={{ textDecoration: 'none', width: 'fit-content' }}>
                <Button
                  variant="ghost"
                  style={{
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    color: '#9a9ab5',
                    padding: '0.75rem 1.5rem',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.4)';
                    e.currentTarget.style.color = '#00ff41';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                    e.currentTarget.style.color = '#9a9ab5';
                  }}
                >
                  📋 Manage Waitlist
                </Button>
              </Link>
              <Link href="/admin/users" style={{ textDecoration: 'none', width: 'fit-content' }}>
                <Button
                  variant="ghost"
                  style={{
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    color: '#9a9ab5',
                    padding: '0.75rem 1.5rem',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.4)';
                    e.currentTarget.style.color = '#00ff41';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                    e.currentTarget.style.color = '#9a9ab5';
                  }}
                >
                  👥 Manage Users
                </Button>
              </Link>
              <Link href="/admin/templates" style={{ textDecoration: 'none', width: 'fit-content' }}>
                <Button
                  variant="ghost"
                  style={{
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    color: '#9a9ab5',
                    padding: '0.75rem 1.5rem',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.4)';
                    e.currentTarget.style.color = '#00ff41';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                    e.currentTarget.style.color = '#9a9ab5';
                  }}
                >
                  🔮 Manage Templates
                </Button>
              </Link>
              <Link href="/admin/triggers" style={{ textDecoration: 'none', width: 'fit-content' }}>
                <Button
                  variant="ghost"
                  style={{
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    color: '#9a9ab5',
                    padding: '0.75rem 1.5rem',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(255, 186, 10, 0.4)';
                    e.currentTarget.style.color = '#ffba0a';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                    e.currentTarget.style.color = '#9a9ab5';
                  }}
                >
                  🎯 Manual Triggers
                </Button>
              </Link>
              <Link href="/admin/bugs" style={{ textDecoration: 'none', width: 'fit-content' }}>
                <Button
                  variant="ghost"
                  style={{
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    color: '#9a9ab5',
                    padding: '0.75rem 1.5rem',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.4)';
                    e.currentTarget.style.color = '#00ff41';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                    e.currentTarget.style.color = '#9a9ab5';
                  }}
                >
                  🐛 Bug Tracker
                </Button>
              </Link>
            </div>
          </div>
        )}

        {/* Server Logs Section - Only visible to System Admins */}
        {isSystemAdmin && <ServerLogsViewer />}

        {/* About Link */}
        <div style={{ textAlign: 'center', marginTop: '3rem', paddingTop: '2rem', borderTop: '1px solid rgba(255, 255, 255, 0.05)' }}>
          <Link href="/about" style={{ textDecoration: 'none' }}>
            <Button
              variant="ghost"
              style={{
                border: '1px solid rgba(255, 255, 255, 0.1)',
                color: '#9a9ab5',
                padding: '0.75rem 1.5rem',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.4)';
                e.currentTarget.style.color = '#00ff41';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.borderColor = 'rgba(255, 255, 255, 0.1)';
                e.currentTarget.style.color = '#9a9ab5';
              }}
            >
              About prophecystack
            </Button>
          </Link>
        </div>
      </div>

      {/* Username Change Modal */}
      {showUsernameModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.8)',
            backdropFilter: 'blur(4px)',
            zIndex: 1001,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => !isChangingUsername && setShowUsernameModal(false)}
        >
          <div
            style={{
              background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
              border: '1px solid rgba(0, 255, 65, 0.2)',
              borderRadius: '16px',
              padding: '24px',
              width: '100%',
              maxWidth: '420px',
              boxShadow: '0 20px 60px rgba(0, 0, 0, 0.5)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Single view with input and warning */}
            <div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                <h2 style={{ color: '#fff', margin: 0, fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  @ Change Username
                </h2>
                <button
                  type="button"
                  onClick={() => setShowUsernameModal(false)}
                  disabled={isChangingUsername}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: '#666',
                    fontSize: '1.5rem',
                    cursor: isChangingUsername ? 'not-allowed' : 'pointer',
                    padding: '4px',
                    lineHeight: 1,
                  }}
                >
                  ×
                </button>
              </div>
              
              {username && (
                <p style={{ color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '16px' }}>
                  Current: <span style={{ color: '#00ff41' }}>@{username}</span>
                </p>
              )}
              
              <div style={{ position: 'relative', marginBottom: '12px' }}>
                <span style={{
                  position: 'absolute',
                  left: '14px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#6b7280',
                  fontSize: '0.95rem',
                }}>@</span>
                <input
                  type="text"
                  placeholder="newusername"
                  value={newUsername}
                  onChange={(e) => {
                    const normalized = e.target.value.toLowerCase().replace(/\s/g, '_');
                    setNewUsername(normalized);
                    setUsernameError('');
                  }}
                  onBlur={(e) => checkUsernameAvailability(e.target.value)}
                  disabled={isChangingUsername}
                  style={{
                    width: '100%',
                    padding: '12px 14px 12px 32px',
                    background: 'rgba(0, 0, 0, 0.3)',
                    border: usernameError ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '0.95rem',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />
                {isCheckingUsername && (
                  <span style={{ position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }}>
                    ...
                  </span>
                )}
                {!isCheckingUsername && newUsername && isUsernameValid && !usernameError && newUsername.toLowerCase() !== username && (
                  <span style={{ position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)', color: '#00ff41' }}>
                    ✓
                  </span>
                )}
              </div>
              
              {usernameError ? (
                <p style={{ fontSize: '0.8rem', color: '#ef4444', marginBottom: '16px' }}>{usernameError}</p>
              ) : newUsername && !isUsernameValid ? (
                <p style={{ fontSize: '0.8rem', color: '#6b7280', marginBottom: '16px' }}>
                  3-30 chars, lowercase letters, numbers, underscores. Must start with a letter.
                </p>
              ) : newUsername.toLowerCase() === username ? (
                <p style={{ fontSize: '0.8rem', color: '#6b7280', marginBottom: '16px' }}>
                  This is already your username
                </p>
              ) : null}
              
              {/* Warning - always visible */}
              <div style={{ 
                background: 'rgba(255, 186, 10, 0.1)', 
                border: '1px solid rgba(255, 186, 10, 0.3)',
                borderRadius: '8px',
                padding: '12px',
                marginBottom: '16px',
              }}>
                <p style={{ color: '#ffba0a', margin: 0, fontSize: '0.8rem', lineHeight: 1.5 }}>
                  ⚠️ Your old username will become available immediately and anyone can claim it.
                </p>
              </div>
              
              <button
                type="button"
                onClick={handleUsernameChange}
                disabled={!isUsernameValid || !!usernameError || isCheckingUsername || newUsername.toLowerCase() === username || isChangingUsername}
                style={{
                  width: '100%',
                  padding: '12px',
                  background: (isUsernameValid && !usernameError && !isCheckingUsername && newUsername.toLowerCase() !== username && !isChangingUsername) ? '#00ff41' : '#333',
                  border: 'none',
                  borderRadius: '8px',
                  color: (isUsernameValid && !usernameError && !isCheckingUsername && newUsername.toLowerCase() !== username && !isChangingUsername) ? '#000' : '#666',
                  fontSize: '0.95rem',
                  fontWeight: 600,
                  cursor: (isUsernameValid && !usernameError && !isCheckingUsername && newUsername.toLowerCase() !== username && !isChangingUsername) ? 'pointer' : 'not-allowed',
                }}
              >
                {isChangingUsername ? 'Changing...' : 'Change Username'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Feedback Modal */}
      {showFeedback && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.8)',
            backdropFilter: 'blur(4px)',
            zIndex: 1001,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setShowFeedback(false)}
        >
          <div
            style={{
              background: 'linear-gradient(135deg, #1a1a2e 0%, #16213e 100%)',
              border: '1px solid rgba(0, 255, 65, 0.2)',
              borderRadius: '16px',
              padding: '24px',
              width: '100%',
              maxWidth: '480px',
              boxShadow: '0 20px 60px rgba(0, 0, 0, 0.5)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {feedbackSubmitted ? (
              <div style={{ textAlign: 'center', padding: '40px 20px' }}>
                <div style={{ fontSize: '3rem', marginBottom: '16px' }}>✅</div>
                <h3 style={{ color: '#00ff41', margin: 0 }}>Thank you!</h3>
                <p style={{ color: '#888', margin: '8px 0 0 0' }}>Your feedback has been submitted.</p>
              </div>
            ) : (
              <form onSubmit={handleFeedbackSubmit}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                  <h2 style={{ color: '#fff', margin: 0, fontSize: '1.25rem', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {feedbackType === 'bug' && '🐛'}
                    {feedbackType === 'feature' && '✨'}
                    {feedbackType === 'general' && '💬'}
                    {feedbackType === 'bug' ? 'Report Bug' : feedbackType === 'feature' ? 'Request Feature' : 'Send Feedback'}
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

                <input
                  type="text"
                  placeholder="Brief summary..."
                  value={feedbackTitle}
                  onChange={(e) => setFeedbackTitle(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    background: 'rgba(0, 0, 0, 0.3)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '0.95rem',
                    marginBottom: '12px',
                    outline: 'none',
                    boxSizing: 'border-box',
                  }}
                />

                <textarea
                  placeholder={feedbackType === 'bug' ? 'What happened? What did you expect?' : feedbackType === 'feature' ? "Describe the feature you'd like to see..." : "Tell us what's on your mind..."}
                  value={feedbackDescription}
                  onChange={(e) => setFeedbackDescription(e.target.value)}
                  rows={4}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    background: 'rgba(0, 0, 0, 0.3)',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '8px',
                    color: '#fff',
                    fontSize: '0.95rem',
                    marginBottom: '16px',
                    outline: 'none',
                    resize: 'vertical',
                    minHeight: '100px',
                    boxSizing: 'border-box',
                    fontFamily: 'inherit',
                  }}
                />

                {feedbackError && (
                  <p style={{ color: '#ff4444', fontSize: '0.85rem', margin: '0 0 12px 0' }}>
                    {feedbackError}
                  </p>
                )}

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
                  {feedbackSubmitting ? 'Sending...' : 'Send'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ServerLogsViewer() {
  const [logs, setLogs] = useState<any[]>([]);
  const [stats, setStats] = useState<any>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<'all' | 'info' | 'warn' | 'error' | 'debug'>('all');
  const [autoRefresh, setAutoRefresh] = useState(true);

  const fetchLogs = async () => {
    try {
      const level = filter === 'all' ? undefined : filter;
      const response = await fetch(`/api/admin/logs?limit=100${level ? `&level=${level}` : ''}`);
      if (response.ok) {
        const data = await response.json();
        setLogs(data.logs || []);
        setStats(data.stats || null);
      }
    } catch (error) {
      console.error('Failed to fetch logs:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const clearLogs = async () => {
    if (!confirm('Clear all server logs?')) return;
    try {
      const response = await fetch('/api/admin/logs', { method: 'DELETE' });
      if (response.ok) {
        await fetchLogs();
      }
    } catch (error) {
      console.error('Failed to clear logs:', error);
    }
  };

  useEffect(() => {
    fetchLogs();
  }, [filter]);

  useEffect(() => {
    if (!autoRefresh) return;

    const interval = setInterval(() => {
      fetchLogs();
    }, 3000); // Refresh every 3 seconds

    return () => clearInterval(interval);
  }, [autoRefresh, filter]);

  const getLevelColor = (level: string) => {
    switch (level) {
      case 'error':
        return '#ef4444';
      case 'warn':
        return '#f59e0b';
      case 'info':
        return '#60a5fa';
      case 'debug':
        return '#9a9ab5';
      default:
        return '#9a9ab5';
    }
  };

  return (
    <div
      style={{
        background: 'rgba(31, 41, 55, 0.95)',
        border: '1px solid rgba(0, 255, 65, 0.3)',
        borderRadius: '16px',
        padding: '1.5rem',
        boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
        <h2
          style={{
            fontSize: '1.25rem',
            fontWeight: 600,
            color: '#00ff41',
          }}
        >
          Server Logs
        </h2>
        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#9a9ab5', fontSize: '0.875rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              style={{ cursor: 'pointer' }}
            />
            Auto-refresh
          </label>
          <Button
            variant="ghost"
            size="small"
            onClick={fetchLogs}
            style={{
              padding: '0.5rem 1rem',
              fontSize: '0.875rem',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              color: '#9a9ab5',
            }}
          >
            Refresh
          </Button>
          <Button
            variant="ghost"
            size="small"
            onClick={clearLogs}
            style={{
              padding: '0.5rem 1rem',
              fontSize: '0.875rem',
              border: '1px solid rgba(239, 68, 68, 0.3)',
              color: '#ef4444',
            }}
          >
            Clear
          </Button>
        </div>
      </div>

      {stats && (
        <div style={{ display: 'flex', gap: '1rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
          <div style={{ fontSize: '0.875rem', color: '#9a9ab5' }}>
            Total: <span style={{ color: '#f2f2ff' }}>{stats.total}</span>
          </div>
          <div style={{ fontSize: '0.875rem', color: '#9a9ab5' }}>
            Info: <span style={{ color: '#60a5fa' }}>{stats.byLevel.info}</span>
          </div>
          <div style={{ fontSize: '0.875rem', color: '#9a9ab5' }}>
            Warn: <span style={{ color: '#f59e0b' }}>{stats.byLevel.warn}</span>
          </div>
          <div style={{ fontSize: '0.875rem', color: '#9a9ab5' }}>
            Error: <span style={{ color: '#ef4444' }}>{stats.byLevel.error}</span>
          </div>
        </div>
      )}

      <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
        {(['all', 'info', 'warn', 'error', 'debug'] as const).map((level) => (
          <button
            key={level}
            onClick={() => setFilter(level)}
            style={{
              padding: '0.375rem 0.75rem',
              fontSize: '0.875rem',
              background: filter === level ? '#00ff41' : 'rgba(31, 41, 55, 0.8)',
              color: filter === level ? '#050505' : '#9a9ab5',
              border: `1px solid ${filter === level ? '#00ff41' : 'rgba(255, 255, 255, 0.1)'}`,
              borderRadius: '6px',
              cursor: 'pointer',
              textTransform: 'capitalize',
            }}
          >
            {level}
          </button>
        ))}
      </div>

      <div
        style={{
          background: '#0a0a0f',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: '8px',
          padding: '1rem',
          maxHeight: '500px',
          overflowY: 'auto',
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
          fontSize: '0.8rem',
        }}
      >
        {isLoading ? (
          <div style={{ color: '#9a9ab5', textAlign: 'center', padding: '2rem' }}>Loading logs...</div>
        ) : logs.length === 0 ? (
          <div style={{ color: '#9a9ab5', textAlign: 'center', padding: '2rem' }}>No logs found</div>
        ) : (
          logs.map((log, index) => (
            <div
              key={index}
              style={{
                padding: '0.5rem',
                borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                display: 'flex',
                gap: '1rem',
                alignItems: 'flex-start',
              }}
            >
              <div style={{ color: '#9a9ab5', minWidth: '80px', fontSize: '0.75rem' }}>
                {new Date(log.timestamp).toLocaleTimeString()}
              </div>
              <div
                style={{
                  color: getLevelColor(log.level),
                  minWidth: '60px',
                  fontWeight: 600,
                  textTransform: 'uppercase',
                  fontSize: '0.75rem',
                }}
              >
                {log.level}
              </div>
              <div style={{ color: '#f2f2ff', flex: 1, wordBreak: 'break-word' }}>
                {log.message}
                {log.data && (
                  <pre
                    style={{
                      marginTop: '0.5rem',
                      color: '#9a9ab5',
                      fontSize: '0.7rem',
                      overflow: 'auto',
                    }}
                  >
                    {JSON.stringify(log.data, null, 2)}
                  </pre>
                )}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function WorkspacesManager() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedWorkspace, setSelectedWorkspace] = useState<Workspace | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('member');
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  // Workspace editing state
  const [editingWorkspaceId, setEditingWorkspaceId] = useState<string | null>(null);
  const [editWorkspaceName, setEditWorkspaceName] = useState('');
  
  // Prophecy management state
  const [workspaceProphecies, setWorkspaceProphecies] = useState<Record<string, Prophecy[]>>({});
  const [loadingProphecies, setLoadingProphecies] = useState<Record<string, boolean>>({});
  const [movingProphecyId, setMovingProphecyId] = useState<string | null>(null);

  const fetchWorkspaces = async () => {
    try {
      const data = await apiRequest<Workspace[]>('/api/workspaces');
      setWorkspaces(data);
    } catch (error) {
      console.error('Failed to fetch workspaces:', error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchWorkspaces();
  }, []);

  const handleCreateWorkspace = async () => {
    if (!newWorkspaceName.trim()) return;
    setIsSubmitting(true);
    try {
      await apiRequest('/api/workspaces', {
        method: 'POST',
        body: JSON.stringify({ name: newWorkspaceName }),
      });
      toast.success('Workspace created!');
      setNewWorkspaceName('');
      setShowCreateModal(false);
      fetchWorkspaces();
    } catch (error: any) {
      toast.error(error.message || 'Failed to create workspace');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleInviteMember = async () => {
    if (!inviteEmail.trim() || !selectedWorkspace) return;
    setIsSubmitting(true);
    try {
      await apiRequest(`/api/workspaces/${selectedWorkspace.id}/members`, {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
      });
      toast.success('Member invited!');
      setInviteEmail('');
      setInviteRole('member');
      setShowInviteModal(false);
      fetchWorkspaces();
    } catch (error: any) {
      toast.error(error.message || 'Failed to invite member');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemoveMember = async (workspaceId: string, userId: string, email: string) => {
    if (!confirm(`Remove ${email} from this workspace?`)) return;
    try {
      await apiRequest(`/api/workspaces/${workspaceId}/members?userId=${userId}`, {
        method: 'DELETE',
      });
      toast.success('Member removed');
      fetchWorkspaces();
    } catch (error: any) {
      toast.error(error.message || 'Failed to remove member');
    }
  };

  const handleChangeRole = async (workspaceId: string, userId: string, newRole: string) => {
    try {
      await apiRequest(`/api/workspaces/${workspaceId}/members`, {
        method: 'PUT',
        body: JSON.stringify({ userId, role: newRole }),
      });
      toast.success('Role updated');
      fetchWorkspaces();
    } catch (error: any) {
      toast.error(error.message || 'Failed to update role');
    }
  };

  const handleStartEditWorkspace = (workspace: Workspace) => {
    setEditingWorkspaceId(workspace.id);
    setEditWorkspaceName(workspace.name);
  };

  const handleCancelEditWorkspace = () => {
    setEditingWorkspaceId(null);
    setEditWorkspaceName('');
  };

  const handleSaveWorkspaceName = async (workspaceId: string) => {
    if (!editWorkspaceName.trim()) {
      toast.error('Workspace name cannot be empty');
      return;
    }

    try {
      await apiRequest(`/api/workspaces/${workspaceId}`, {
        method: 'PUT',
        body: JSON.stringify({ name: editWorkspaceName.trim() }),
      });
      toast.success('Workspace name updated');
      setEditingWorkspaceId(null);
      setEditWorkspaceName('');
      fetchWorkspaces();
    } catch (error: any) {
      toast.error(error.message || 'Failed to update workspace name');
    }
  };

  const fetchWorkspaceProphecies = async (workspaceId: string) => {
    if (loadingProphecies[workspaceId] || workspaceProphecies[workspaceId]) {
      return; // Already loading or loaded
    }

    setLoadingProphecies(prev => ({ ...prev, [workspaceId]: true }));
    try {
      const data = await apiRequest<Prophecy[]>(`/api/prophecies?workspaceId=${workspaceId}`);
      setWorkspaceProphecies(prev => ({ ...prev, [workspaceId]: data }));
    } catch (error) {
      console.error('Failed to fetch prophecies:', error);
      toast.error('Failed to load prophecies');
    } finally {
      setLoadingProphecies(prev => ({ ...prev, [workspaceId]: false }));
    }
  };

  const handleMoveProphecy = async (prophecyId: string, prophecyName: string, sourceWorkspaceId: string, targetWorkspaceId: string) => {
    if (!confirm(`Move "${prophecyName}" to ${workspaces.find(w => w.id === targetWorkspaceId)?.name || 'selected workspace'}?`)) {
      return;
    }

    setMovingProphecyId(prophecyId);
    try {
      await apiRequest(`/api/prophecies/${prophecyId}/move`, {
        method: 'POST',
        body: JSON.stringify({ targetWorkspaceId }),
      });
      toast.success(`Prophecy moved successfully`);
      
      // Refresh workspaces to update counts
      fetchWorkspaces();
      
      // Refresh prophecies for both workspaces
      setWorkspaceProphecies(prev => {
        const updated = { ...prev };
        // Remove from source
        if (updated[sourceWorkspaceId]) {
          updated[sourceWorkspaceId] = updated[sourceWorkspaceId].filter(p => p.id !== prophecyId);
        }
        // Clear target to force reload
        delete updated[targetWorkspaceId];
        return updated;
      });
      
      // Reload prophecies for target workspace
      await fetchWorkspaceProphecies(targetWorkspaceId);
    } catch (error: any) {
      toast.error(error.message || 'Failed to move prophecy');
    } finally {
      setMovingProphecyId(null);
    }
  };

  const getRoleBadgeColor = (role: string) => {
    switch (role) {
      case 'owner': return { bg: 'rgba(0,255,65,0.2)', color: '#00ff41', border: 'rgba(0,255,65,0.4)' };
      case 'admin': return { bg: 'rgba(0,191,255,0.15)', color: '#00bfff', border: 'rgba(0,191,255,0.3)' };
      case 'member': return { bg: 'rgba(0,247,160,0.15)', color: '#00f7a0', border: 'rgba(0,247,160,0.3)' };
      default: return { bg: 'rgba(255,255,255,0.1)', color: '#9a9ab5', border: 'rgba(255,255,255,0.2)' };
    }
  };

  return (
    <div
      style={{
        background: 'rgba(31, 41, 55, 0.95)',
        border: '1px solid rgba(0, 255, 65, 0.3)',
        borderRadius: '16px',
        padding: '1.75rem',
        boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#00ff41' }}>
          Workspaces
        </h2>
        <Button
          variant="primary"
          size="small"
          onClick={() => setShowCreateModal(true)}
          style={{ 
            background: '#00ff41', 
            color: '#050505',
            padding: '0.6rem 1.25rem',
            fontWeight: 500,
          }}
        >
          + New Workspace
        </Button>
      </div>

      {isLoading ? (
        <div style={{ color: '#9a9ab5', textAlign: 'center', padding: '2rem' }}>Loading...</div>
      ) : workspaces.length === 0 ? (
        <div style={{ color: '#9a9ab5', textAlign: 'center', padding: '2rem' }}>
          No workspaces found. Create one to get started!
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {workspaces.map((workspace) => (
            <div
              key={workspace.id}
              style={{
                background: 'rgba(0,0,0,0.3)',
                border: selectedWorkspace?.id === workspace.id ? '1px solid rgba(0,255,65,0.5)' : '1px solid rgba(255,255,255,0.1)',
                borderRadius: '12px',
                padding: '1rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '0.75rem' }}>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.25rem' }}>
                    {editingWorkspaceId === workspace.id ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1 }}>
                        <input
                          type="text"
                          value={editWorkspaceName}
                          onChange={(e) => setEditWorkspaceName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              handleSaveWorkspaceName(workspace.id);
                            } else if (e.key === 'Escape') {
                              handleCancelEditWorkspace();
                            }
                          }}
                          autoFocus
                          style={{
                            flex: 1,
                            padding: '0.35rem 0.5rem',
                            background: 'rgba(0,0,0,0.4)',
                            border: '1px solid rgba(0,255,65,0.5)',
                            borderRadius: '6px',
                            color: '#f2f2ff',
                            fontSize: '1rem',
                            fontWeight: 500,
                          }}
                        />
                        <button
                          onClick={() => handleSaveWorkspaceName(workspace.id)}
                          style={{
                            padding: '0.35rem 0.6rem',
                            background: '#00ff41',
                            border: 'none',
                            borderRadius: '6px',
                            color: '#050505',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Save
                        </button>
                        <button
                          onClick={handleCancelEditWorkspace}
                          style={{
                            padding: '0.35rem 0.6rem',
                            background: 'transparent',
                            border: '1px solid rgba(255,255,255,0.2)',
                            borderRadius: '6px',
                            color: '#9a9ab5',
                            fontSize: '0.75rem',
                            cursor: 'pointer',
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <>
                        <h3 style={{ color: '#f2f2ff', fontSize: '1rem', fontWeight: 500, margin: 0 }}>
                          {workspace.name}
                        </h3>
                        {(workspace.role === 'owner' || workspace.role === 'admin') && (
                          <button
                            onClick={() => handleStartEditWorkspace(workspace)}
                            style={{
                              padding: '0.2rem 0.4rem',
                              background: 'transparent',
                              border: 'none',
                              color: '#9a9ab5',
                              fontSize: '0.75rem',
                              cursor: 'pointer',
                              opacity: 0.7,
                            }}
                            title="Edit workspace name"
                          >
                            ✏️
                          </button>
                        )}
                      </>
                    )}
                    <span
                      style={{
                        padding: '0.15rem 0.5rem',
                        borderRadius: '4px',
                        fontSize: '0.7rem',
                        fontWeight: 600,
                        textTransform: 'uppercase',
                        ...getRoleBadgeColor(workspace.role),
                        border: `1px solid ${getRoleBadgeColor(workspace.role).border}`,
                      }}
                    >
                      {workspace.role}
                    </span>
                  </div>
                  <p style={{ color: '#9a9ab5', fontSize: '0.8rem', marginTop: '0.25rem' }}>
                    {workspace.memberCount} member{workspace.memberCount !== 1 ? 's' : ''} · {workspace.prophecyCount} prophecies
                  </p>
                </div>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  {(workspace.role === 'owner' || workspace.role === 'admin') && (
                    <button
                      onClick={() => {
                        setSelectedWorkspace(workspace);
                        setShowInviteModal(true);
                      }}
                      style={{
                        padding: '0.4rem 0.75rem',
                        background: 'transparent',
                        border: '1px solid rgba(0,255,65,0.4)',
                        borderRadius: '6px',
                        color: '#00ff41',
                        fontSize: '0.8rem',
                        cursor: 'pointer',
                      }}
                    >
                      + Invite
                    </button>
                  )}
                  <button
                    onClick={() => {
                      const newSelected = selectedWorkspace?.id === workspace.id ? null : workspace;
                      setSelectedWorkspace(newSelected);
                      if (newSelected && workspace.prophecyCount > 0) {
                        fetchWorkspaceProphecies(newSelected.id);
                      }
                    }}
                    style={{
                      padding: '0.4rem 0.75rem',
                      background: 'transparent',
                      border: '1px solid rgba(255,255,255,0.2)',
                      borderRadius: '6px',
                      color: '#f2f2ff',
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                    }}
                  >
                    {selectedWorkspace?.id === workspace.id ? 'Hide' : 'Manage'}
                  </button>
                </div>
              </div>

              {/* Expanded management panel */}
              {selectedWorkspace?.id === workspace.id && (
                <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: '1px solid rgba(255,255,255,0.1)' }}>
                  {/* Members Section */}
                  <div style={{ marginBottom: '1.5rem' }}>
                    <h4 style={{ color: '#9a9ab5', fontSize: '0.8rem', marginBottom: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Members
                    </h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {workspace.members.map((member) => (
                        <div
                          key={member.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '0.5rem 0.75rem',
                            background: 'rgba(0,0,0,0.2)',
                            borderRadius: '8px',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <span style={{ color: '#f2f2ff', fontSize: '0.9rem' }}>{member.email}</span>
                            <span
                              style={{
                                padding: '0.1rem 0.4rem',
                                borderRadius: '4px',
                                fontSize: '0.65rem',
                                fontWeight: 600,
                                textTransform: 'uppercase',
                                ...getRoleBadgeColor(member.role),
                                border: `1px solid ${getRoleBadgeColor(member.role).border}`,
                              }}
                            >
                              {member.role}
                            </span>
                          </div>
                          {workspace.role === 'owner' && member.role !== 'owner' && (
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                              <select
                                value={member.role}
                                onChange={(e) => handleChangeRole(workspace.id, member.id, e.target.value)}
                                style={{
                                  padding: '0.25rem 0.5rem',
                                  background: 'rgba(0,0,0,0.3)',
                                  border: '1px solid rgba(255,255,255,0.2)',
                                  borderRadius: '4px',
                                  color: '#f2f2ff',
                                  fontSize: '0.75rem',
                                }}
                              >
                                <option value="admin">Admin</option>
                                <option value="member">Member</option>
                                <option value="viewer">Viewer</option>
                              </select>
                              <button
                                onClick={() => handleRemoveMember(workspace.id, member.id, member.email)}
                                style={{
                                  padding: '0.25rem 0.5rem',
                                  background: 'transparent',
                                  border: '1px solid rgba(255,68,68,0.3)',
                                  borderRadius: '4px',
                                  color: '#ff4444',
                                  fontSize: '0.75rem',
                                  cursor: 'pointer',
                                }}
                              >
                                Remove
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Prophecies Section */}
                  {(workspace.role === 'owner' || workspace.role === 'admin' || workspace.role === 'member') && workspace.prophecyCount > 0 && (
                    <div>
                      <h4 style={{ color: '#9a9ab5', fontSize: '0.8rem', marginBottom: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        Prophecies ({workspace.prophecyCount})
                      </h4>
                      {loadingProphecies[workspace.id] ? (
                        <div style={{ color: '#9a9ab5', fontSize: '0.85rem', padding: '1rem', textAlign: 'center' }}>
                          Loading prophecies...
                        </div>
                      ) : workspaceProphecies[workspace.id]?.length === 0 ? (
                        <div style={{ color: '#9a9ab5', fontSize: '0.85rem', padding: '1rem', textAlign: 'center' }}>
                          No prophecies in this workspace
                        </div>
                      ) : workspaceProphecies[workspace.id] ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                          {workspaceProphecies[workspace.id].map((prophecy) => (
                            <div
                              key={prophecy.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '0.75rem',
                                background: 'rgba(0,0,0,0.2)',
                                borderRadius: '8px',
                              }}
                            >
                              <div style={{ flex: 1 }}>
                                <div style={{ color: '#f2f2ff', fontSize: '0.9rem', fontWeight: 500, marginBottom: '0.25rem' }}>
                                  {prophecy.name}
                                </div>
                                {prophecy.description && (
                                  <div style={{ color: '#9a9ab5', fontSize: '0.8rem' }}>
                                    {prophecy.description.substring(0, 60)}{prophecy.description.length > 60 ? '...' : ''}
                                  </div>
                                )}
                              </div>
                              {(workspace.role === 'owner' || workspace.role === 'admin') && workspaces.length > 1 && (
                                <select
                                  value={workspace.id}
                                  onChange={(e) => {
                                    if (e.target.value !== workspace.id) {
                                      handleMoveProphecy(prophecy.id, prophecy.name, workspace.id, e.target.value);
                                    }
                                  }}
                                  disabled={movingProphecyId === prophecy.id}
                                  style={{
                                    padding: '0.4rem 0.6rem',
                                    background: 'rgba(0,0,0,0.3)',
                                    border: '1px solid rgba(255,255,255,0.2)',
                                    borderRadius: '6px',
                                    color: '#f2f2ff',
                                    fontSize: '0.8rem',
                                    cursor: movingProphecyId === prophecy.id ? 'not-allowed' : 'pointer',
                                    opacity: movingProphecyId === prophecy.id ? 0.6 : 1,
                                  }}
                                >
                                  {workspaces.map((w) => (
                                    <option key={w.id} value={w.id}>
                                      {w.id === workspace.id ? `${w.name} (current)` : w.name}
                                    </option>
                                  ))}
                                </select>
                              )}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <button
                          onClick={() => fetchWorkspaceProphecies(workspace.id)}
                          style={{
                            padding: '0.5rem 1rem',
                            background: 'rgba(0,255,65,0.1)',
                            border: '1px solid rgba(0,255,65,0.3)',
                            borderRadius: '6px',
                            color: '#00ff41',
                            fontSize: '0.85rem',
                            cursor: 'pointer',
                          }}
                        >
                          Load Prophecies
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Create Workspace Modal */}
      {showCreateModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
          onClick={() => setShowCreateModal(false)}
        >
          <div
            style={{
              background: '#0a0a10',
              border: '1px solid rgba(0,255,65,0.3)',
              borderRadius: '12px',
              padding: '2rem',
              maxWidth: '400px',
              width: '90%',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ color: '#f2f2ff', margin: '0 0 1.5rem 0', fontSize: '1.25rem' }}>Create Workspace</h3>
            <input
              type="text"
              placeholder="Workspace name..."
              value={newWorkspaceName}
              onChange={(e) => setNewWorkspaceName(e.target.value)}
              style={{
                width: '100%',
                padding: '0.75rem',
                background: 'rgba(0,0,0,0.3)',
                border: '1px solid rgba(255,255,255,0.15)',
                borderRadius: '8px',
                color: '#f2f2ff',
                fontSize: '1rem',
                marginBottom: '1.5rem',
              }}
              onKeyDown={(e) => e.key === 'Enter' && handleCreateWorkspace()}
              autoFocus
            />
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setShowCreateModal(false)}
                style={{
                  padding: '0.6rem 1rem',
                  background: 'transparent',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '8px',
                  color: '#f2f2ff',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleCreateWorkspace}
                disabled={isSubmitting || !newWorkspaceName.trim()}
                style={{
                  padding: '0.6rem 1rem',
                  background: '#00ff41',
                  border: 'none',
                  borderRadius: '8px',
                  color: '#050505',
                  fontWeight: 600,
                  cursor: isSubmitting ? 'not-allowed' : 'pointer',
                  opacity: isSubmitting || !newWorkspaceName.trim() ? 0.7 : 1,
                }}
              >
                {isSubmitting ? 'Creating...' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Invite Member Modal */}
      {showInviteModal && selectedWorkspace && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.8)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
          onClick={() => setShowInviteModal(false)}
        >
          <div
            style={{
              background: '#0a0a10',
              border: '1px solid rgba(0,255,65,0.3)',
              borderRadius: '12px',
              padding: '2rem',
              maxWidth: '400px',
              width: '90%',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ color: '#f2f2ff', margin: '0 0 0.5rem 0', fontSize: '1.25rem' }}>Invite to {selectedWorkspace.name}</h3>
            <p style={{ color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '1.5rem' }}>
              If they don't have an account yet, they'll receive an invitation to create one.
            </p>
            <input
              type="email"
              placeholder="Email address..."
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              style={{
                width: '100%',
                padding: '0.75rem',
                background: 'rgba(0,0,0,0.3)',
                border: '1px solid rgba(255,255,255,0.15)',
                borderRadius: '8px',
                color: '#f2f2ff',
                fontSize: '1rem',
                marginBottom: '1rem',
              }}
              autoFocus
            />
            <div style={{ marginBottom: '1.5rem' }}>
              <label style={{ color: '#9a9ab5', fontSize: '0.85rem', display: 'block', marginBottom: '0.5rem' }}>Role</label>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value)}
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  background: 'rgba(0,0,0,0.3)',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '8px',
                  color: '#f2f2ff',
                  fontSize: '1rem',
                }}
              >
                <option value="member">Member - Can view and edit prophecies</option>
                <option value="admin">Admin - Can manage members and settings</option>
                <option value="viewer">Viewer - Read-only access</option>
              </select>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
              <button
                onClick={() => setShowInviteModal(false)}
                style={{
                  padding: '0.6rem 1rem',
                  background: 'transparent',
                  border: '1px solid rgba(255,255,255,0.15)',
                  borderRadius: '8px',
                  color: '#f2f2ff',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleInviteMember}
                disabled={isSubmitting || !inviteEmail.trim()}
                style={{
                  padding: '0.6rem 1rem',
                  background: '#00ff41',
                  border: 'none',
                  borderRadius: '8px',
                  color: '#050505',
                  fontWeight: 600,
                  cursor: isSubmitting ? 'not-allowed' : 'pointer',
                  opacity: isSubmitting || !inviteEmail.trim() ? 0.7 : 1,
                }}
              >
                {isSubmitting ? 'Inviting...' : 'Send Invite'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ApiKeysSection() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const fetchWorkspaces = async () => {
      try {
        const data = await apiRequest<Workspace[]>('/api/workspaces');
        setWorkspaces(data);
      } catch (error) {
        console.error('Failed to fetch workspaces:', error);
      } finally {
        setIsLoading(false);
      }
    };
    fetchWorkspaces();
  }, []);

  if (isLoading) {
    return (
      <div style={{
        background: 'rgba(31, 41, 55, 0.95)',
        border: '1px solid rgba(0, 255, 65, 0.3)',
        borderRadius: '16px',
        padding: '1.75rem',
        boxShadow: '0 0 20px rgba(0, 255, 65, 0.12)',
      }}>
        <p style={{ color: '#9a9ab5' }}>Loading workspaces...</p>
      </div>
    );
  }

  if (workspaces.length === 0) {
    return null;
  }

  return <ApiKeysManager workspaces={workspaces} />;
}
