'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

interface Bug {
  id: string;
  title: string;
  description: string;
  status: string;
  autoFix: boolean;
  priority: string;
  fixNotes: string | null;
  fixAttempts: number;
  lastFixAttempt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  fixedAt: Date | null;
  createdBy?: {
    id: string;
    email: string | null;
  } | null;
}

interface BugListProps {
  bugs: Bug[];
}

const PRIORITIES = ['low', 'medium', 'high', 'critical'];
const STATUSES = ['open', 'fixed', 'reopened', 'wontfix'];

const priorityColors: Record<string, { bg: string; text: string }> = {
  low: { bg: 'rgba(0, 255, 65, 0.2)', text: '#00ff41' },
  medium: { bg: 'rgba(255, 186, 10, 0.2)', text: '#ffba0a' },
  high: { bg: 'rgba(255, 152, 0, 0.2)', text: '#ff9800' },
  critical: { bg: 'rgba(239, 68, 68, 0.2)', text: '#ef4444' },
};

const statusColors: Record<string, { bg: string; text: string }> = {
  open: { bg: 'rgba(255, 152, 0, 0.2)', text: '#ff9800' },
  fixed: { bg: 'rgba(0, 255, 65, 0.2)', text: '#00ff41' },
  reopened: { bg: 'rgba(239, 68, 68, 0.2)', text: '#ef4444' },
  wontfix: { bg: 'rgba(154, 154, 181, 0.2)', text: '#9a9ab5' },
};

type SortField = 'createdAt' | 'priority' | 'status' | 'title';
type SortOrder = 'asc' | 'desc';

const priorityOrder: Record<string, number> = { critical: 4, high: 3, medium: 2, low: 1 };
const statusOrder: Record<string, number> = { open: 1, reopened: 2, wontfix: 3, fixed: 4 };

