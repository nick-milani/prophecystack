'use client';

import { useState, useEffect, Suspense } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { toast } from 'react-hot-toast';
import { AuthCard, GoogleOAuthButton, Divider } from '@/components/molecules';

function SignupForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [username, setUsername] = useState('');
  const [usernameError, setUsernameError] = useState('');
  const [isCheckingUsername, setIsCheckingUsername] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [orgName, setOrgName] = useState('');
  const [workspaceName, setWorkspaceName] = useState('');
  const [orgNameManuallyEdited, setOrgNameManuallyEdited] = useState(false);
  const [workspaceNameManuallyEdited, setWorkspaceNameManuallyEdited] = useState(false);
  const [agreeToTerms, setAgreeToTerms] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [emailFromInvite, setEmailFromInvite] = useState(false);
  const [inviteToken, setInviteToken] = useState<string | null>(null);
  const [signupSuccess, setSignupSuccess] = useState(false);
  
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

  // Pre-populate email from URL if coming from invite link
  useEffect(() => {
    const emailParam = searchParams.get('email');
    const tokenParam = searchParams.get('token');
    const workspaceInviteParam = searchParams.get('invite');
    
    if (emailParam) {
      setEmail(emailParam);
      setEmailFromInvite(true);
    }
    if (tokenParam) {
      setInviteToken(tokenParam);
    }
    // Also check for workspace invitation token
    if (workspaceInviteParam && !tokenParam) {
      setInviteToken(workspaceInviteParam);
    }
  }, [searchParams]);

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

    if (password.length < 8) {
      toast.error('Password must be at least 8 characters');
      return;
    }

    if (password !== confirmPassword) {
      toast.error('Passwords do not match');
      return;
    }

    if (!agreeToTerms) {
      toast.error('Please agree to the Terms of Service and Privacy Policy');
      return;
    }

    setIsLoading(true);

    try {
      // Check if this is a workspace invitation (from URL param)
      const workspaceInviteToken = searchParams.get('invite');
      
      const response = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          email, 
          password,
          username: username.toLowerCase().trim() || undefined,
          name: name.trim() || undefined,
          orgName: orgName.trim() || undefined,
          workspaceName: workspaceName.trim() || undefined,
          token: inviteToken,
          invite: workspaceInviteToken || undefined, // Workspace invitation token
        }),
      });

      const data = await response.json();
      console.log('[Signup] API response:', { ok: response.ok, status: response.status, data });

      if (!response.ok) {
        console.error('[Signup] Account creation failed:', data.error);
        toast.error(data.error || 'Failed to create account');
        return;
      }

      console.log('[Signup] Account created successfully, attempting sign in...');
      
      const result = await signIn('credentials', {
        email,
        password,
        redirect: false,
      });

      console.log('[Signup] signIn result:', result);

      if (result?.error) {
        console.error('[Signup] signIn failed:', result.error);
        toast.error(`Account created but sign in failed: ${result.error}. Please try logging in.`);
        router.push('/');
      } else if (result?.ok) {
        console.log('[Signup] signIn successful, redirecting to dashboard...');
        setSignupSuccess(true);
        toast.success('Account created successfully!');
        // Use window.location for a hard redirect to ensure clean navigation
        window.location.href = '/dashboard';
      } else {
        console.error('[Signup] Unexpected signIn result:', result);
        toast.error('Something went wrong during sign in. Please try logging in.');
        router.push('/');
      }
    } catch (error) {
      console.error('[Signup] Error:', error);
      toast.error('An error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  // Show success message while redirecting
  if (signupSuccess) {
    return (
      <AuthCard>
        <div style={{ textAlign: 'center', padding: '2rem' }}>
          <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>✓</div>
          <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#00ff41', marginBottom: '0.5rem' }}>
            Account Created!
          </h2>
          <p style={{ color: '#9a9ab5' }}>Redirecting to dashboard...</p>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard>
      <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#f2f2ff' }}>
          Create your account
        </h2>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        <GoogleOAuthButton text="Sign up with Google" />

        <Divider />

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
              Email
              {emailFromInvite && (
                <span style={{ color: '#6b7280', fontWeight: 400, marginLeft: '0.5rem' }}>
                  (from invite)
                </span>
              )}
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => !emailFromInvite && setEmail(e.target.value)}
              readOnly={emailFromInvite}
              required
              placeholder="you@example.com"
              style={{
                width: '100%',
                background: emailFromInvite ? '#111827' : '#1f2937',
                border: `1px solid ${emailFromInvite ? 'rgba(0, 255, 65, 0.3)' : 'rgba(255, 255, 255, 0.2)'}`,
                borderRadius: '8px',
                padding: '0.75rem 1rem',
                color: emailFromInvite ? '#00ff41' : '#f2f2ff',
                fontSize: '0.875rem',
                cursor: emailFromInvite ? 'not-allowed' : 'text',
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
              Password
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={8}
              placeholder="••••••••"
              style={{
                width: '100%',
                background: '#1f2937',
                border: password && confirmPassword && password !== confirmPassword ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.2)',
                borderRadius: '8px',
                padding: '0.75rem 1rem',
                color: '#f2f2ff',
                fontSize: '0.875rem',
              }}
            />
            <p style={{ fontSize: '0.75rem', color: '#6b7280', marginTop: '0.25rem' }}>
              At least 8 characters
            </p>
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
              Confirm Password
            </label>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={8}
              placeholder="••••••••"
              style={{
                width: '100%',
                background: '#1f2937',
                border: password && confirmPassword && password !== confirmPassword ? '1px solid #ef4444' : '1px solid rgba(255, 255, 255, 0.2)',
                borderRadius: '8px',
                padding: '0.75rem 1rem',
                color: '#f2f2ff',
                fontSize: '0.875rem',
              }}
            />
            {password && confirmPassword && password !== confirmPassword && (
              <p style={{ fontSize: '0.75rem', color: '#ef4444', marginTop: '0.25rem' }}>
                Passwords do not match
              </p>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'start', gap: '0.5rem', fontSize: '0.875rem' }}>
            <input
              type="checkbox"
              checked={agreeToTerms}
              onChange={(e) => setAgreeToTerms(e.target.checked)}
              style={{ marginTop: '2px', cursor: 'pointer' }}
            />
            <label style={{ color: '#f2f2ff', cursor: 'pointer' }}>
              I agree to the{' '}
              <Link
                href="/terms"
                target="_blank"
                style={{
                  color: '#00ff41',
                  textDecoration: 'underline',
                }}
              >
                Terms of Service
              </Link>
              {' '}and{' '}
              <Link
                href="/privacy"
                target="_blank"
                style={{
                  color: '#00ff41',
                  textDecoration: 'underline',
                }}
              >
                Privacy Policy
              </Link>
            </label>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            style={{
              width: '100%',
              background: '#00ff41',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '0.9375rem',
              padding: '0.75rem 1rem',
              borderRadius: '8px',
              border: 'none',
              cursor: isLoading ? 'not-allowed' : 'pointer',
              opacity: isLoading ? 0.6 : 1,
              transition: 'opacity 0.2s',
              textShadow: '0 1px 2px rgba(0, 0, 0, 0.3)',
            }}
          >
            {isLoading ? 'Creating account...' : 'Create account'}
          </button>
        </form>
      </div>
    </AuthCard>
  );
}

function SignupFormFallback() {
  return (
    <AuthCard>
      <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
        <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#f2f2ff' }}>
          Create your account
        </h2>
      </div>
      <div style={{ display: 'flex', justifyContent: 'center', padding: '2rem' }}>
        <div style={{ color: '#6b7280' }}>Loading...</div>
      </div>
    </AuthCard>
  );
}

export default function SignupPage() {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#000000',
        padding: '2rem',
      }}
    >
      <div style={{ width: '100%', maxWidth: '28rem' }}>
        <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
          <h1
            style={{
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas',
              fontSize: '3rem',
              fontWeight: 700,
              color: '#00ff41',
              marginBottom: '0.5rem',
              lineHeight: '4rem',
              letterSpacing: '0.025em',
            }}
          >
            &gt; ps
          </h1>
        </div>

        <Suspense fallback={<SignupFormFallback />}>
          <SignupForm />
        </Suspense>
      </div>
    </div>
  );
}
