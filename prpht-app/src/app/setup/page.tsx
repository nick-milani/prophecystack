'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { toast } from 'react-hot-toast';
import { AuthCard } from '@/components/molecules';

export default function SetupPage() {
  const router = useRouter();
  const { data: session, status } = useSession();
  const [username, setUsername] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [isCheckingUsername, setIsCheckingUsername] = useState(false);
  const [name, setName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [orgNameManuallyEdited, setOrgNameManuallyEdited] = useState(false);
  const [workspaceNameManuallyEdited, setWorkspaceNameManuallyEdited] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [userEmail, setUserEmail] = useState('');

  // Username validation
  const usernameRegex = /^[a-z][a-z0-9_]{2,29}$/;
  const isUsernameValid = username.length >= 3 && username.length <= 30 && usernameRegex.test(username.toLowerCase());
  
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
  
  const handleUsernameChange = (value: string) => {
    const normalized = value.toLowerCase().replace(/\s/g, '_');
    setUsername(normalized);
    setUsernameError('');
  };

  // Initialize defaults from user email/name (only once when session loads)
  useEffect(() => {
    if (session?.user?.email && !userEmail) {
      setUserEmail(session.user.email);
      // Session user type doesn't include name, so use email prefix
      const baseName = (session.user as any).name || session.user.email.split('@')[0];
      if (!name) {
        setName(baseName);
      }
      if (!orgNameManuallyEdited && !orgName) {
        setOrgName(`${baseName}'s Org`);
      }
      if (!workspaceNameManuallyEdited && !workspaceName) {
        setWorkspaceName(`${baseName}'s Workspace`);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session]);

  // Auto-generate org and workspace names based on user's name (unless manually edited)
  const handleNameChange = (newName: string) => {
    setName(newName);
    const baseName = newName.trim() || 'My';
    if (!orgNameManuallyEdited) {
      setOrgName(`${baseName}'s Org`);
    }
    if (!workspaceNameManuallyEdited) {
      setWorkspaceName(`${baseName}'s Workspace`);
    }
  };

  const handleOrgNameChange = (value: string) => {
    setOrgName(value);
    setOrgNameManuallyEdited(true);
  };

  const handleWorkspaceNameChange = (value: string) => {
    setWorkspaceName(value);
    setWorkspaceNameManuallyEdited(true);
  };

  // Check if user needs setup
  useEffect(() => {
    if (status === 'loading') return;
    
    if (status === 'unauthenticated') {
      router.push('/');
      return;
    }

    // Check if user already has org/workspace
    const checkSetupStatus = async () => {
      try {
        const res = await fetch('/api/user/me');
        if (res.ok) {
          const data = await res.json();
          // If user has org and workspace, redirect to dashboard
          if (data.organization && data.workspace && !data.needsSetup) {
            router.push('/dashboard');
            return;
          }
          
          // If user has workspace but no org, pre-fill workspace name
          if (data.workspace && !data.organization) {
            if (!workspaceNameManuallyEdited && !workspaceName) {
              setWorkspaceName(data.workspace.name);
            }
          }
          
          // If user has org but no workspace, pre-fill org name
          if (data.organization && !data.workspace) {
            if (!orgNameManuallyEdited && !orgName) {
              setOrgName(data.organization.name);
            }
          }
          
          // Pre-fill username if user already has one
          if (data.user?.username && !username) {
            setUsername(data.user.username);
          }
          
          if (!data.needsSetup) {
            // User is set up but data structure is different - still redirect
            router.push('/dashboard');
          }
          // If needsSetup is true, stay on this page
        }
      } catch (error) {
        console.error('Error checking setup status:', error);
      }
    };

    if (status === 'authenticated') {
      checkSetupStatus();
    }
  }, [status, router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (username && !isUsernameValid) {
      toast.error('Please enter a valid username');
      return;
    }

    if (usernameError) {
      toast.error(usernameError);
      return;
    }
    
    if (!orgName.trim() || !workspaceName.trim()) {
      toast.error('Please provide both organization and workspace names');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/complete-setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          username: username.toLowerCase().trim() || undefined,
          name: name.trim() || undefined,
          orgName: orgName.trim(),
          workspaceName: workspaceName.trim(),
        }),
      });

      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || 'Failed to complete setup');
      }

      toast.success('Setup complete! Redirecting...');
      // Redirect to dashboard after a brief delay
      setTimeout(() => {
        window.location.href = '/dashboard';
      }, 1000);
    } catch (error) {
      console.error('Setup error:', error);
      toast.error(error instanceof Error ? error.message : 'An error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  if (status === 'loading') {
    return (
      <div
        style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#000000',
          padding: '1rem',
        }}
      >
        <AuthCard>
          <div style={{ textAlign: 'center', padding: '2rem' }}>
            <div style={{ color: '#6b7280' }}>Loading...</div>
          </div>
        </AuthCard>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return null; // Will redirect
  }

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#000000',
        padding: '1rem',
      }}
    >
      <AuthCard>
      <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#f2f2ff' }}>
          Complete Your Setup
        </h2>
        <p style={{ fontSize: '0.875rem', color: '#9a9ab5', marginTop: '0.5rem' }}>
          Let's set up your organization and workspace
        </p>
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem', textAlign: 'left' }}>
        <div>
          <label
            style={{
              display: 'block',
              fontSize: '0.875rem',
              fontWeight: 500,
              color: '#f2f2ff',
              marginBottom: '0.5rem',
            }}
          >
            Username
          </label>
          <div style={{ position: 'relative' }}>
            <span style={{
              position: 'absolute',
              left: '1rem',
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#6b7280',
              fontSize: '0.875rem',
            }}>@</span>
            <input
              type="text"
              value={username}
              onChange={(e) => handleUsernameChange(e.target.value)}
              onBlur={(e) => checkUsernameAvailability(e.target.value)}
              placeholder="username"
              style={{
                width: '100%',
                background: '#1f2937',
                border: usernameError ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.2)',
                borderRadius: '8px',
                padding: '0.75rem 1rem 0.75rem 2rem',
                color: '#f2f2ff',
                fontSize: '0.875rem',
              }}
            />
            {isCheckingUsername && (
              <span style={{ position: 'absolute', right: '1rem', top: '50%', transform: 'translateY(-50%)', color: '#6b7280' }}>
                ...
              </span>
            )}
            {!isCheckingUsername && username && isUsernameValid && !usernameError && (
              <span style={{ position: 'absolute', right: '1rem', top: '50%', transform: 'translateY(-50%)', color: '#00ff41' }}>
                ✓
              </span>
            )}
          </div>
          {usernameError ? (
            <p style={{ fontSize: '0.75rem', color: '#ef4444', marginTop: '0.25rem' }}>{usernameError}</p>
          ) : username && !isUsernameValid ? (
            <p style={{ fontSize: '0.75rem', color: '#6b7280', marginTop: '0.25rem' }}>
              3-30 chars, lowercase letters, numbers, underscores. Must start with a letter.
            </p>
          ) : (
            <p style={{ fontSize: '0.75rem', color: '#6b7280', marginTop: '0.25rem' }}>
              Your unique @username for your profile
            </p>
          )}
        </div>

        <div>
          <label
            style={{
              display: 'block',
              fontSize: '0.875rem',
              fontWeight: 500,
              color: '#f2f2ff',
              marginBottom: '0.5rem',
            }}
          >
            Display Name <span style={{ color: '#6b7280', fontWeight: 400 }}>(optional)</span>
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => handleNameChange(e.target.value)}
            placeholder="Your display name"
            style={{
              width: '100%',
              background: '#1f2937',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              borderRadius: '8px',
              padding: '0.75rem 1rem',
              color: '#f2f2ff',
              fontSize: '0.875rem',
            }}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.875rem',
                fontWeight: 500,
                color: '#f2f2ff',
                marginBottom: '0.5rem',
              }}
            >
              Organization
            </label>
            <input
              type="text"
              value={orgName}
              onChange={(e) => handleOrgNameChange(e.target.value)}
              placeholder="My Org"
              required
              style={{
                width: '100%',
                background: '#1f2937',
                border: `1px solid ${orgNameManuallyEdited ? 'rgba(0, 255, 65, 0.3)' : 'rgba(255, 255, 255, 0.2)'}`,
                borderRadius: '8px',
                padding: '0.75rem 1rem',
                color: '#f2f2ff',
                fontSize: '0.875rem',
              }}
            />
          </div>
          <div>
            <label
              style={{
                display: 'block',
                fontSize: '0.875rem',
                fontWeight: 500,
                color: '#f2f2ff',
                marginBottom: '0.5rem',
              }}
            >
              Workspace
            </label>
            <input
              type="text"
              value={workspaceName}
              onChange={(e) => handleWorkspaceNameChange(e.target.value)}
              placeholder="My Workspace"
              required
              style={{
                width: '100%',
                background: '#1f2937',
                border: `1px solid ${workspaceNameManuallyEdited ? 'rgba(0, 255, 65, 0.3)' : 'rgba(255, 255, 255, 0.2)'}`,
                borderRadius: '8px',
                padding: '0.75rem 1rem',
                color: '#f2f2ff',
                fontSize: '0.875rem',
              }}
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isLoading}
          style={{
            width: '100%',
            background: '#00ff41',
            color: '#050505',
            fontWeight: 600,
            fontSize: '0.9375rem',
            padding: '0.75rem 1rem',
            borderRadius: '8px',
            border: 'none',
            cursor: isLoading ? 'not-allowed' : 'pointer',
            opacity: isLoading ? 0.6 : 1,
            transition: 'opacity 0.2s',
          }}
        >
          {isLoading ? 'Setting up...' : 'Complete Setup'}
        </button>
      </form>
    </AuthCard>
    </div>
  );
}