export function BugList({ bugs: initialBugs }: BugListProps) {
  const router = useRouter();
  const [loading, setLoading] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  // Filters - default to showing open bugs
  const [statusFilter, setStatusFilter] = useState<string>('open');
  const [priorityFilter, setPriorityFilter] = useState<string>('all');
  const [autoFixFilter, setAutoFixFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Sorting
  const [sortField, setSortField] = useState<SortField>('priority');
  const [sortOrder, setSortOrder] = useState<SortOrder>('desc');

  // Apply filters
  let filteredBugs = initialBugs.filter((bug) => {
    if (statusFilter !== 'all' && bug.status !== statusFilter) return false;
    if (priorityFilter !== 'all' && bug.priority !== priorityFilter) return false;
    if (autoFixFilter === 'yes' && !bug.autoFix) return false;
    if (autoFixFilter === 'no' && bug.autoFix) return false;
    if (searchQuery && !bug.title.toLowerCase().includes(searchQuery.toLowerCase()) && 
        !bug.description.toLowerCase().includes(searchQuery.toLowerCase())) return false;
    return true;
  });

  // Apply sorting
  filteredBugs = [...filteredBugs].sort((a, b) => {
    let comparison = 0;
    switch (sortField) {
      case 'createdAt':
        comparison = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
        break;
      case 'priority':
        comparison = priorityOrder[a.priority] - priorityOrder[b.priority];
        break;
      case 'status':
        comparison = statusOrder[a.status] - statusOrder[b.status];
        break;
      case 'title':
        comparison = a.title.localeCompare(b.title);
        break;
    }
    return sortOrder === 'asc' ? comparison : -comparison;
  });

  const updateBug = async (id: string, data: Partial<Bug>) => {
    setLoading(id);
    try {
      const res = await fetch(`/api/admin/bugs/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw new Error('Failed to update');
      router.refresh();
    } catch (err) {
      console.error(err);
      alert('Failed to update bug');
    } finally {
      setLoading(null);
    }
  };

  const deleteBug = async (id: string) => {
    if (!confirm('Delete this bug?')) return;
    setLoading(id);
    try {
      const res = await fetch(`/api/admin/bugs/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Failed to delete');
      router.refresh();
    } catch (err) {
      console.error(err);
      alert('Failed to delete bug');
    } finally {
      setLoading(null);
    }
  };

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortOrder('desc');
    }
  };

  const formatDate = (date: Date) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  };

  const SortHeader = ({ field, label }: { field: SortField; label: string }) => (
    <th
      onClick={() => handleSort(field)}
      style={{
        padding: '0.5rem',
        textAlign: 'left',
        fontSize: '0.75rem',
        fontWeight: 500,
        color: '#9a9ab5',
        textTransform: 'uppercase',
        cursor: 'pointer',
        borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.05)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.backgroundColor = 'transparent';
      }}
    >
      {label} {sortField === field && (sortOrder === 'asc' ? '↑' : '↓')}
    </th>
  );

  return (
    <div>
      {/* Compact Filters */}
      <div style={{
        padding: '0.75rem',
        borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
        display: 'flex',
        flexWrap: 'wrap',
        gap: '0.5rem',
        alignItems: 'center',
        fontSize: '0.75rem',
      }}>
        <input
          type="text"
          placeholder="Search..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          style={{
            padding: '0.25rem 0.5rem',
            background: 'rgba(0, 0, 0, 0.3)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '6px',
            color: '#f2f2ff',
            width: '160px',
          }}
        />
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          style={{
            padding: '0.25rem 0.5rem',
            background: 'rgba(0, 0, 0, 0.3)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '6px',
            color: '#f2f2ff',
            cursor: 'pointer',
          }}
        >
          <option value="all">All Status</option>
          {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select
          value={priorityFilter}
          onChange={(e) => setPriorityFilter(e.target.value)}
          style={{
            padding: '0.25rem 0.5rem',
            background: 'rgba(0, 0, 0, 0.3)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '6px',
            color: '#f2f2ff',
            cursor: 'pointer',
          }}
        >
          <option value="all">All Priority</option>
          {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select
          value={autoFixFilter}
          onChange={(e) => setAutoFixFilter(e.target.value)}
          style={{
            padding: '0.25rem 0.5rem',
            background: 'rgba(0, 0, 0, 0.3)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '6px',
            color: '#f2f2ff',
            cursor: 'pointer',
          }}
        >
          <option value="all">Auto-Fix: Any</option>
          <option value="yes">Auto-Fix: Yes</option>
          <option value="no">Auto-Fix: No</option>
        </select>
        <span style={{ color: '#9a9ab5', marginLeft: 'auto' }}>
          {filteredBugs.length}/{initialBugs.length}
        </span>
      </div>

      {/* Table */}
      {filteredBugs.length === 0 ? (
        <div style={{ padding: '2rem', textAlign: 'center', color: '#9a9ab5' }}>
          No bugs match filters 🎉
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', fontSize: '0.875rem' }}>
            <thead style={{ background: 'rgba(0, 0, 0, 0.2)' }}>
              <tr>
                <SortHeader field="status" label="Status" />
                <SortHeader field="priority" label="Pri" />
                <th style={{
                  padding: '0.5rem',
                  textAlign: 'left',
                  fontSize: '0.75rem',
                  fontWeight: 500,
                  color: '#9a9ab5',
                  textTransform: 'uppercase',
                  borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                }}>🤖</th>
                <SortHeader field="title" label="Title" />
                <th style={{
                  padding: '0.5rem',
                  textAlign: 'left',
                  fontSize: '0.75rem',
                  fontWeight: 500,
                  color: '#9a9ab5',
                  textTransform: 'uppercase',
                  borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                }}>Description</th>
                <SortHeader field="createdAt" label="Date" />
                <th style={{
                  padding: '0.5rem',
                  textAlign: 'left',
                  fontSize: '0.75rem',
                  fontWeight: 500,
                  color: '#9a9ab5',
                  textTransform: 'uppercase',
                  borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                }}>Actions</th>
              </tr>
            </thead>
            <tbody style={{ borderTop: '1px solid rgba(255, 255, 255, 0.05)' }}>
              {filteredBugs.map((bug) => (
                <>
                  <tr
                    key={bug.id}
                    style={{
                      opacity: loading === bug.id ? 0.5 : 1,
                      borderBottom: '1px solid rgba(255, 255, 255, 0.05)',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.02)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = 'transparent';
                    }}
                  >
                    {/* Status */}
                    <td style={{ padding: '0.375rem 0.5rem' }}>
                      <select
                        value={bug.status}
                        onChange={(e) => updateBug(bug.id, { 
                          status: e.target.value,
                          ...(e.target.value === 'fixed' ? { fixedAt: new Date() } : {})
                        })}
                        disabled={loading === bug.id}
                        style={{
                          padding: '0.25rem 0.375rem',
                          fontSize: '0.75rem',
                          borderRadius: '4px',
                          border: 'none',
                          cursor: loading === bug.id ? 'not-allowed' : 'pointer',
                          background: statusColors[bug.status].bg,
                          color: statusColors[bug.status].text,
                          fontWeight: 500,
                        }}
                      >
                        {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </td>
                    {/* Priority */}
                    <td style={{ padding: '0.375rem 0.5rem' }}>
                      <select
                        value={bug.priority}
                        onChange={(e) => updateBug(bug.id, { priority: e.target.value })}
                        disabled={loading === bug.id}
                        style={{
                          padding: '0.25rem 0.375rem',
                          fontSize: '0.75rem',
                          borderRadius: '4px',
                          border: 'none',
                          cursor: loading === bug.id ? 'not-allowed' : 'pointer',
                          background: priorityColors[bug.priority].bg,
                          color: priorityColors[bug.priority].text,
                          fontWeight: 500,
                        }}
                      >
                        {PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                      </select>
                    </td>
                    {/* Auto-Fix (display only) */}
                    <td style={{ padding: '0.375rem 0.5rem', textAlign: 'center', fontSize: '0.75rem' }}>
                      {bug.autoFix ? '🤖' : ''}
                    </td>
                    {/* Title - clickable to expand */}
                    <td style={{ padding: '0.375rem 0.5rem' }}>
                      <span
                        onClick={() => setExpandedId(expandedId === bug.id ? null : bug.id)}
                        style={{
                          cursor: 'pointer',
                          color: '#00ff41',
                          marginRight: '0.25rem',
                          fontSize: '0.75rem',
                        }}
                      >
                        {expandedId === bug.id ? '▼' : '▶'}{' '}
                      </span>
                      <input
                        type="text"
                        defaultValue={bug.title}
                        onBlur={(e) => {
                          e.target.style.borderColor = 'transparent';
                          if (e.target.value !== bug.title) {
                            updateBug(bug.id, { title: e.target.value });
                          }
                        }}
                        disabled={loading === bug.id}
                        style={{
                          width: 'calc(100% - 20px)',
                          padding: '0.125rem 0.25rem',
                          fontSize: '0.875rem',
                          background: 'transparent',
                          border: '1px solid transparent',
                          borderRadius: '4px',
                          color: '#f2f2ff',
                          cursor: loading === bug.id ? 'not-allowed' : 'text',
                        }}
                        onFocus={(e) => {
                          e.target.style.borderColor = 'rgba(0, 255, 65, 0.3)';
                        }}
                      />
                    </td>
                    {/* Description - clickable to expand */}
                    <td
                      style={{
                        padding: '0.375rem 0.5rem',
                        maxWidth: '300px',
                        cursor: 'pointer',
                      }}
                      onClick={() => setExpandedId(expandedId === bug.id ? null : bug.id)}
                    >
                      <span style={{ color: '#9a9ab5', fontSize: '0.75rem', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {bug.description.length > 60 ? bug.description.substring(0, 60) + '...' : bug.description}
                      </span>
                    </td>
                    {/* Date */}
                    <td style={{ padding: '0.375rem 0.5rem', fontSize: '0.75rem', color: '#9a9ab5', whiteSpace: 'nowrap' }}>
                      {formatDate(bug.createdAt)}
                    </td>
                    {/* Actions */}
                    <td style={{ padding: '0.375rem 0.5rem' }}>
                      <button
                        onClick={() => deleteBug(bug.id)}
                        disabled={loading === bug.id}
                        style={{
                          color: '#ef4444',
                          cursor: loading === bug.id ? 'not-allowed' : 'pointer',
                          fontSize: '0.75rem',
                          background: 'transparent',
                          border: 'none',
                        }}
                        onMouseEnter={(e) => {
                          if (!loading) e.currentTarget.style.color = '#dc2626';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.color = '#ef4444';
                        }}
                        title="Delete"
                      >
                        🗑
                      </button>
                    </td>
                  </tr>
                  {/* Expanded detail row */}
                  {expandedId === bug.id && (
                    <tr key={`${bug.id}-detail`} style={{ background: 'rgba(0, 0, 0, 0.2)' }}>
                      <td colSpan={7} style={{ padding: '1rem' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                          <div>
                            <label style={{ fontSize: '0.75rem', fontWeight: 500, color: '#9a9ab5', display: 'block', marginBottom: '0.25rem' }}>
                              Description (editable):
                            </label>
                            <textarea
                              defaultValue={bug.description}
                              onBlur={(e) => {
                                if (e.target.value !== bug.description) {
                                  updateBug(bug.id, { description: e.target.value });
                                }
                              }}
                              disabled={loading === bug.id}
                              rows={3}
                              style={{
                                width: '100%',
                                padding: '0.5rem',
                                fontSize: '0.875rem',
                                background: 'rgba(0, 0, 0, 0.3)',
                                border: '1px solid rgba(255, 255, 255, 0.1)',
                                borderRadius: '6px',
                                color: '#f2f2ff',
                                resize: 'vertical',
                              }}
                            />
                          </div>
                          <div>
                            <label style={{ fontSize: '0.75rem', fontWeight: 500, color: '#9a9ab5', display: 'block', marginBottom: '0.25rem' }}>
                              Fix Notes (editable):
                            </label>
                            <textarea
                              defaultValue={bug.fixNotes || ''}
                              onBlur={(e) => {
                                if (e.target.value !== (bug.fixNotes || '')) {
                                  updateBug(bug.id, { fixNotes: e.target.value || null });
                                }
                              }}
                              disabled={loading === bug.id}
                              rows={2}
                              placeholder="Add notes about the fix..."
                              style={{
                                width: '100%',
                                padding: '0.5rem',
                                fontSize: '0.875rem',
                                background: 'rgba(0, 0, 0, 0.3)',
                                border: '1px solid rgba(255, 255, 255, 0.1)',
                                borderRadius: '6px',
                                color: '#f2f2ff',
                                resize: 'vertical',
                              }}
                            />
                          </div>
                          <div style={{ display: 'flex', gap: '0.5rem', paddingTop: '0.5rem' }}>
                            <button
                              onClick={() => updateBug(bug.id, { autoFix: !bug.autoFix })}
                              disabled={loading === bug.id}
                              style={{
                                padding: '0.25rem 0.5rem',
                                fontSize: '0.75rem',
                                background: bug.autoFix ? 'rgba(239, 68, 68, 0.2)' : 'rgba(0, 255, 65, 0.2)',
                                color: bug.autoFix ? '#ef4444' : '#00ff41',
                                border: `1px solid ${bug.autoFix ? 'rgba(239, 68, 68, 0.4)' : 'rgba(0, 255, 65, 0.4)'}`,
                                borderRadius: '6px',
                                cursor: loading === bug.id ? 'not-allowed' : 'pointer',
                                fontWeight: 500,
                              }}
                            >
                              {bug.autoFix ? '🤖 Disable Auto-Fix' : '🤖 Enable Auto-Fix'}
                            </button>
                          </div>
                          {bug.createdBy && (
                            <div style={{ fontSize: '0.75rem', color: '#9a9ab5', marginTop: '0.25rem' }}>
                              Created by: {bug.createdBy.email}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                </>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

