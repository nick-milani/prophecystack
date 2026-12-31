'use client';

import { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { useNavigationStore, useAgentStore, useWorkspaceStore } from '@/lib/store';
import { Prophecy } from '@/lib/types/prophecy';

// Extended type for list view
interface ProphecyListItem extends Prophecy {
  deletedAt?: string | null;
  deployedEnvironments?: number;
}

export default function PropheciesPage() {
  const { setCurrentView, setBreadcrumbs } = useNavigationStore();
  const { setMode } = useAgentStore();
  const { currentWorkspace } = useWorkspaceStore();
  const [prophecies, setProphecies] = useState<ProphecyListItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showTrash, setShowTrash] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const fetchProphecies = async (deleted = false) => {
    try {
      const params = new URLSearchParams();
      if (deleted) params.set('deleted', 'true');
      // Add timestamp to bypass any caching
      params.set('_t', Date.now().toString());
      const response = await fetch(`/api/prophecies?${params}`, {
        cache: 'no-store',
      });
      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.error || `Failed to fetch (${response.status})`);
      }
      const data = await response.json();
      setProphecies(data);
    } catch (error) {
      console.error('Failed to load prophecies:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to load prophecies');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    setCurrentView('prophecies');
    setBreadcrumbs([{ label: 'Prophecies' }]);
    fetchProphecies(showTrash);
  }, [setCurrentView, setBreadcrumbs, showTrash]);

  // Refetch when page becomes visible (user returns from another tab/page)
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        fetchProphecies(showTrash);
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange);
  }, [showTrash]);

  // Filter prophecies by current workspace
  const filteredProphecies = useMemo(() => {
    if (!currentWorkspace) return prophecies;
    return prophecies.filter((p) => p.workspaceId === currentWorkspace.id);
  }, [prophecies, currentWorkspace]);

  const handleCreateProphecy = () => {
    setMode('agent');
  };

  const handleDelete = async (prophecyId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (deleteConfirm !== prophecyId) {
      setDeleteConfirm(prophecyId);
      return;
    }

    try {
      const response = await fetch(`/api/prophecies/${prophecyId}`, {
        method: 'DELETE',
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to delete');
      }
      
      toast.success('Prophecy moved to trash');
      setProphecies((prev) => prev.filter((p) => p.id !== prophecyId));
      setDeleteConfirm(null);
    } catch (error) {
      console.error('Delete failed:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to delete');
    }
  };

  const handleRestore = async (prophecyId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    
    try {
      const response = await fetch(`/api/prophecies/${prophecyId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'restore' }),
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to restore');
      }
      
      toast.success('Prophecy restored');
      setProphecies((prev) => prev.filter((p) => p.id !== prophecyId));
    } catch (error) {
      console.error('Restore failed:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to restore');
    }
  };

  const handlePermanentDelete = async (prophecyId: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    
    if (deleteConfirm !== prophecyId) {
      setDeleteConfirm(prophecyId);
      return;
    }

    try {
      const response = await fetch(`/api/prophecies/${prophecyId}?hard=true`, {
        method: 'DELETE',
      });
      
      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to delete');
      }
      
      toast.success('Prophecy permanently deleted');
      setProphecies((prev) => prev.filter((p) => p.id !== prophecyId));
      setDeleteConfirm(null);
    } catch (error) {
      console.error('Delete failed:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to delete');
    }
  };

  if (isLoading) {
    return (
      <div className="h-[calc(100vh-4rem)] flex items-center justify-center">
        <div className="text-text-secondary">Loading...</div>
      </div>
    );
  }

  return (
    <div
      style={{
        padding: '2rem',
        minHeight: '100%',
        boxSizing: 'border-box',
      }}
    >
      {/* Hero Section */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'start',
          marginBottom: '1.5rem',
        }}
      >
        <div>
          <p
            style={{
              fontSize: '0.8rem',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: showTrash ? '#ff4d6d' : '#9a9ab5',
              marginBottom: '0.5rem',
            }}
          >
            {showTrash ? 'Trash' : 'Prophecies'}
          </p>
          <h2
            style={{
              fontSize: '1.5rem',
              fontWeight: 600,
              color: '#f2f2ff',
              marginTop: '0.25rem',
            }}
          >
            {showTrash 
              ? 'Deleted Prophecies' 
              : currentWorkspace 
                ? `Prophecies in ${currentWorkspace.name}`
                : 'Your prophecies'}
          </h2>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem' }}>
          {!showTrash && (
            <Link
              href="/templates"
              style={{
                background: 'rgba(255,255,255,0.05)',
                color: '#9a9ab5',
                padding: '0.65rem 1rem',
                borderRadius: '10px',
                border: '1px solid rgba(255,255,255,0.1)',
                fontSize: '0.9rem',
                fontWeight: 500,
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                textDecoration: 'none',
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
              📋 Templates
            </Link>
          )}
          <button
            onClick={() => {
              setShowTrash(!showTrash);
              setDeleteConfirm(null);
              setIsLoading(true);
            }}
            style={{
              background: showTrash ? 'rgba(255,77,109,0.15)' : 'rgba(255,255,255,0.05)',
              color: showTrash ? '#ff4d6d' : '#9a9ab5',
              padding: '0.65rem 1rem',
              borderRadius: '10px',
              border: showTrash ? '1px solid rgba(255,77,109,0.3)' : '1px solid rgba(255,255,255,0.1)',
              fontSize: '0.9rem',
              fontWeight: 500,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            🗑️ {showTrash ? 'Back to List' : 'Trash'}
          </button>
          {!showTrash && (
            <button
              onClick={handleCreateProphecy}
              style={{
                background: '#00ff41',
                color: '#050505',
                padding: '0.65rem 1.5rem',
                borderRadius: '10px',
                border: 'none',
                fontSize: '0.9rem',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                boxShadow: '0 2px 8px rgba(0,255,65,0.3)',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = '#39ff14';
                e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,255,65,0.4)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = '#00ff41';
                e.currentTarget.style.boxShadow = '0 2px 8px rgba(0,255,65,0.3)';
              }}
            >
              + New Prophecy
            </button>
          )}
        </div>
      </div>

      {/* Count */}
      <div
        style={{
          color: '#6b6b80',
          fontSize: '0.85rem',
          marginBottom: '1rem',
        }}
      >
        {filteredProphecies.length} {filteredProphecies.length === 1 ? 'prophecy' : 'prophecies'}
        {showTrash && ' in trash'}
      </div>

      {/* Prophecy Cards Grid */}
      {filteredProphecies.length > 0 ? (
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))',
            gap: '1rem',
          }}
        >
          {filteredProphecies.map((prophecy) => (
            <Link
              key={prophecy.id}
              href={`/prophecies/${prophecy.id}`}
              style={{
                textDecoration: 'none',
                color: 'inherit',
              }}
            >
              <article
                style={{
                  border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '14px',
                  padding: '1.25rem',
                  background: 'rgba(10,10,16,0.95)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                  transition: 'all 0.2s ease',
                  cursor: 'pointer',
                  height: '100%',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = '#00ff41';
                  e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,255,65,0.2)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              >
                {/* Header with name and status */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
                  <h4
                    style={{
                      fontSize: '1.1rem',
                      fontWeight: 600,
                      color: '#f2f2ff',
                      flex: 1,
                    }}
                  >
                    {prophecy.name}
                  </h4>
                  {/* Status badge with toggle */}
                  <button
                    onClick={async (e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const newStatus = prophecy.status === 'active' ? 'paused' : 'active';
                      try {
                        const response = await fetch(`/api/prophecies/${prophecy.id}/status`, {
                          method: 'PATCH',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({ status: newStatus }),
                        });
                        if (!response.ok) {
                          const error = await response.json();
                          throw new Error(error.error || 'Failed to update status');
                        }
                        // Update local state
                        setProphecies(prev => prev.map(p => 
                          p.id === prophecy.id ? { ...p, status: newStatus } : p
                        ));
                        toast.success(`Prophecy ${newStatus === 'active' ? 'resumed' : 'paused'}`);
                      } catch (error) {
                        console.error('Status update failed:', error);
                        toast.error(error instanceof Error ? error.message : 'Failed to update status');
                      }
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      padding: '0.25rem 0.6rem',
                      borderRadius: '6px',
                      fontSize: '0.75rem',
                      fontWeight: 500,
                      border: 'none',
                      cursor: 'pointer',
                      transition: 'all 0.15s ease',
                      background: prophecy.status === 'active' 
                        ? 'rgba(0,247,160,0.15)' 
                        : prophecy.status === 'paused'
                          ? 'rgba(255,186,10,0.15)'
                          : prophecy.status === 'error'
                            ? 'rgba(255,68,68,0.15)'
                            : 'rgba(154,154,181,0.15)',
                      color: prophecy.status === 'active' 
                        ? '#00f7a0' 
                        : prophecy.status === 'paused'
                          ? '#ffba0a'
                          : prophecy.status === 'error'
                            ? '#ff4444'
                            : '#9a9ab5',
                    }}
                    title={prophecy.status === 'active' ? 'Click to pause' : prophecy.status === 'paused' ? 'Click to resume' : prophecy.status}
                  >
                    <span style={{ fontSize: '0.65rem' }}>
                      {prophecy.status === 'active' ? '●' : prophecy.status === 'paused' ? '⏸' : prophecy.status === 'error' ? '!' : '○'}
                    </span>
                    <span style={{ textTransform: 'capitalize' }}>{prophecy.status}</span>
                  </button>
                </div>
                {prophecy.description && (
                  <p
                    style={{
                      fontSize: '0.85rem',
                      color: '#9a9ab5',
                      lineHeight: 1.5,
                    }}
                  >
                    {prophecy.description}
                  </p>
                )}
                
                {/* Tags */}
                {prophecy.tags && prophecy.tags.length > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      flexWrap: 'wrap',
                      gap: '0.5rem',
                    }}
                  >
                    {prophecy.tags.map((tag) => (
                      <span
                        key={tag}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          padding: '0.2rem 0.6rem',
                          borderRadius: '999px',
                          fontSize: '0.75rem',
                          background: 'rgba(255,255,255,0.05)',
                          color: '#9a9ab5',
                        }}
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}

                {/* Actions footer */}
                <div 
                  style={{ 
                    marginTop: 'auto', 
                    paddingTop: '0.5rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    color: '#9a9ab5',
                    fontSize: '0.85rem',
                  }}
                >
                  {showTrash ? (
                    // Trash view actions
                    <div style={{ display: 'flex', gap: '0.5rem', width: '100%' }}>
                      <button
                        onClick={(e) => handleRestore(prophecy.id, e)}
                        style={{
                          flex: 1,
                          padding: '0.5rem',
                          borderRadius: '6px',
                          fontSize: '0.8rem',
                          fontWeight: 500,
                          cursor: 'pointer',
                          background: 'rgba(0,255,65,0.1)',
                          border: '1px solid rgba(0,255,65,0.3)',
                          color: '#00ff41',
                        }}
                      >
                        ↩ Restore
                      </button>
                      <button
                        onClick={(e) => handlePermanentDelete(prophecy.id, e)}
                        style={{
                          flex: 1,
                          padding: '0.5rem',
                          borderRadius: '6px',
                          fontSize: '0.8rem',
                          fontWeight: 500,
                          cursor: 'pointer',
                          background: deleteConfirm === prophecy.id ? 'rgba(255,77,109,0.3)' : 'rgba(255,77,109,0.1)',
                          border: '1px solid rgba(255,77,109,0.3)',
                          color: '#ff4d6d',
                        }}
                      >
                        {deleteConfirm === prophecy.id ? 'Confirm Delete?' : '🗑 Delete Forever'}
                      </button>
                    </div>
                  ) : (
                    // Normal view
                    <>
                      <span style={{ fontWeight: 500 }}>Open Builder</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                        {/* Deployment count badge */}
                        {(prophecy.deployedEnvironments ?? 0) > 0 && (
                          <span 
                            style={{ 
                              fontSize: '0.7rem', 
                              color: '#00f7a0',
                              padding: '0.2rem 0.4rem',
                              background: 'rgba(0,247,160,0.1)',
                              borderRadius: '4px',
                            }}
                            title={`Deployed to ${prophecy.deployedEnvironments} environment${prophecy.deployedEnvironments === 1 ? '' : 's'}`}
                          >
                            {prophecy.deployedEnvironments} env
                          </span>
                        )}
                        {/* Delete button */}
                          <button
                            onClick={(e) => handleDelete(prophecy.id, e)}
                            style={{
                              padding: '0.3rem 0.6rem',
                              borderRadius: '6px',
                              fontSize: '0.75rem',
                              fontWeight: 500,
                              cursor: 'pointer',
                              background: deleteConfirm === prophecy.id ? 'rgba(255,77,109,0.2)' : 'transparent',
                              border: deleteConfirm === prophecy.id ? '1px solid rgba(255,77,109,0.5)' : '1px solid transparent',
                              color: deleteConfirm === prophecy.id ? '#ff4d6d' : '#6b6b80',
                              transition: 'all 0.15s ease',
                            }}
                            onMouseEnter={(e) => {
                              if (deleteConfirm !== prophecy.id) {
                                e.currentTarget.style.color = '#ff4d6d';
                              }
                            }}
                            onMouseLeave={(e) => {
                              if (deleteConfirm !== prophecy.id) {
                                e.currentTarget.style.color = '#6b6b80';
                              }
                            }}
                          title={deleteConfirm === prophecy.id ? 'Click again to confirm' : 'Delete prophecy (triggers will be disabled)'}
                          >
                            {deleteConfirm === prophecy.id ? 'Confirm?' : '🗑'}
                          </button>
                        <span style={{ fontSize: '1rem' }}>→</span>
                      </div>
                    </>
                  )}
                </div>
              </article>
            </Link>
          ))}
        </div>
      ) : showTrash ? (
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px dashed rgba(255,77,109,0.3)',
            borderRadius: '12px',
            padding: '3rem',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '2.5rem', marginBottom: '1rem' }}>🗑️</div>
          <h3 style={{ color: '#f2f2ff', marginBottom: '0.5rem' }}>Trash is empty</h3>
          <p style={{ color: '#9a9ab5', marginBottom: '1.5rem', maxWidth: '400px', margin: '0 auto 1.5rem' }}>
            Deleted prophecies will appear here. You can restore them or permanently delete them.
          </p>
          <button
            onClick={() => {
              setShowTrash(false);
              setIsLoading(true);
            }}
            style={{
              background: 'rgba(255,255,255,0.1)',
              border: '1px solid rgba(255,255,255,0.2)',
              color: '#f2f2ff',
              padding: '0.75rem 1.5rem',
              borderRadius: '8px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            ← Back to Prophecies
          </button>
        </div>
      ) : (
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px dashed rgba(255,255,255,0.2)',
            borderRadius: '12px',
            padding: '3rem',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '2.5rem', marginBottom: '1rem' }}>🔮</div>
          <h3 style={{ color: '#f2f2ff', marginBottom: '0.5rem' }}>No prophecies yet</h3>
          <p style={{ color: '#9a9ab5', marginBottom: '1.5rem', maxWidth: '400px', margin: '0 auto 1.5rem' }}>
            Create your first prophecy by chatting with The Prophet. Say something like "Create a prophecy to sync Stripe payments"
          </p>
          <button
            onClick={handleCreateProphecy}
            style={{
              background: '#00ff41',
              border: 'none',
              color: '#050505',
              padding: '0.75rem 1.5rem',
              borderRadius: '8px',
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Chat with AI to Create
          </button>
        </div>
      )}
    </div>
  );
}
