'use client';

import { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import Link from 'next/link';
import { OrganizationSelector } from '@/components/admin/OrganizationSelector';

interface User {
  id: string;
  email: string;
  agentContext?: string;
  emailVerified: boolean;
  isTestAccount: boolean;
  lastSeededAt?: string;
  createdAt: string;
  lastLoginAt?: string;
  passwordHash?: string | null; // null means user hasn't signed up with email/password
  googleId?: string | null; // null means user hasn't signed up with Google OAuth
  deletedAt?: string | null;
}

export default function AdminUsersPage() {
  const [users, setUsers] = useState<User[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [showEditModal, setShowEditModal] = useState<string | null>(null);
  const [editContextText, setEditContextText] = useState('');
  const [seedingUserId, setSeedingUserId] = useState<string | null>(null);
  const [togglingUserId, setTogglingUserId] = useState<string | null>(null);
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);
  const [showDeleted, setShowDeleted] = useState(false);
  const [deletingUserId, setDeletingUserId] = useState<string | null>(null);
  const [restoringUserId, setRestoringUserId] = useState<string | null>(null);
  const [sendingEmailUserId, setSendingEmailUserId] = useState<string | null>(null);
  const [hardDeletingUserId, setHardDeletingUserId] = useState<string | null>(null);
  const [expandedUserId, setExpandedUserId] = useState<string | null>(null);
  const [userDetails, setUserDetails] = useState<Record<string, any>>({});
  const [loadingDetails, setLoadingDetails] = useState<Record<string, boolean>>({});
  const [showCreateWorkspaceModal, setShowCreateWorkspaceModal] = useState<string | null>(null);
  const [newWorkspaceName, setNewWorkspaceName] = useState('');
  const [creatingWorkspace, setCreatingWorkspace] = useState<string | null>(null);
  const [deletingWorkspace, setDeletingWorkspace] = useState<{ userId: string; workspaceId: string } | null>(null);
  const [editingWorkspaceId, setEditingWorkspaceId] = useState<string | null>(null);
  const [editWorkspaceName, setEditWorkspaceName] = useState('');
  const [updatingWorkspace, setUpdatingWorkspace] = useState<string | null>(null);
  const [expandedActivityUserId, setExpandedActivityUserId] = useState<string | null>(null);
  const [userActivity, setUserActivity] = useState<Record<string, any>>({});
  const [loadingActivity, setLoadingActivity] = useState<Record<string, boolean>>({});

  // Load selected org from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem('admin_selected_org_id');
    if (stored) {
      setSelectedOrgId(stored);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [selectedOrgId, showDeleted]);

  const loadUsers = async () => {
    try {
      setIsLoading(true);
      const params = new URLSearchParams();
      if (selectedOrgId) {
        params.append('orgId', selectedOrgId);
      }
      if (showDeleted) {
        params.append('includeDeleted', 'true');
      }
      const url = `/api/admin/users${params.toString() ? `?${params.toString()}` : ''}`;
      const response = await fetch(url);
      if (!response.ok) throw new Error('Failed to load users');
      const data = await response.json();
      setUsers(data);
    } catch (error: any) {
      toast.error(error.message || 'Failed to load users');
    } finally {
      setIsLoading(false);
    }
  };

  const handleUpdateContext = async (userId: string) => {
    try {
      const response = await fetch(`/api/admin/users/${userId}/context`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentContext: editContextText.trim() || null }),
      });
      if (!response.ok) throw new Error('Failed to update context');
      toast.success('User context updated');
      await loadUsers();
      setShowEditModal(null);
      setEditContextText('');
    } catch (error: any) {
      toast.error(error.message || 'Failed to update context');
    }
  };

  const handleSeedData = async (userId: string, isRefresh: boolean = false) => {
    setSeedingUserId(userId);
    try {
      const response = await fetch(`/api/admin/users/${userId}/seed`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh: isRefresh }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Failed to seed data');
      toast.success(
        `${isRefresh ? 'Refreshed' : 'Sent'} seed data: ${data.data?.workspaces || 0} workspace, ${data.data?.prophecies || 0} prophecy, ${data.data?.runs || 0} runs`
      );
      await loadUsers();
    } catch (error: any) {
      toast.error(error.message || 'Failed to seed data');
    } finally {
      setSeedingUserId(null);
    }
  };

  const handleToggleTestAccount = async (userId: string, currentValue: boolean) => {
    setTogglingUserId(userId);
    try {
      const response = await fetch(`/api/admin/users/${userId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isTestAccount: !currentValue }),
      });
      if (!response.ok) throw new Error('Failed to update test account status');
      toast.success(`User ${!currentValue ? 'marked as' : 'unmarked as'} test account`);
      await loadUsers();
    } catch (error: any) {
      toast.error(error.message || 'Failed to update');
    } finally {
      setTogglingUserId(null);
    }
  };

  const handleDeleteUser = async (userId: string, email: string) => {
    if (!confirm(`Are you sure you want to delete ${email}? This will prevent them from logging in, but the account can be restored.`)) {
      return;
    }
    setDeletingUserId(userId);
    try {
      const response = await fetch(`/api/admin/users/${userId}/delete`, {
        method: 'POST',
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to delete user');
      }
      toast.success(`User ${email} has been deleted`);
      await loadUsers();
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete user');
    } finally {
      setDeletingUserId(null);
    }
  };

  const handleRestoreUser = async (userId: string, email: string) => {
    setRestoringUserId(userId);
    try {
      const response = await fetch(`/api/admin/users/${userId}/restore`, {
        method: 'POST',
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to restore user');
      }
      toast.success(`User ${email} has been restored`);
      await loadUsers();
    } catch (error: any) {
      toast.error(error.message || 'Failed to restore user');
    } finally {
      setRestoringUserId(null);
    }
  };

  const handleResendWelcomeEmail = async (userId: string, email: string) => {
    setSendingEmailUserId(userId);
    try {
      const response = await fetch(`/api/admin/users/${userId}/resend-welcome-email`, {
        method: 'POST',
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to send email');
      }
      toast.success(`Welcome email sent to ${email}`);
    } catch (error: any) {
      toast.error(error.message || 'Failed to send email');
    } finally {
      setSendingEmailUserId(null);
    }
  };

  const handleHardDeleteUser = async (email: string) => {
    if (!confirm(`⚠️ PERMANENTLY DELETE user ${email}?\n\nThis will permanently remove the user and ALL related data from the database.\n\nThis action CANNOT be undone!\n\nAre you absolutely sure?`)) {
      return;
    }
    
    const user = users.find(u => u.email === email);
    if (!user) return;
    
    setHardDeletingUserId(user.id);
    try {
      const response = await fetch(`/api/admin/users/hard-delete-by-email`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to hard delete user');
      }
      const data = await response.json();
      toast.success(`User ${email} permanently deleted: ${data.message}`);
      await loadUsers();
      // Clear expanded views if this user was expanded
      if (expandedUserId === user.id) {
        setExpandedUserId(null);
      }
      if (expandedActivityUserId === user.id) {
        setExpandedActivityUserId(null);
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to hard delete user');
    } finally {
      setHardDeletingUserId(null);
    }
  };

  const loadUserDetails = async (userId: string) => {
    if (loadingDetails[userId] || userDetails[userId]) return;

    setLoadingDetails(prev => ({ ...prev, [userId]: true }));
    try {
      const response = await fetch(`/api/admin/users/${userId}/details`);
      if (!response.ok) throw new Error('Failed to load user details');
      const data = await response.json();
      setUserDetails(prev => ({ ...prev, [userId]: data }));
    } catch (error: any) {
      toast.error(error.message || 'Failed to load user details');
    } finally {
      setLoadingDetails(prev => ({ ...prev, [userId]: false }));
    }
  };

  const handleToggleExpand = (userId: string) => {
    if (expandedUserId === userId) {
      setExpandedUserId(null);
    } else {
      setExpandedUserId(userId);
      loadUserDetails(userId);
    }
  };

  const handleCreateWorkspace = async (userId: string) => {
    if (!newWorkspaceName.trim()) {
      toast.error('Workspace name is required');
      return;
    }

    setCreatingWorkspace(userId);
    try {
      const response = await fetch(`/api/admin/users/${userId}/workspaces`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newWorkspaceName.trim() }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to create workspace');
      }
      toast.success('Workspace created');
      setNewWorkspaceName('');
      setShowCreateWorkspaceModal(null);
      await loadUserDetails(userId);
      await loadUsers();
    } catch (error: any) {
      toast.error(error.message || 'Failed to create workspace');
    } finally {
      setCreatingWorkspace(null);
    }
  };

  const handleDeleteWorkspace = async (userId: string, workspaceId: string, workspaceName: string) => {
    if (!confirm(`Delete workspace "${workspaceName}"? This will also delete all prophecies and related data.`)) {
      return;
    }

    setDeletingWorkspace({ userId, workspaceId });
    try {
      const response = await fetch(`/api/admin/users/${userId}/workspaces`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ workspaceId }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to delete workspace');
      }
      toast.success(`Workspace "${workspaceName}" deleted`);
      await loadUserDetails(userId);
      await loadUsers();
    } catch (error: any) {
      toast.error(error.message || 'Failed to delete workspace');
    } finally {
      setDeletingWorkspace(null);
    }
  };

  const handleStartEditWorkspace = (workspaceId: string, currentName: string) => {
    setEditingWorkspaceId(workspaceId);
    setEditWorkspaceName(currentName);
  };

  const handleCancelEditWorkspace = () => {
    setEditingWorkspaceId(null);
    setEditWorkspaceName('');
  };

  const handleUpdateWorkspaceName = async (workspaceId: string, userId: string) => {
    if (!editWorkspaceName.trim()) {
      toast.error('Workspace name cannot be empty');
      return;
    }

    setUpdatingWorkspace(workspaceId);
    try {
      const response = await fetch(`/api/workspaces/${workspaceId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: editWorkspaceName.trim() }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to update workspace name');
      }
      toast.success('Workspace name updated');
      setEditingWorkspaceId(null);
      setEditWorkspaceName('');
      await loadUserDetails(userId);
    } catch (error: any) {
      toast.error(error.message || 'Failed to update workspace name');
    } finally {
      setUpdatingWorkspace(null);
    }
  };

  const loadUserActivity = async (userId: string, email: string) => {
    if (loadingActivity[userId] || userActivity[userId]) return;

    setLoadingActivity(prev => ({ ...prev, [userId]: true }));
    try {
      const response = await fetch('/api/admin/users/check-activity', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || 'Failed to check activity');
      }
      const data = await response.json();
      setUserActivity(prev => ({ ...prev, [userId]: data }));
    } catch (error: any) {
      toast.error(error.message || 'Failed to check activity');
    } finally {
      setLoadingActivity(prev => ({ ...prev, [userId]: false }));
    }
  };

  const handleToggleActivity = (userId: string, email: string) => {
    if (expandedActivityUserId === userId) {
      setExpandedActivityUserId(null);
    } else {
      setExpandedActivityUserId(userId);
      loadUserActivity(userId, email);
    }
  };

  const filteredUsers = users.filter(
    (u) =>
      u.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.agentContext?.toLowerCase().includes(searchQuery.toLowerCase())
  );

  if (isLoading) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: '#9a9ab5' }}>
        Loading...
      </div>
    );
  }

  return (
    <div style={{ 
      padding: '2rem', 
      minHeight: '100%',
      boxSizing: 'border-box',
    }}>
      {/* Breadcrumbs */}
      <nav
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          fontSize: '0.85rem',
          color: '#9a9ab5',
          marginBottom: '1.25rem',
        }}
      >
        <Link
          href="/settings"
          style={{ color: '#9a9ab5', textDecoration: 'none' }}
          onMouseEnter={(e) => (e.currentTarget.style.color = '#f2f2ff')}
          onMouseLeave={(e) => (e.currentTarget.style.color = '#9a9ab5')}
        >
          Settings
        </Link>
        <span style={{ color: '#6b6b80' }}>/</span>
        <span style={{ color: '#f2f2ff' }}>Admin</span>
        <span style={{ color: '#6b6b80' }}>/</span>
        <span style={{ color: '#00ff41', fontWeight: 500 }}>Users</span>
      </nav>

      {/* Admin Nav Tabs */}
      <div
        style={{
          display: 'flex',
          gap: '0.5rem',
          marginBottom: '1.5rem',
          borderBottom: '1px solid rgba(255,255,255,0.1)',
          paddingBottom: '1rem',
        }}
      >
        <Link
          href="/admin/waitlist"
          style={{
            color: '#9a9ab5',
            textDecoration: 'none',
            fontSize: '0.9rem',
            padding: '0.5rem 1rem',
            borderRadius: '8px',
            background: 'transparent',
            transition: 'all 0.15s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
            e.currentTarget.style.color = '#f2f2ff';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent';
            e.currentTarget.style.color = '#9a9ab5';
          }}
        >
          📋 Waitlist
        </Link>
        <span
          style={{
            color: '#00ff41',
            fontSize: '0.9rem',
            padding: '0.5rem 1rem',
            borderRadius: '8px',
            background: 'rgba(0,255,65,0.1)',
            fontWeight: 500,
          }}
        >
          👥 Users
        </span>
        <Link
          href="/admin/triggers"
          style={{
            color: '#9a9ab5',
            textDecoration: 'none',
            fontSize: '0.9rem',
            padding: '0.5rem 1rem',
            borderRadius: '8px',
            background: 'transparent',
            transition: 'all 0.15s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
            e.currentTarget.style.color = '#f2f2ff';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent';
            e.currentTarget.style.color = '#9a9ab5';
          }}
        >
          🎯 Triggers
        </Link>
      </div>

      {/* Organization Selector */}
      <OrganizationSelector 
        selectedOrgId={selectedOrgId} 
        onOrgChange={setSelectedOrgId} 
      />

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
          <h1 style={{ fontSize: '1.8rem', fontWeight: 600, color: '#f2f2ff', margin: 0 }}>
            User Management
          </h1>
          <p style={{ color: '#9a9ab5', marginTop: '0.5rem', fontSize: '0.95rem' }}>
            Manage registered users and their permissions.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '1rem', alignItems: 'center' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={showDeleted}
              onChange={(e) => setShowDeleted(e.target.checked)}
              style={{ cursor: 'pointer' }}
            />
            <span style={{ color: '#9a9ab5', fontSize: '0.9rem' }}>Show deleted</span>
          </label>
          <span style={{ color: '#9a9ab5', fontSize: '0.9rem' }}>{users.length} users</span>
        </div>
      </div>

      {/* Search */}
      <div style={{ marginBottom: '1.5rem' }}>
        <input
          type="text"
          placeholder="Search by email or context..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{
            padding: '0.75rem 1rem',
            background: 'rgba(31, 41, 55, 0.8)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '8px',
            color: '#f2f2ff',
            width: '100%',
            maxWidth: '400px',
          }}
        />
      </div>

      {/* Users Table */}
      <div
        style={{
          background: 'rgba(10,10,16,0.6)',
          border: '1px solid rgba(255,255,255,0.05)',
          borderRadius: '16px',
          overflow: 'hidden',
        }}
      >
        {filteredUsers.length === 0 ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: '#9a9ab5' }}>
            No users found
          </div>
        ) : (
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr
                style={{
                  borderBottom: '1px solid rgba(255,255,255,0.05)',
                  background: 'rgba(5,5,12,0.8)',
                }}
              >
                <th style={{ padding: '1rem', textAlign: 'left', color: '#9a9ab5' }}>
                  Email
                </th>
                <th style={{ padding: '1rem', textAlign: 'left', color: '#9a9ab5' }}>
                  Agent Context
                </th>
                <th style={{ padding: '1rem', textAlign: 'center', color: '#9a9ab5' }}>
                  Test Account
                </th>
                <th style={{ padding: '1rem', textAlign: 'left', color: '#9a9ab5' }}>
                  Joined
                </th>
                <th style={{ padding: '1rem', textAlign: 'right', color: '#9a9ab5' }}>
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.map((user) => (
                <>
                <tr
                  key={user.id}
                  style={{
                    borderBottom: '1px solid rgba(255,255,255,0.05)',
                  }}
                >
                  <td style={{ padding: '1rem', color: '#f2f2ff' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      {user.email}
                      {user.isTestAccount && (
                        <span
                          style={{
                            fontSize: '0.7rem',
                            color: '#a78bfa',
                            background: 'rgba(167, 139, 250, 0.15)',
                            padding: '0.125rem 0.5rem',
                            borderRadius: '4px',
                            fontWeight: 500,
                          }}
                        >
                          TEST
                        </span>
                      )}
                    </div>
                    {!user.passwordHash && !user.googleId && (
                      <span
                        style={{
                          fontSize: '0.75rem',
                          color: '#6366f1',
                          background: 'rgba(99, 102, 241, 0.1)',
                          padding: '0.125rem 0.5rem',
                          borderRadius: '4px',
                          marginLeft: '0.5rem',
                        }}
                        title="User approved but hasn't signed up yet"
                      >
                        pending signup
                      </span>
                    )}
                    {!user.emailVerified && user.passwordHash && (
                      <span
                        style={{
                          fontSize: '0.75rem',
                          color: '#f59e0b',
                          background: 'rgba(245, 158, 11, 0.1)',
                          padding: '0.125rem 0.5rem',
                          borderRadius: '4px',
                          marginLeft: '0.5rem',
                        }}
                      >
                        unverified
                      </span>
                    )}
                    {user.deletedAt && (
                      <span
                        style={{
                          fontSize: '0.75rem',
                          color: '#ef4444',
                          background: 'rgba(239, 68, 68, 0.1)',
                          padding: '0.125rem 0.5rem',
                          borderRadius: '4px',
                          marginLeft: '0.5rem',
                        }}
                      >
                        DELETED
                      </span>
                    )}
                    {user.lastSeededAt && (
                      <div style={{ fontSize: '0.75rem', color: '#6b6b80', marginTop: '0.25rem' }}>
                        Seeded: {new Date(user.lastSeededAt).toLocaleDateString()}
                      </div>
                    )}
                  </td>
                  <td style={{ padding: '1rem', color: '#9a9ab5', maxWidth: '200px' }}>
                    <div
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      title={user.agentContext || 'No context set'}
                    >
                      {user.agentContext || (
                        <span style={{ fontStyle: 'italic', opacity: 0.5 }}>
                          No context
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={{ padding: '1rem', textAlign: 'center' }}>
                    <button
                      onClick={() => handleToggleTestAccount(user.id, user.isTestAccount)}
                      disabled={togglingUserId === user.id}
                      style={{
                        width: '44px',
                        height: '24px',
                        borderRadius: '12px',
                        background: user.isTestAccount ? '#a78bfa' : 'rgba(107, 107, 128, 0.3)',
                        border: 'none',
                        cursor: togglingUserId === user.id ? 'wait' : 'pointer',
                        position: 'relative',
                        transition: 'background 0.2s',
                        opacity: togglingUserId === user.id ? 0.5 : 1,
                      }}
                    >
                      <div
                        style={{
                          width: '18px',
                          height: '18px',
                          borderRadius: '50%',
                          background: '#fff',
                          position: 'absolute',
                          top: '3px',
                          left: user.isTestAccount ? '23px' : '3px',
                          transition: 'left 0.2s',
                        }}
                      />
                    </button>
                  </td>
                  <td style={{ padding: '1rem', color: '#9a9ab5' }}>
                    {new Date(user.createdAt).toLocaleDateString()}
                  </td>
                  <td style={{ padding: '1rem', textAlign: 'right' }}>
                    <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                      {/* Check Activity Button */}
                      <button
                        onClick={() => handleToggleActivity(user.id, user.email)}
                        style={{
                          padding: '0.4rem 0.75rem',
                          background: expandedActivityUserId === user.id 
                            ? 'rgba(139, 92, 246, 0.25)' 
                            : 'rgba(139, 92, 246, 0.15)',
                          color: '#8b5cf6',
                          border: '1px solid rgba(139, 92, 246, 0.3)',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          fontSize: '0.85rem',
                        }}
                        title="Check user activity and status"
                      >
                        {expandedActivityUserId === user.id ? '▼ Activity' : '▶ Activity'}
                      </button>
                      {/* Provision Seed Data Button - Always visible */}
                      <button
                        onClick={() => handleSeedData(user.id, false)}
                        disabled={seedingUserId === user.id}
                        style={{
                          padding: '0.4rem 0.75rem',
                          background: user.lastSeededAt 
                            ? 'rgba(59, 130, 246, 0.1)' 
                            : 'rgba(59, 130, 246, 0.15)',
                          color: '#3b82f6',
                          border: '1px solid rgba(59, 130, 246, 0.3)',
                          borderRadius: '6px',
                          cursor: seedingUserId === user.id ? 'wait' : 'pointer',
                          fontSize: '0.85rem',
                          opacity: seedingUserId === user.id ? 0.5 : 1,
                        }}
                        title={user.lastSeededAt 
                          ? "Provision demo data (will update existing data)" 
                          : "Provision demo data: ACME Corp, Demo Workspace, Gemini + Stripe integrations, 2 prophecies"}
                      >
                        {seedingUserId === user.id 
                          ? '...' 
                          : user.lastSeededAt 
                            ? '🌱 Re-provision' 
                            : '🌱 Provision'}
                      </button>

                      {/* Refresh Seed Button (only for test accounts with existing data) */}
                      {user.isTestAccount && user.lastSeededAt && (
                        <button
                          onClick={() => handleSeedData(user.id, true)}
                          disabled={seedingUserId === user.id}
                          style={{
                            padding: '0.4rem 0.75rem',
                            background: 'rgba(167, 139, 250, 0.15)',
                            color: '#a78bfa',
                            border: '1px solid rgba(167, 139, 250, 0.3)',
                            borderRadius: '6px',
                            cursor: seedingUserId === user.id ? 'wait' : 'pointer',
                            fontSize: '0.85rem',
                            opacity: seedingUserId === user.id ? 0.5 : 1,
                          }}
                          title="Refresh demo data (clears existing and re-seeds)"
                        >
                          {seedingUserId === user.id ? '...' : '🔄 Refresh'}
                        </button>
                      )}

                      {/* Delete/Restore Button */}
                      {user.deletedAt ? (
                        <button
                          onClick={() => handleRestoreUser(user.id, user.email)}
                          disabled={restoringUserId === user.id}
                          style={{
                            padding: '0.4rem 0.75rem',
                            background: 'rgba(16, 185, 129, 0.15)',
                            color: '#10b981',
                            border: '1px solid rgba(16, 185, 129, 0.3)',
                            borderRadius: '6px',
                            cursor: restoringUserId === user.id ? 'wait' : 'pointer',
                            fontSize: '0.85rem',
                            opacity: restoringUserId === user.id ? 0.5 : 1,
                          }}
                          title="Restore deleted account"
                        >
                          {restoringUserId === user.id ? '...' : '♻️ Restore'}
                        </button>
                      ) : (
                        <button
                          onClick={() => handleDeleteUser(user.id, user.email)}
                          disabled={deletingUserId === user.id}
                          style={{
                            padding: '0.4rem 0.75rem',
                            background: 'rgba(239, 68, 68, 0.15)',
                            color: '#ef4444',
                            border: '1px solid rgba(239, 68, 68, 0.3)',
                            borderRadius: '6px',
                            cursor: deletingUserId === user.id ? 'wait' : 'pointer',
                            fontSize: '0.85rem',
                            opacity: deletingUserId === user.id ? 0.5 : 1,
                          }}
                          title="Delete account (soft delete - can be restored)"
                        >
                          {deletingUserId === user.id ? '...' : '🗑️ Delete'}
                        </button>
                      )}

                      {/* Resend Welcome Email Button - only for non-deleted users */}
                      {!user.deletedAt && (
                        <button
                          onClick={() => handleResendWelcomeEmail(user.id, user.email)}
                          disabled={sendingEmailUserId === user.id}
                          style={{
                            padding: '0.4rem 0.75rem',
                            background: 'rgba(59, 130, 246, 0.15)',
                            color: '#3b82f6',
                            border: '1px solid rgba(59, 130, 246, 0.3)',
                            borderRadius: '6px',
                            cursor: sendingEmailUserId === user.id ? 'wait' : 'pointer',
                            fontSize: '0.85rem',
                            opacity: sendingEmailUserId === user.id ? 0.5 : 1,
                          }}
                          title="Resend welcome/access email"
                        >
                          {sendingEmailUserId === user.id ? '...' : '📧 Email'}
                        </button>
                      )}

                      {/* Hard Delete Button - permanently remove from database */}
                      <button
                        onClick={() => handleHardDeleteUser(user.email)}
                        disabled={hardDeletingUserId === user.id}
                        style={{
                          padding: '0.4rem 0.75rem',
                          background: 'rgba(220, 38, 38, 0.15)',
                          color: '#dc2626',
                          border: '1px solid rgba(220, 38, 38, 0.3)',
                          borderRadius: '6px',
                          cursor: hardDeletingUserId === user.id ? 'wait' : 'pointer',
                          fontSize: '0.85rem',
                          opacity: hardDeletingUserId === user.id ? 0.5 : 1,
                          fontWeight: 600,
                        }}
                        title="Permanently delete user from database (cannot be undone)"
                      >
                        {hardDeletingUserId === user.id ? '...' : '💀 Hard Delete'}
                      </button>

                      {/* Edit Context Button */}
                      <button
                        onClick={() => {
                          setEditContextText(user.agentContext || '');
                          setShowEditModal(user.id);
                        }}
                        style={{
                          padding: '0.4rem 0.75rem',
                          background: 'rgba(0, 255, 65, 0.15)',
                          color: '#00ff41',
                          border: '1px solid rgba(0, 255, 65, 0.3)',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          fontSize: '0.85rem',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = 'rgba(0, 255, 65, 0.25)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'rgba(0, 255, 65, 0.15)';
                        }}
                      >
                        ✏️ Context
                      </button>

                      {/* View Details Button */}
                      <button
                        onClick={() => handleToggleExpand(user.id)}
                        style={{
                          padding: '0.4rem 0.75rem',
                          background: expandedUserId === user.id 
                            ? 'rgba(59, 130, 246, 0.25)' 
                            : 'rgba(59, 130, 246, 0.15)',
                          color: '#3b82f6',
                          border: '1px solid rgba(59, 130, 246, 0.3)',
                          borderRadius: '6px',
                          cursor: 'pointer',
                          fontSize: '0.85rem',
                        }}
                        onMouseEnter={(e) => {
                          if (expandedUserId !== user.id) {
                            e.currentTarget.style.background = 'rgba(59, 130, 246, 0.25)';
                          }
                        }}
                        onMouseLeave={(e) => {
                          if (expandedUserId !== user.id) {
                            e.currentTarget.style.background = 'rgba(59, 130, 246, 0.15)';
                          }
                        }}
                      >
                        {expandedUserId === user.id ? '▼ Details' : '▶ Details'}
                      </button>
                    </div>
                    </td>
                  </tr>
                  {/* Expanded User Details Row */}
                  {expandedUserId === user.id && (
                    <tr key={`${user.id}-details`}>
                      <td colSpan={5} style={{ padding: 0, background: 'rgba(5,5,12,0.8)' }}>
                        {loadingDetails[user.id] ? (
                          <div style={{ padding: '2rem', textAlign: 'center', color: '#9a9ab5' }}>
                            Loading user details...
                          </div>
                        ) : userDetails[user.id] ? (
                        <UserDetailsView
                          details={userDetails[user.id]}
                          onCreateWorkspace={() => {
                            setShowCreateWorkspaceModal(user.id);
                            setNewWorkspaceName('');
                          }}
                          onDeleteWorkspace={handleDeleteWorkspace}
                          creatingWorkspace={creatingWorkspace === user.id}
                          deletingWorkspace={deletingWorkspace}
                          userId={user.id}
                          editingWorkspaceId={editingWorkspaceId}
                          editWorkspaceName={editWorkspaceName}
                          onStartEditWorkspace={handleStartEditWorkspace}
                          onCancelEditWorkspace={handleCancelEditWorkspace}
                          onUpdateWorkspaceName={handleUpdateWorkspaceName}
                          updatingWorkspace={updatingWorkspace}
                          onEditWorkspaceNameChange={setEditWorkspaceName}
                        />
                        ) : (
                          <div style={{ padding: '2rem', textAlign: 'center', color: '#9a9ab5' }}>
                            Failed to load details
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                  {/* Expanded User Activity Row */}
                  {expandedActivityUserId === user.id && (
                    <tr key={`${user.id}-activity`}>
                      <td colSpan={5} style={{ padding: 0, background: 'rgba(5,5,12,0.8)' }}>
                        {loadingActivity[user.id] ? (
                          <div style={{ padding: '2rem', textAlign: 'center', color: '#9a9ab5' }}>
                            Loading activity...
                          </div>
                        ) : userActivity[user.id] ? (
                          <UserActivityView activity={userActivity[user.id]} />
                        ) : (
                          <div style={{ padding: '2rem', textAlign: 'center', color: '#9a9ab5' }}>
                            Failed to load activity
                          </div>
                        )}
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Edit Context Modal */}
      {showEditModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
          }}
          onClick={() => {
            setShowEditModal(null);
            setEditContextText('');
          }}
        >
          <div
            style={{
              background: 'rgba(10,10,16,0.95)',
              border: '1px solid rgba(0, 255, 65, 0.3)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '600px',
              width: '90%',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ color: '#f2f2ff', marginBottom: '0.5rem' }}>
              Edit User Context
            </h3>
            <p style={{ color: '#9a9ab5', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
              {users.find((u) => u.id === showEditModal)?.email}
            </p>

            <div style={{ marginBottom: '1.5rem' }}>
              <label
                style={{
                  display: 'block',
                  color: '#f2f2ff',
                  marginBottom: '0.5rem',
                  fontSize: '0.9rem',
                  fontWeight: 500,
                }}
              >
                Agent Context
              </label>
              <p
                style={{
                  color: '#9a9ab5',
                  fontSize: '0.8rem',
                  marginBottom: '0.75rem',
                  lineHeight: '1.4',
                }}
              >
                Background information that helps personalize AI interactions.
                The agent will naturally reference this context when chatting
                with the user.
              </p>
              <textarea
                value={editContextText}
                onChange={(e) => setEditContextText(e.target.value)}
                placeholder="e.g., Born in Romania, worked at Twitter, into crypto. Loves dad jokes."
                style={{
                  width: '100%',
                  minHeight: '150px',
                  padding: '0.75rem',
                  background: 'rgba(31, 41, 55, 0.8)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '8px',
                  color: '#f2f2ff',
                  resize: 'vertical',
                  fontFamily: 'inherit',
                }}
              />
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button
                onClick={() => {
                  setShowEditModal(null);
                  setEditContextText('');
                }}
                style={{
                  padding: '0.5rem 1rem',
                  background: 'rgba(31, 41, 55, 0.8)',
                  color: '#f2f2ff',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={() => handleUpdateContext(showEditModal)}
                style={{
                  padding: '0.5rem 1rem',
                  background: '#00ff41',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                }}
              >
                Save Context
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Create Workspace Modal */}
      {showCreateWorkspaceModal && (
        <div
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0, 0, 0, 0.7)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1001,
          }}
          onClick={() => {
            setShowCreateWorkspaceModal(null);
            setNewWorkspaceName('');
          }}
        >
          <div
            style={{
              background: 'rgba(10,10,16,0.95)',
              border: '1px solid rgba(0, 255, 65, 0.3)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '400px',
              width: '90%',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ color: '#f2f2ff', marginBottom: '1rem' }}>
              Create Workspace
            </h3>
            <input
              type="text"
              placeholder="Workspace name..."
              value={newWorkspaceName}
              onChange={(e) => setNewWorkspaceName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && newWorkspaceName.trim() && !creatingWorkspace) {
                  handleCreateWorkspace(showCreateWorkspaceModal);
                }
              }}
              autoFocus
              style={{
                width: '100%',
                padding: '0.75rem',
                background: 'rgba(31, 41, 55, 0.8)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '8px',
                color: '#f2f2ff',
                fontSize: '1rem',
                marginBottom: '1.5rem',
              }}
            />
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button
                onClick={() => {
                  setShowCreateWorkspaceModal(null);
                  setNewWorkspaceName('');
                }}
                disabled={creatingWorkspace === showCreateWorkspaceModal}
                style={{
                  padding: '0.5rem 1rem',
                  background: 'rgba(31, 41, 55, 0.8)',
                  color: '#f2f2ff',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: creatingWorkspace === showCreateWorkspaceModal ? 'not-allowed' : 'pointer',
                  opacity: creatingWorkspace === showCreateWorkspaceModal ? 0.5 : 1,
                }}
              >
                Cancel
              </button>
              <button
                onClick={() => handleCreateWorkspace(showCreateWorkspaceModal)}
                disabled={creatingWorkspace === showCreateWorkspaceModal || !newWorkspaceName.trim()}
                style={{
                  padding: '0.5rem 1rem',
                  background: '#00ff41',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: creatingWorkspace === showCreateWorkspaceModal || !newWorkspaceName.trim() ? 'not-allowed' : 'pointer',
                  opacity: creatingWorkspace === showCreateWorkspaceModal || !newWorkspaceName.trim() ? 0.5 : 1,
                }}
              >
                {creatingWorkspace === showCreateWorkspaceModal ? 'Creating...' : 'Create'}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

function UserActivityView({ activity }: { activity: any }) {
  return (
    <div style={{ padding: '1.5rem' }}>
      {!activity.exists ? (
        <div>
          <p style={{ color: '#9a9ab5', marginBottom: '1rem' }}>{activity.message}</p>
          {activity.onWaitlist && (
            <div style={{ 
              padding: '1rem', 
              background: 'rgba(139, 92, 246, 0.1)', 
              borderRadius: '8px',
              border: '1px solid rgba(139, 92, 246, 0.3)',
            }}>
              <div style={{ color: '#8b5cf6', fontWeight: 500, marginBottom: '0.5rem' }}>Waitlist Status</div>
              <div style={{ color: '#9a9ab5', fontSize: '0.9rem' }}>
                Status: <span style={{ color: '#f2f2ff' }}>{activity.waitlistStatus}</span>
              </div>
              <div style={{ color: '#9a9ab5', fontSize: '0.9rem', marginTop: '0.25rem' }}>
                Created: {new Date(activity.waitlistCreatedAt).toLocaleString()}
              </div>
              {activity.waitlistApprovedAt && (
                <div style={{ color: '#9a9ab5', fontSize: '0.9rem', marginTop: '0.25rem' }}>
                  Approved: {new Date(activity.waitlistApprovedAt).toLocaleString()}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* User Info */}
          <div style={{ marginBottom: '1.5rem' }}>
            <h4 style={{ color: '#8b5cf6', fontSize: '0.9rem', marginBottom: '0.75rem', textTransform: 'uppercase' }}>
              User Information
            </h4>
            <div style={{ 
              padding: '1rem', 
              background: 'rgba(0,0,0,0.3)', 
              borderRadius: '8px',
            }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem', fontSize: '0.9rem' }}>
                <div>
                  <div style={{ color: '#9a9ab5' }}>Account Created</div>
                  <div style={{ color: '#f2f2ff' }}>{new Date(activity.user.createdAt).toLocaleString()}</div>
                </div>
                <div>
                  <div style={{ color: '#9a9ab5' }}>Has Signed Up</div>
                  <div style={{ color: activity.summary.hasSignedUp ? '#00ff41' : '#f59e0b' }}>
                    {activity.summary.hasSignedUp ? 'Yes' : 'No (pending signup)'}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#9a9ab5' }}>Email Verified</div>
                  <div style={{ color: activity.user.emailVerified ? '#00ff41' : '#f59e0b' }}>
                    {activity.user.emailVerified ? 'Yes' : 'No'}
                  </div>
                </div>
                <div>
                  <div style={{ color: '#9a9ab5' }}>Test Account</div>
                  <div style={{ color: activity.user.isTestAccount ? '#a78bfa' : '#9a9ab5' }}>
                    {activity.user.isTestAccount ? 'Yes' : 'No'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Summary Stats */}
          <div style={{ marginBottom: '1.5rem' }}>
            <h4 style={{ color: '#8b5cf6', fontSize: '0.9rem', marginBottom: '0.75rem', textTransform: 'uppercase' }}>
              Summary
            </h4>
            <div style={{ 
              display: 'grid', 
              gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', 
              gap: '0.75rem',
            }}>
              <div style={{ padding: '0.75rem', background: 'rgba(0,0,0,0.3)', borderRadius: '8px' }}>
                <div style={{ color: '#9a9ab5', fontSize: '0.75rem' }}>Organizations</div>
                <div style={{ color: '#f2f2ff', fontSize: '1.25rem', fontWeight: 600 }}>{activity.summary.organizationCount}</div>
              </div>
              <div style={{ padding: '0.75rem', background: 'rgba(0,0,0,0.3)', borderRadius: '8px' }}>
                <div style={{ color: '#9a9ab5', fontSize: '0.75rem' }}>Workspaces</div>
                <div style={{ color: '#f2f2ff', fontSize: '1.25rem', fontWeight: 600 }}>{activity.summary.workspaceCount}</div>
              </div>
              <div style={{ padding: '0.75rem', background: 'rgba(0,0,0,0.3)', borderRadius: '8px' }}>
                <div style={{ color: '#9a9ab5', fontSize: '0.75rem' }}>Prophecies</div>
                <div style={{ color: '#f2f2ff', fontSize: '1.25rem', fontWeight: 600 }}>{activity.summary.prophecyCount}</div>
              </div>
              <div style={{ padding: '0.75rem', background: 'rgba(0,0,0,0.3)', borderRadius: '8px' }}>
                <div style={{ color: '#9a9ab5', fontSize: '0.75rem' }}>Runs</div>
                <div style={{ color: '#f2f2ff', fontSize: '1.25rem', fontWeight: 600 }}>{activity.summary.runCount}</div>
              </div>
              <div style={{ padding: '0.75rem', background: 'rgba(0,0,0,0.3)', borderRadius: '8px' }}>
                <div style={{ color: '#9a9ab5', fontSize: '0.75rem' }}>Conversations</div>
                <div style={{ color: '#f2f2ff', fontSize: '1.25rem', fontWeight: 600 }}>{activity.summary.conversationCount}</div>
              </div>
            </div>
            <div style={{ marginTop: '0.75rem', color: '#9a9ab5', fontSize: '0.85rem' }}>
              Last Activity: {new Date(activity.summary.lastActivity).toLocaleString()}
            </div>
          </div>

          {/* Recent Runs */}
          {activity.runs && activity.runs.length > 0 && (
            <div style={{ marginBottom: '1.5rem' }}>
              <h4 style={{ color: '#8b5cf6', fontSize: '0.9rem', marginBottom: '0.75rem', textTransform: 'uppercase' }}>
                Recent Runs ({activity.runs.length})
              </h4>
              <div style={{ 
                maxHeight: '200px', 
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}>
                {activity.runs.map((run: any) => (
                  <div key={run.id} style={{ 
                    padding: '0.75rem', 
                    background: 'rgba(0,0,0,0.2)', 
                    borderRadius: '8px',
                    fontSize: '0.85rem',
                  }}>
                    <div style={{ color: '#f2f2ff' }}>{run.prophecyName}</div>
                    <div style={{ color: '#9a9ab5', fontSize: '0.75rem', marginTop: '0.25rem' }}>
                      Status: {run.status} · {new Date(run.startedAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Recent Conversations */}
          {activity.conversations && activity.conversations.length > 0 && (
            <div>
              <h4 style={{ color: '#8b5cf6', fontSize: '0.9rem', marginBottom: '0.75rem', textTransform: 'uppercase' }}>
                Recent Conversations ({activity.conversations.length})
              </h4>
              <div style={{ 
                maxHeight: '200px', 
                overflowY: 'auto',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
              }}>
                {activity.conversations.map((conv: any) => (
                  <div key={conv.id} style={{ 
                    padding: '0.75rem', 
                    background: 'rgba(0,0,0,0.2)', 
                    borderRadius: '8px',
                    fontSize: '0.85rem',
                  }}>
                    <div style={{ color: '#f2f2ff' }}>{conv.title || 'Untitled'}</div>
                    <div style={{ color: '#9a9ab5', fontSize: '0.75rem', marginTop: '0.25rem' }}>
                      {conv.messageCount} messages · Updated: {new Date(conv.updatedAt).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function UserDetailsView({ 
  details, 
  onCreateWorkspace, 
  onDeleteWorkspace,
  creatingWorkspace,
  deletingWorkspace,
  userId,
  editingWorkspaceId,
  editWorkspaceName,
  onStartEditWorkspace,
  onCancelEditWorkspace,
  onUpdateWorkspaceName,
  updatingWorkspace,
  onEditWorkspaceNameChange,
}: { 
  details: any; 
  onCreateWorkspace: () => void;
  onDeleteWorkspace: (userId: string, workspaceId: string, workspaceName: string) => void;
  creatingWorkspace: boolean;
  deletingWorkspace: { userId: string; workspaceId: string } | null;
  userId: string;
  editingWorkspaceId: string | null;
  editWorkspaceName: string;
  onStartEditWorkspace: (workspaceId: string, currentName: string) => void;
  onCancelEditWorkspace: () => void;
  onUpdateWorkspaceName: (workspaceId: string, userId: string) => void;
  updatingWorkspace: string | null;
  onEditWorkspaceNameChange: (value: string) => void;
}) {
  return (
    <div style={{ padding: '1.5rem' }}>
      {/* Stats Summary */}
      <div style={{ 
        display: 'grid', 
        gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', 
        gap: '1rem',
        marginBottom: '2rem',
      }}>
        <div style={{ 
          padding: '1rem', 
          background: 'rgba(0,0,0,0.3)', 
          borderRadius: '8px',
          border: '1px solid rgba(255,255,255,0.05)',
        }}>
          <div style={{ color: '#9a9ab5', fontSize: '0.75rem', marginBottom: '0.25rem' }}>Organizations</div>
          <div style={{ color: '#f2f2ff', fontSize: '1.5rem', fontWeight: 600 }}>{details.stats.organizationCount}</div>
        </div>
        <div style={{ 
          padding: '1rem', 
          background: 'rgba(0,0,0,0.3)', 
          borderRadius: '8px',
          border: '1px solid rgba(255,255,255,0.05)',
        }}>
          <div style={{ color: '#9a9ab5', fontSize: '0.75rem', marginBottom: '0.25rem' }}>Workspaces</div>
          <div style={{ color: '#f2f2ff', fontSize: '1.5rem', fontWeight: 600 }}>{details.stats.workspaceCount}</div>
        </div>
        <div style={{ 
          padding: '1rem', 
          background: 'rgba(0,0,0,0.3)', 
          borderRadius: '8px',
          border: '1px solid rgba(255,255,255,0.05)',
        }}>
          <div style={{ color: '#9a9ab5', fontSize: '0.75rem', marginBottom: '0.25rem' }}>Prophecies</div>
          <div style={{ color: '#f2f2ff', fontSize: '1.5rem', fontWeight: 600 }}>{details.stats.prophecyCount}</div>
        </div>
        <div style={{ 
          padding: '1rem', 
          background: 'rgba(0,0,0,0.3)', 
          borderRadius: '8px',
          border: '1px solid rgba(255,255,255,0.05)',
        }}>
          <div style={{ color: '#9a9ab5', fontSize: '0.75rem', marginBottom: '0.25rem' }}>Total Runs</div>
          <div style={{ color: '#f2f2ff', fontSize: '1.5rem', fontWeight: 600 }}>{details.stats.totalRunCount}</div>
        </div>
      </div>

      {/* Organizations */}
      {details.organizations.length > 0 && (
        <div style={{ marginBottom: '2rem' }}>
          <h4 style={{ color: '#00ff41', fontSize: '0.9rem', marginBottom: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Organizations ({details.organizations.length})
          </h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {details.organizations.map((org: any) => (
              <div
                key={org.id}
                style={{
                  padding: '0.75rem',
                  background: 'rgba(0,0,0,0.2)',
                  borderRadius: '8px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div>
                  <div style={{ color: '#f2f2ff', fontSize: '0.9rem', fontWeight: 500 }}>{org.name}</div>
                  <div style={{ color: '#9a9ab5', fontSize: '0.75rem', marginTop: '0.25rem' }}>
                    {org.workspaceCount} workspace{org.workspaceCount !== 1 ? 's' : ''} · Role: {org.role}
                  </div>
                </div>
                <span style={{ 
                  fontSize: '0.7rem', 
                  color: '#9a9ab5',
                }}>
                  {new Date(org.joinedAt).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Workspaces */}
      <div style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
          <h4 style={{ color: '#00ff41', fontSize: '0.9rem', textTransform: 'uppercase', letterSpacing: '0.05em', margin: 0 }}>
            Workspaces ({details.workspaces.length})
          </h4>
          <button
            onClick={onCreateWorkspace}
            disabled={creatingWorkspace}
            style={{
              padding: '0.4rem 0.75rem',
              background: 'rgba(0, 255, 65, 0.15)',
              color: '#00ff41',
              border: '1px solid rgba(0, 255, 65, 0.3)',
              borderRadius: '6px',
              cursor: creatingWorkspace ? 'not-allowed' : 'pointer',
              fontSize: '0.85rem',
              opacity: creatingWorkspace ? 0.5 : 1,
            }}
          >
            + Create Workspace
          </button>
        </div>
        {details.workspaces.length === 0 ? (
          <div style={{ padding: '1rem', color: '#9a9ab5', textAlign: 'center' }}>
            No workspaces
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            {details.workspaces.map((workspace: any) => (
              <div
                key={workspace.id}
                style={{
                  padding: '0.75rem',
                  background: 'rgba(0,0,0,0.2)',
                  borderRadius: '8px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                }}
              >
                <div style={{ flex: 1 }}>
                  {editingWorkspaceId === workspace.id ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                      <input
                        type="text"
                        value={editWorkspaceName}
                        onChange={(e) => onEditWorkspaceNameChange(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            onUpdateWorkspaceName(workspace.id, userId);
                          } else if (e.key === 'Escape') {
                            onCancelEditWorkspace();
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
                          fontSize: '0.9rem',
                          fontWeight: 500,
                        }}
                      />
                      <button
                        onClick={() => onUpdateWorkspaceName(workspace.id, userId)}
                        disabled={updatingWorkspace === workspace.id}
                        style={{
                          padding: '0.35rem 0.6rem',
                          background: '#00ff41',
                          border: 'none',
                          borderRadius: '6px',
                          color: '#050505',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          cursor: updatingWorkspace === workspace.id ? 'not-allowed' : 'pointer',
                          opacity: updatingWorkspace === workspace.id ? 0.5 : 1,
                        }}
                      >
                        {updatingWorkspace === workspace.id ? '...' : 'Save'}
                      </button>
                      <button
                        onClick={onCancelEditWorkspace}
                        disabled={updatingWorkspace === workspace.id}
                        style={{
                          padding: '0.35rem 0.6rem',
                          background: 'transparent',
                          border: '1px solid rgba(255,255,255,0.2)',
                          borderRadius: '6px',
                          color: '#9a9ab5',
                          fontSize: '0.75rem',
                          cursor: updatingWorkspace === workspace.id ? 'not-allowed' : 'pointer',
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                      <div style={{ color: '#f2f2ff', fontSize: '0.9rem', fontWeight: 500 }}>{workspace.name}</div>
                      <button
                        onClick={() => onStartEditWorkspace(workspace.id, workspace.name)}
                        style={{
                          padding: '0.2rem 0.4rem',
                          background: 'transparent',
                          border: 'none',
                          color: '#9a9ab5',
                          fontSize: '0.7rem',
                          cursor: 'pointer',
                          opacity: 0.7,
                        }}
                        title="Edit workspace name"
                      >
                        ✏️
                      </button>
                    </div>
                  )}
                  <div style={{ color: '#9a9ab5', fontSize: '0.75rem', marginTop: '0.25rem' }}>
                    {workspace.prophecyCount} prophecies · {workspace.memberCount} members · {workspace.environmentCount} environments
                    {workspace.organization && ` · Org: ${workspace.organization.name}`}
                  </div>
                  <div style={{ color: '#6b6b80', fontSize: '0.7rem', marginTop: '0.25rem' }}>
                    Role: {workspace.role} · Created: {new Date(workspace.createdAt).toLocaleDateString()}
                  </div>
                </div>
                {editingWorkspaceId !== workspace.id && (
                  <button
                    onClick={() => onDeleteWorkspace(userId, workspace.id, workspace.name)}
                    disabled={deletingWorkspace?.workspaceId === workspace.id}
                    style={{
                      padding: '0.4rem 0.6rem',
                      background: 'rgba(239, 68, 68, 0.15)',
                      color: '#ef4444',
                      border: '1px solid rgba(239, 68, 68, 0.3)',
                      borderRadius: '6px',
                      cursor: deletingWorkspace?.workspaceId === workspace.id ? 'not-allowed' : 'pointer',
                      fontSize: '0.75rem',
                      opacity: deletingWorkspace?.workspaceId === workspace.id ? 0.5 : 1,
                    }}
                  >
                    {deletingWorkspace?.workspaceId === workspace.id ? '...' : '🗑️ Delete'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Prophecies */}
      {details.prophecies.length > 0 && (
        <div>
          <h4 style={{ color: '#00ff41', fontSize: '0.9rem', marginBottom: '0.75rem', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
            Prophecies ({details.prophecies.length})
          </h4>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '400px', overflowY: 'auto' }}>
            {details.prophecies.map((prophecy: any) => (
              <div
                key={prophecy.id}
                style={{
                  padding: '0.75rem',
                  background: 'rgba(0,0,0,0.2)',
                  borderRadius: '8px',
                }}
              >
                <div style={{ color: '#f2f2ff', fontSize: '0.9rem', fontWeight: 500 }}>{prophecy.name}</div>
                {prophecy.description && (
                  <div style={{ color: '#9a9ab5', fontSize: '0.75rem', marginTop: '0.25rem' }}>
                    {prophecy.description.substring(0, 100)}{prophecy.description.length > 100 ? '...' : ''}
                  </div>
                )}
                <div style={{ color: '#9a9ab5', fontSize: '0.75rem', marginTop: '0.25rem' }}>
                  Workspace: {prophecy.workspaceName} · {prophecy.runCount} runs · Status: {prophecy.status}
                </div>
                <div style={{ color: '#6b6b80', fontSize: '0.7rem', marginTop: '0.25rem' }}>
                  Updated: {new Date(prophecy.updatedAt).toLocaleDateString()}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
