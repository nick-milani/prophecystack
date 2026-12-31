'use client';

import { useEffect, useState } from 'react';
import { toast } from 'react-hot-toast';
import Link from 'next/link';
import { OrganizationSelector } from '@/components/admin/OrganizationSelector';

interface WaitlistEntry {
  id: string;
  email: string;
  status: string;
  notes?: string;
  createdAt: string;
  approvedAt?: string;
  hasPasswordHash?: boolean;
  hasGoogleId?: boolean;
  hasSignedUp?: boolean;
}

interface WaitlistStats {
  total: number;
  pending: number;
  approved: number;
  rejected: number;
  today: number;
  thisWeek: number;
}

export default function AdminWaitlistPage() {
  const [entries, setEntries] = useState<WaitlistEntry[]>([]);
  const [allEntries, setAllEntries] = useState<WaitlistEntry[]>([]);
  const [stats, setStats] = useState<WaitlistStats | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [filter, setFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>('pending');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [showNotesModal, setShowNotesModal] = useState<string | null>(null);
  const [notesText, setNotesText] = useState('');
  const [showApproveModal, setShowApproveModal] = useState<string | null>(null);
  const [agentContextText, setAgentContextText] = useState('');
  const [showEditNotesModal, setShowEditNotesModal] = useState<string | null>(null);
  const [editNotesText, setEditNotesText] = useState('');
  const [showAddEntryModal, setShowAddEntryModal] = useState(false);
  const [addEntryEmail, setAddEntryEmail] = useState('');
  const [addEntryNotes, setAddEntryNotes] = useState('');
  const [addEntryApproveImmediately, setAddEntryApproveImmediately] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [sortBy, setSortBy] = useState<'date' | 'email'>('date');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
  const itemsPerPage = 20;
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);

  // Load selected org from localStorage on mount
  useEffect(() => {
    const stored = localStorage.getItem('admin_selected_org_id');
    if (stored) {
      setSelectedOrgId(stored);
    }
  }, []);

  useEffect(() => {
    loadAllEntries();
    loadStats();
  }, []);

  useEffect(() => {
    filterEntries();
  }, [filter, searchQuery, allEntries, sortBy, sortOrder]);

  const loadAllEntries = async () => {
    try {
      const [pending, approved, rejected] = await Promise.all([
        fetch('/api/waitlist?status=pending').then((r) => r.json()),
        fetch('/api/waitlist?status=approved').then((r) => r.json()),
        fetch('/api/waitlist?status=rejected').then((r) => r.json()),
      ]);

      const all = [...pending, ...approved, ...rejected];
      setAllEntries(all);
      filterEntries(all);
    } catch (error: any) {
      toast.error(error.message || 'Failed to load entries');
    } finally {
      setIsLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const [pending, approved, rejected] = await Promise.all([
        fetch('/api/waitlist?status=pending').then((r) => r.json()),
        fetch('/api/waitlist?status=approved').then((r) => r.json()),
        fetch('/api/waitlist?status=rejected').then((r) => r.json()),
      ]);

      const all = [...pending, ...approved, ...rejected];
      const now = new Date();
      const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const weekAgo = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);

      setStats({
        total: all.length,
        pending: pending.length,
        approved: approved.length,
        rejected: rejected.length,
        today: all.filter((e: WaitlistEntry) => new Date(e.createdAt) >= today).length,
        thisWeek: all.filter((e: WaitlistEntry) => new Date(e.createdAt) >= weekAgo).length,
      });
    } catch (error) {
      console.error('Failed to load stats:', error);
    }
  };

  const filterEntries = (entriesToFilter = allEntries) => {
    let filtered = [...entriesToFilter];

    // Apply status filter
    if (filter !== 'all') {
      filtered = filtered.filter((e) => e.status === filter);
    }

    // Apply search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (e) =>
          e.email.toLowerCase().includes(query) ||
          e.notes?.toLowerCase().includes(query)
      );
    }

    // Sort
    filtered.sort((a, b) => {
      let comparison = 0;
      if (sortBy === 'date') {
        comparison =
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      } else {
        comparison = a.email.localeCompare(b.email);
      }
      return sortOrder === 'asc' ? comparison : -comparison;
    });

    setEntries(filtered);
    setCurrentPage(1); // Reset to first page when filtering
  };

  const handleApprove = async (id: string, email: string, agentContext?: string, resendEmail?: boolean) => {
    try {
      const response = await fetch(`/api/waitlist/${id}/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentContext: agentContext || undefined, resendEmail }),
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to approve');
      }
      const data = await response.json();
      if (resendEmail) {
        toast.success(`Email resent to ${email}`);
      } else {
        toast.success(`Approved ${email}. Email notification sent.`);
      }
      setShowApproveModal(null);
      setAgentContextText('');
      await loadAllEntries();
      await loadStats();
    } catch (error: any) {
      toast.error(error.message || 'Failed to approve');
    }
  };

  const handleResendEmail = async (id: string, email: string) => {
    try {
      const response = await fetch(`/api/waitlist/${id}/resend-email`, {
        method: 'POST',
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to resend email');
      }
      toast.success(`Email resent to ${email}`);
      await loadAllEntries();
    } catch (error: any) {
      toast.error(error.message || 'Failed to resend email');
    }
  };

  const handleAddEntry = async () => {
    if (!addEntryEmail.trim()) {
      toast.error('Email is required');
      return;
    }

    try {
      const response = await fetch('/api/waitlist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: addEntryEmail.trim(),
          notes: addEntryNotes.trim() || undefined,
          agentContext: addEntryNotes.trim() || undefined, // Use notes as agentContext
          approveImmediately: addEntryApproveImmediately,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || 'Failed to add entry');
      }

      const data = await response.json();
      toast.success(data.message || 'Entry added successfully');
      
      // Reset form
      setAddEntryEmail('');
      setAddEntryNotes('');
      setAddEntryApproveImmediately(false);
      setShowAddEntryModal(false);
      
      await loadAllEntries();
      await loadStats();
    } catch (error: any) {
      toast.error(error.message || 'Failed to add entry');
    }
  };

  const handleReject = async (id: string, reason?: string) => {
    try {
      const response = await fetch(`/api/waitlist/${id}/reject`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      if (!response.ok) throw new Error('Failed to reject');
      toast.success('Rejected entry');
      await loadAllEntries();
      await loadStats();
      setShowNotesModal(null);
      setNotesText('');
    } catch (error: any) {
      toast.error(error.message || 'Failed to reject');
    }
  };

  const handleUpdateNotes = async (id: string) => {
    try {
      const response = await fetch(`/api/waitlist/${id}/notes`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: editNotesText.trim() || null }),
      });
      if (!response.ok) throw new Error('Failed to update notes');
      toast.success('Notes updated');
      await loadAllEntries();
      setShowEditNotesModal(null);
      setEditNotesText('');
    } catch (error: any) {
      toast.error(error.message || 'Failed to update notes');
    }
  };

  const handleBulkApprove = async () => {
    if (selectedIds.size === 0) {
      toast.error('No entries selected');
      return;
    }

    try {
      await Promise.all(
        Array.from(selectedIds).map((id) =>
          fetch(`/api/waitlist/${id}/approve`, { method: 'POST' })
        )
      );
      toast.success(`Approved ${selectedIds.size} entries`);
      setSelectedIds(new Set());
      await loadAllEntries();
      await loadStats();
    } catch (error: any) {
      toast.error('Failed to approve entries');
    }
  };

  const handleBulkReject = async () => {
    if (selectedIds.size === 0) {
      toast.error('No entries selected');
      return;
    }

    if (!confirm(`Reject ${selectedIds.size} entries?`)) {
      return;
    }

    try {
      await Promise.all(
        Array.from(selectedIds).map((id) =>
          fetch(`/api/waitlist/${id}/reject`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ reason: 'Bulk rejection' }),
          })
        )
      );
      toast.success(`Rejected ${selectedIds.size} entries`);
      setSelectedIds(new Set());
      await loadAllEntries();
      await loadStats();
    } catch (error: any) {
      toast.error('Failed to reject entries');
    }
  };

  const handleExport = () => {
    const csv = [
      ['Email', 'Status', 'Joined', 'Approved', 'Notes'].join(','),
      ...entries.map((e) =>
        [
          e.email,
          e.status,
          new Date(e.createdAt).toLocaleDateString(),
          e.approvedAt ? new Date(e.approvedAt).toLocaleDateString() : '',
          e.notes?.replace(/"/g, '""') || '',
        ].join(',')
      ),
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `waitlist-${filter}-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const toggleSelect = (id: string) => {
    const newSelected = new Set(selectedIds);
    if (newSelected.has(id)) {
      newSelected.delete(id);
    } else {
      newSelected.add(id);
    }
    setSelectedIds(newSelected);
  };

  const toggleSelectAll = () => {
    const currentPageEntries = paginatedEntries.map((e) => e.id);
    const allSelected = currentPageEntries.every((id) => selectedIds.has(id));
    const newSelected = new Set(selectedIds);
    if (allSelected) {
      currentPageEntries.forEach((id) => newSelected.delete(id));
    } else {
      currentPageEntries.forEach((id) => newSelected.add(id));
    }
    setSelectedIds(newSelected);
  };

  // Pagination
  const totalPages = Math.ceil(entries.length / itemsPerPage);
  const paginatedEntries = entries.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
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
        <span style={{ color: '#00bfff', fontWeight: 500 }}>Waitlist</span>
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
        <span
          style={{
            color: '#00bfff',
            fontSize: '0.9rem',
            padding: '0.5rem 1rem',
            borderRadius: '8px',
            background: 'rgba(0,191,255,0.1)',
            fontWeight: 500,
          }}
        >
          📋 Waitlist
        </span>
        <Link
          href="/admin/users"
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
          👥 Users
        </Link>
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
          alignItems: 'flex-start',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <h1 style={{ fontSize: '1.8rem', fontWeight: 600, color: '#f2f2ff', margin: 0 }}>
            Waitlist Management
          </h1>
          <p style={{ color: '#9a9ab5', marginTop: '0.5rem', fontSize: '0.95rem' }}>
            Review and approve users waiting to access the platform.
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem' }}>
          <button
            onClick={() => setShowAddEntryModal(true)}
            style={{
              padding: '0.5rem 1rem',
              background: 'rgba(0,255,65,0.15)',
              color: '#00ff41',
              border: '1px solid rgba(0,255,65,0.3)',
              borderRadius: '8px',
              cursor: 'pointer',
              fontWeight: 500,
            }}
          >
            + Add Entry
          </button>
          <button
            onClick={handleExport}
            style={{
              padding: '0.5rem 1rem',
              background: 'rgba(31, 41, 55, 0.8)',
              color: '#f2f2ff',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '8px',
              cursor: 'pointer',
            }}
          >
            Export CSV
          </button>
        </div>
      </div>

      {/* Statistics Cards */}
      {stats && (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
            gap: '1rem',
            marginBottom: '2rem',
          }}
        >
          <StatCard label="Total" value={stats.total} color="#9a9ab5" />
          <StatCard label="Pending" value={stats.pending} color="#f59e0b" />
          <StatCard label="Approved" value={stats.approved} color="#10b981" />
          <StatCard label="Rejected" value={stats.rejected} color="#ef4444" />
          <StatCard label="Today" value={stats.today} color="#6366f1" />
          <StatCard label="This Week" value={stats.thisWeek} color="#8b5cf6" />
        </div>
      )}

      {/* Filters and Search */}
      <div
        style={{
          display: 'flex',
          gap: '1rem',
          marginBottom: '1.5rem',
          flexWrap: 'wrap',
          alignItems: 'center',
        }}
      >
        <div style={{ display: 'flex', gap: '0.5rem', flex: 1 }}>
          {(['all', 'pending', 'approved', 'rejected'] as const).map((status) => (
            <button
              key={status}
              onClick={() => setFilter(status)}
              style={{
                padding: '0.5rem 1rem',
                background: filter === status ? '#00ff41' : 'rgba(31, 41, 55, 0.8)',
                color: filter === status ? '#050505' : '#f2f2ff',
                border: 'none',
                borderRadius: '8px',
                cursor: 'pointer',
                textTransform: 'capitalize',
                fontWeight: filter === status ? 600 : 400,
              }}
            >
              {status}
            </button>
          ))}
        </div>
        <input
          type="text"
          placeholder="Search by email or notes..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{
            padding: '0.5rem 1rem',
            background: 'rgba(31, 41, 55, 0.8)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '8px',
            color: '#f2f2ff',
            minWidth: '250px',
          }}
        />
        <select
          value={`${sortBy}-${sortOrder}`}
          onChange={(e) => {
            const [by, order] = e.target.value.split('-');
            setSortBy(by as 'date' | 'email');
            setSortOrder(order as 'asc' | 'desc');
          }}
          style={{
            padding: '0.5rem 1rem',
            background: 'rgba(31, 41, 55, 0.8)',
            border: '1px solid rgba(255,255,255,0.1)',
            borderRadius: '8px',
            color: '#f2f2ff',
          }}
        >
          <option value="date-desc">Newest First</option>
          <option value="date-asc">Oldest First</option>
          <option value="email-asc">Email A-Z</option>
          <option value="email-desc">Email Z-A</option>
        </select>
      </div>

      {/* Bulk Actions */}
      {selectedIds.size > 0 && (
        <div
          style={{
            padding: '1rem',
            background: 'rgba(0, 255, 65, 0.1)',
            border: '1px solid rgba(0, 255, 65, 0.3)',
            borderRadius: '8px',
            marginBottom: '1rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span style={{ color: '#f2f2ff' }}>
            {selectedIds.size} selected
          </span>
          <div style={{ display: 'flex', gap: '0.5rem' }}>
            <button
              onClick={handleBulkApprove}
              style={{
                padding: '0.5rem 1rem',
                background: '#10b981',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
              }}
            >
              Approve Selected
            </button>
            <button
              onClick={handleBulkReject}
              style={{
                padding: '0.5rem 1rem',
                background: '#ef4444',
                color: '#fff',
                border: 'none',
                borderRadius: '6px',
                cursor: 'pointer',
              }}
            >
              Reject Selected
            </button>
          </div>
        </div>
      )}

      {/* Entries Table */}
      <div
        style={{
          background: 'rgba(10,10,16,0.6)',
          border: '1px solid rgba(255,255,255,0.05)',
          borderRadius: '16px',
          overflow: 'hidden',
        }}
      >
        {paginatedEntries.length === 0 ? (
          <div style={{ padding: '3rem', textAlign: 'center', color: '#9a9ab5' }}>
            No entries found
          </div>
        ) : (
          <>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr
                  style={{
                    borderBottom: '1px solid rgba(255,255,255,0.05)',
                    background: 'rgba(5,5,12,0.8)',
                  }}
                >
                  <th style={{ padding: '1rem', width: '40px' }}>
                    <input
                      type="checkbox"
                      checked={
                        paginatedEntries.length > 0 &&
                        paginatedEntries.every((e) => selectedIds.has(e.id))
                      }
                      onChange={toggleSelectAll}
                    />
                  </th>
                  <th style={{ padding: '1rem', textAlign: 'left', color: '#9a9ab5' }}>
                    Email
                  </th>
                  <th style={{ padding: '1rem', textAlign: 'left', color: '#9a9ab5' }}>
                    Status
                  </th>
                  <th style={{ padding: '1rem', textAlign: 'left', color: '#9a9ab5' }}>
                    Joined
                  </th>
                  {filter === 'approved' && (
                    <th style={{ padding: '1rem', textAlign: 'left', color: '#9a9ab5' }}>
                      Approved
                    </th>
                  )}
                  <th style={{ padding: '1rem', textAlign: 'left', color: '#9a9ab5' }}>
                    Notes
                  </th>
                  <th style={{ padding: '1rem', textAlign: 'right', color: '#9a9ab5' }}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {paginatedEntries.map((entry) => (
                  <tr
                    key={entry.id}
                    style={{
                      borderBottom: '1px solid rgba(255,255,255,0.05)',
                      background: selectedIds.has(entry.id)
                        ? 'rgba(0, 255, 65, 0.1)'
                        : 'transparent',
                    }}
                  >
                    <td style={{ padding: '1rem' }}>
                      <input
                        type="checkbox"
                        checked={selectedIds.has(entry.id)}
                        onChange={() => toggleSelect(entry.id)}
                      />
                    </td>
                    <td style={{ padding: '1rem', color: '#f2f2ff' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                        {entry.email}
                        {entry.status === 'approved' && (
                          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.25rem' }}>
                            {entry.hasSignedUp ? (
                              <span
                                style={{
                                  fontSize: '0.7rem',
                                  color: '#10b981',
                                  background: 'rgba(16, 185, 129, 0.1)',
                                  padding: '0.125rem 0.5rem',
                                  borderRadius: '4px',
                                  fontWeight: 500,
                                }}
                                title={entry.hasGoogleId ? 'Signed up via Google OAuth' : 'Signed up with email/password'}
                              >
                                ✅ Signed up
                              </span>
                            ) : (
                              <span
                                style={{
                                  fontSize: '0.7rem',
                                  color: '#6366f1',
                                  background: 'rgba(99, 102, 241, 0.1)',
                                  padding: '0.125rem 0.5rem',
                                  borderRadius: '4px',
                                  fontWeight: 500,
                                }}
                                title="Approved but hasn't signed up yet"
                              >
                                ⏳ Pending signup
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '1rem' }}>
                      <span
                        style={{
                          padding: '0.25rem 0.75rem',
                          borderRadius: '12px',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          background:
                            entry.status === 'approved'
                              ? 'rgba(16, 185, 129, 0.2)'
                              : entry.status === 'rejected'
                              ? 'rgba(239, 68, 68, 0.2)'
                              : 'rgba(245, 158, 11, 0.2)',
                          color:
                            entry.status === 'approved'
                              ? '#10b981'
                              : entry.status === 'rejected'
                              ? '#ef4444'
                              : '#f59e0b',
                        }}
                      >
                        {entry.status}
                      </span>
                    </td>
                    <td style={{ padding: '1rem', color: '#9a9ab5' }}>
                      {new Date(entry.createdAt).toLocaleDateString()}
                    </td>
                    {filter === 'approved' && (
                      <td style={{ padding: '1rem', color: '#9a9ab5' }}>
                        {entry.approvedAt
                          ? new Date(entry.approvedAt).toLocaleDateString()
                          : '-'}
                      </td>
                    )}
                    <td style={{ padding: '1rem', color: '#9a9ab5', maxWidth: '200px' }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.5rem',
                        }}
                      >
                        <div
                          style={{
                            flex: 1,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={entry.notes}
                        >
                          {entry.notes || '-'}
                        </div>
                        <button
                          onClick={() => {
                            // Extract notes without agentContext for editing
                            let notesWithoutContext = '';
                            if (entry.notes) {
                              // Remove agentContext marker and content (can be at end or standalone)
                              notesWithoutContext = entry.notes
                                .replace(/\n\n\[Agent Context\]:\s*.+$/s, '')
                                .replace(/^\[Agent Context\]:\s*.+$/s, '')
                                .trim();
                            }
                            setEditNotesText(notesWithoutContext);
                            setShowEditNotesModal(entry.id);
                          }}
                          style={{
                            padding: '0.25rem 0.5rem',
                            background: 'rgba(31, 41, 55, 0.8)',
                            color: '#9a9ab5',
                            border: '1px solid rgba(255,255,255,0.1)',
                            borderRadius: '4px',
                            cursor: 'pointer',
                            fontSize: '0.75rem',
                            flexShrink: 0,
                          }}
                          title="Edit notes"
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'rgba(0, 255, 65, 0.2)';
                            e.currentTarget.style.color = '#00ff41';
                            e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.4)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'rgba(31, 41, 55, 0.8)';
                            e.currentTarget.style.color = '#9a9ab5';
                            e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
                          }}
                        >
                          ✏️
                        </button>
                      </div>
                    </td>
                    <td
                      style={{
                        padding: '1rem',
                        textAlign: 'right',
                        display: 'flex',
                        gap: '0.5rem',
                        justifyContent: 'flex-end',
                      }}
                    >
                      {filter === 'pending' && (
                        <>
                          <button
                            onClick={() => {
                              setShowApproveModal(entry.id);
                              setAgentContextText('');
                            }}
                            style={{
                              padding: '0.5rem 1rem',
                              background: '#10b981',
                              color: '#fff',
                              border: 'none',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              fontSize: '0.9rem',
                            }}
                          >
                            Approve
                          </button>
                          <button
                            onClick={() => {
                              setShowNotesModal(entry.id);
                              setNotesText(entry.notes || '');
                            }}
                            style={{
                              padding: '0.5rem 1rem',
                              background: '#ef4444',
                              color: '#fff',
                              border: 'none',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              fontSize: '0.9rem',
                            }}
                          >
                            Reject
                          </button>
                        </>
                      )}
                      {filter === 'approved' && (
                          <button
                            onClick={() => handleResendEmail(entry.id, entry.email)}
                            style={{
                              padding: '0.5rem 1rem',
                            background: '#3b82f6',
                            color: '#fff',
                            border: 'none',
                              borderRadius: '6px',
                              cursor: 'pointer',
                              fontSize: '0.9rem',
                            }}
                          title="Resend approval email"
                          >
                          📧 Resend Email
                          </button>
                      )}
                      {filter === 'rejected' && (
                        <button
                          onClick={() => {
                            setShowApproveModal(entry.id);
                            setAgentContextText('');
                          }}
                          style={{
                            padding: '0.5rem 1rem',
                            background: '#10b981',
                            color: '#fff',
                            border: 'none',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontSize: '0.9rem',
                          }}
                        >
                          Re-approve
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Pagination */}
            {totalPages > 1 && (
              <div
                style={{
                  padding: '1rem',
                  display: 'flex',
                  justifyContent: 'center',
                  gap: '0.5rem',
                  borderTop: '1px solid rgba(255,255,255,0.05)',
                }}
              >
                <button
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  style={{
                    padding: '0.5rem 1rem',
                    background: currentPage === 1 ? 'rgba(31, 41, 55, 0.4)' : 'rgba(31, 41, 55, 0.8)',
                    color: '#f2f2ff',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: currentPage === 1 ? 'not-allowed' : 'pointer',
                  }}
                >
                  Previous
                </button>
                <span style={{ padding: '0.5rem 1rem', color: '#9a9ab5' }}>
                  Page {currentPage} of {totalPages}
                </span>
                <button
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  style={{
                    padding: '0.5rem 1rem',
                    background:
                      currentPage === totalPages ? 'rgba(31, 41, 55, 0.4)' : 'rgba(31, 41, 55, 0.8)',
                    color: '#f2f2ff',
                    border: 'none',
                    borderRadius: '6px',
                    cursor: currentPage === totalPages ? 'not-allowed' : 'pointer',
                  }}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Rejection Notes Modal */}
      {showNotesModal && (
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
            setShowNotesModal(null);
            setNotesText('');
          }}
        >
          <div
            style={{
              background: 'rgba(10,10,16,0.95)',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '16px',
              padding: '2rem',
              maxWidth: '500px',
              width: '90%',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ color: '#f2f2ff', marginBottom: '1rem' }}>
              Reject Entry
            </h3>
            <p style={{ color: '#9a9ab5', marginBottom: '1rem', fontSize: '0.9rem' }}>
              Add a reason for rejection (optional):
            </p>
            <textarea
              value={notesText}
              onChange={(e) => setNotesText(e.target.value)}
              placeholder="Reason for rejection..."
              style={{
                width: '100%',
                minHeight: '100px',
                padding: '0.75rem',
                background: 'rgba(31, 41, 55, 0.8)',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '8px',
                color: '#f2f2ff',
                marginBottom: '1rem',
                resize: 'vertical',
              }}
            />
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button
                onClick={() => {
                  setShowNotesModal(null);
                  setNotesText('');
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
                onClick={() => handleReject(showNotesModal, notesText)}
                style={{
                  padding: '0.5rem 1rem',
                  background: '#ef4444',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                }}
              >
                Reject
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Approval Modal with Agent Context */}
      {showApproveModal && (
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
            setShowApproveModal(null);
            setAgentContextText('');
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
              {allEntries.find((e) => e.id === showApproveModal)?.status === 'approved' 
                ? 'Re-approve Waitlist Entry' 
                : 'Approve Waitlist Entry'}
            </h3>
            <p style={{ color: '#9a9ab5', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
              {allEntries.find((e) => e.id === showApproveModal)?.email}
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
                User Context / Notes (Optional)
              </label>
              <p
                style={{
                  color: '#9a9ab5',
                  fontSize: '0.8rem',
                  marginBottom: '0.75rem',
                  lineHeight: '1.4',
                }}
              >
                Add background information about this user that will help personalize AI interactions.
                Example: "Born in Romania, worked at Twitter, into crypto"
              </p>
              <textarea
                value={agentContextText}
                onChange={(e) => setAgentContextText(e.target.value)}
                placeholder="e.g., Born in Romania, worked at Twitter, into crypto..."
                style={{
                  width: '100%',
                  minHeight: '120px',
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
                  setShowApproveModal(null);
                  setAgentContextText('');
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
                onClick={() => {
                  const entry = allEntries.find((e) => e.id === showApproveModal);
                  if (entry) {
                    handleApprove(
                      showApproveModal, 
                      entry.email, 
                      agentContextText.trim() || undefined,
                      entry.status === 'approved' // resendEmail flag for already approved entries
                    );
                  }
                }}
                style={{
                  padding: '0.5rem 1rem',
                  background: '#10b981',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                }}
              >
                {allEntries.find((e) => e.id === showApproveModal)?.status === 'approved' 
                  ? 'Re-approve & Resend Email' 
                  : 'Approve'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Notes Modal */}
      {showEditNotesModal && (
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
            setShowEditNotesModal(null);
            setEditNotesText('');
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
              Edit Notes
            </h3>
            <p style={{ color: '#9a9ab5', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
              {allEntries.find((e) => e.id === showEditNotesModal)?.email}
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
                Notes
              </label>
              <p
                style={{
                  color: '#9a9ab5',
                  fontSize: '0.8rem',
                  marginBottom: '0.75rem',
                  lineHeight: '1.4',
                }}
              >
                General notes about this waitlist entry. User context/background is managed separately during approval.
              </p>
              <textarea
                value={editNotesText}
                onChange={(e) => setEditNotesText(e.target.value)}
                placeholder="Add notes about this entry..."
                style={{
                  width: '100%',
                  minHeight: '120px',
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
                  setShowEditNotesModal(null);
                  setEditNotesText('');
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
                onClick={() => handleUpdateNotes(showEditNotesModal)}
                style={{
                  padding: '0.5rem 1rem',
                  background: '#00ff41',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                }}
              >
                Save Notes
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Add Entry Modal */}
      {showAddEntryModal && (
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
            setShowAddEntryModal(false);
            setAddEntryEmail('');
            setAddEntryNotes('');
            setAddEntryApproveImmediately(false);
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
            <h3 style={{ color: '#f2f2ff', marginBottom: '1rem' }}>
              Add Waitlist Entry
            </h3>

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
                Email *
              </label>
              <input
                type="email"
                value={addEntryEmail}
                onChange={(e) => setAddEntryEmail(e.target.value)}
                placeholder="user@example.com"
                style={{
                  width: '100%',
                  padding: '0.75rem',
                  background: 'rgba(31, 41, 55, 0.8)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '8px',
                  color: '#f2f2ff',
                  fontFamily: 'inherit',
                }}
              />
            </div>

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
                Notes / Agent Context (Optional)
              </label>
              <p
                style={{
                  color: '#9a9ab5',
                  fontSize: '0.8rem',
                  marginBottom: '0.75rem',
                  lineHeight: '1.4',
                }}
              >
                General notes about this user. If you want this to personalize AI interactions, add it here—it will be used for AI context when the user signs up.
              </p>
              <textarea
                value={addEntryNotes}
                onChange={(e) => setAddEntryNotes(e.target.value)}
                placeholder="e.g., Born in Romania, worked at Twitter, into crypto. VIP customer referred by John."
                style={{
                  width: '100%',
                  minHeight: '100px',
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

            <div style={{ marginBottom: '1.5rem' }}>
              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  color: '#f2f2ff',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={addEntryApproveImmediately}
                  onChange={(e) => setAddEntryApproveImmediately(e.target.checked)}
                  style={{
                    width: '18px',
                    height: '18px',
                    cursor: 'pointer',
                  }}
                />
                <span style={{ fontSize: '0.9rem' }}>
                  Approve immediately and send email
                </span>
              </label>
            </div>

            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
              <button
                onClick={() => {
                  setShowAddEntryModal(false);
                  setAddEntryEmail('');
                  setAddEntryNotes('');
                  setAddEntryApproveImmediately(false);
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
                onClick={handleAddEntry}
                style={{
                  padding: '0.5rem 1rem',
                  background: '#10b981',
                  color: '#fff',
                  border: 'none',
                  borderRadius: '6px',
                  cursor: 'pointer',
                }}
              >
                Add Entry
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: string;
}) {
  return (
    <div
      style={{
        background: 'rgba(10,10,16,0.6)',
        border: '1px solid rgba(255,255,255,0.05)',
        borderRadius: '12px',
        padding: '1.5rem',
      }}
    >
      <div style={{ color: '#9a9ab5', fontSize: '0.875rem', marginBottom: '0.5rem' }}>
        {label}
      </div>
      <div style={{ color, fontSize: '2rem', fontWeight: 700 }}>{value}</div>
    </div>
  );
}
