'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';

interface Prophecy {
  id: string;
  name: string;
  workspaceId: string;
}

interface EditHistoryEntry {
  id: string;
  description: string;
  timestamp: Date;
  version?: string;
  versionId?: string;
  changes?: {
    type: string;
    field?: string;
    oldValue?: string;
    newValue?: string;
  }[];
}

export default function HistoryPage() {
  const params = useParams();
  const router = useRouter();
  const prophecyId = params.id as string;
  
  const [prophecy, setProphecy] = useState<Prophecy | null>(null);
  const [history, setHistory] = useState<EditHistoryEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedDiff, setExpandedDiff] = useState<string | null>(null);
  const [restoring, setRestoring] = useState<string | null>(null);

  useEffect(() => {
    async function fetchData() {
      try {
        const prophecyResponse = await fetch(`/api/prophecies/${prophecyId}`);
        if (prophecyResponse.ok) {
          const data = await prophecyResponse.json();
          setProphecy(data);
        }

        // Fetch real edit history from builder endpoint
        const builderResponse = await fetch(`/api/prophecies/${prophecyId}/builder`);
        if (builderResponse.ok) {
          const builderData = await builderResponse.json();
          // Transform edit history to match our interface
          const editHistory = (builderData.editHistory || []).map((edit: any) => ({
            id: edit.id,
            description: edit.description || `Edit at ${new Date(edit.timestamp).toLocaleString()}`,
            timestamp: new Date(edit.timestamp),
            version: edit.version,
            versionId: edit.versionId,
          }));
          setHistory(editHistory);
        } else {
          // Fallback to empty array if fetch fails
          setHistory([]);
        }
      } catch (error) {
        console.error('Failed to fetch data:', error);
        setHistory([]);
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, [prophecyId]);

  const handleRestore = async (entry: EditHistoryEntry) => {
    if (!confirm('Are you sure you want to restore this version? This will overwrite the current code for all steps.')) {
      return;
    }

    setRestoring(entry.id);
    try {
      const response = await fetch(`/api/prophecies/${prophecyId}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          editId: entry.id,
          versionId: entry.versionId,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to restore');
      }

      const result = await response.json();
      // Redirect to builder page which will automatically refresh
      window.location.href = `/prophecies/${prophecyId}`;
    } catch (error) {
      console.error('Restore failed:', error);
      alert(error instanceof Error ? error.message : 'Failed to restore version');
    } finally {
      setRestoring(null);
    }
  };

  if (loading) {
    return (
      <div
        style={{
          height: 'calc(100vh - 64px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <div style={{ color: '#9a9ab5' }}>Loading...</div>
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
      {/* Breadcrumbs */}
      <nav
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          fontSize: '0.85rem',
          color: '#9a9ab5',
          marginBottom: '1.5rem',
        }}
      >
        <Link
          href="/prophecies"
          style={{
            color: '#9a9ab5',
            textDecoration: 'none',
            cursor: 'pointer',
            transition: 'color 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = '#f2f2ff';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = '#9a9ab5';
          }}
        >
          Prophecies
        </Link>
        <span style={{ color: '#6b6b80' }}>/</span>
        <Link
          href={`/prophecies/${prophecyId}`}
          style={{
            color: '#9a9ab5',
            textDecoration: 'none',
            cursor: 'pointer',
            transition: 'color 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.color = '#f2f2ff';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.color = '#9a9ab5';
          }}
        >
          {prophecy?.name || 'Loading...'}
        </Link>
        <span style={{ color: '#6b6b80' }}>/</span>
        <span style={{ color: '#f2f2ff', fontWeight: 500 }}>Edit History</span>
      </nav>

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
          <p
            style={{
              fontSize: '0.8rem',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: '#9a9ab5',
              marginBottom: '0.5rem',
            }}
          >
            History
          </p>
          <h1
            style={{
              fontSize: '1.8rem',
              fontWeight: 600,
              color: '#f2f2ff',
              marginTop: '0.25rem',
            }}
          >
            Edit History
          </h1>
        </div>
        <button
          onClick={() => router.push(`/prophecies/${prophecyId}`)}
          style={{
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.1)',
            color: '#f2f2ff',
            padding: '0.65rem 1.25rem',
            borderRadius: '10px',
            fontSize: '0.9rem',
            fontWeight: 500,
            cursor: 'pointer',
            transition: 'all 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
            e.currentTarget.style.borderColor = '#00ff41';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
            e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
          }}
        >
          ← Back to Builder
        </button>
      </div>

      {/* Content */}
      {history.length === 0 ? (
        <div
          style={{
            background: 'rgba(10,10,16,0.95)',
            border: '1px dashed rgba(255,255,255,0.2)',
            borderRadius: '12px',
            padding: '3rem',
            textAlign: 'center',
          }}
        >
          <div style={{ fontSize: '2.5rem', marginBottom: '1rem' }}>📜</div>
          <h3 style={{ color: '#f2f2ff', marginBottom: '0.5rem' }}>No edit history yet</h3>
          <p style={{ color: '#9a9ab5', maxWidth: '400px', margin: '0 auto' }}>
            Changes to this prophecy will appear here.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0' }}>
          {history.map((entry, index) => (
            <div
              key={entry.id}
              style={{
                display: 'flex',
                gap: '1.5rem',
              }}
            >
              {/* Timeline column */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  width: '40px',
                  flexShrink: 0,
                }}
              >
                {/* Dot */}
                <div
                  style={{
                    width: '14px',
                    height: '14px',
                    borderRadius: '50%',
                    background: index === 0 ? '#00ff41' : 'rgba(255,255,255,0.3)',
                    border: index === 0 ? '3px solid rgba(0,255,65,0.3)' : '3px solid transparent',
                    boxShadow: index === 0 ? '0 0 12px rgba(0,255,65,0.5)' : 'none',
                    flexShrink: 0,
                    marginTop: '1.25rem',
                  }}
                />
                {/* Connecting line (not on last item) */}
                {index < history.length - 1 && (
                  <div
                    style={{
                      width: '2px',
                      flex: 1,
                      background: 'rgba(255,255,255,0.1)',
                      marginTop: '0.5rem',
                      marginBottom: '0',
                    }}
                  />
                )}
              </div>
              
              {/* Entry card */}
              <div
                style={{
                  flex: 1,
                  padding: '1.25rem',
                  marginBottom: '1rem',
                  borderRadius: '12px',
                  background: index === 0 ? 'rgba(0,255,65,0.05)' : 'rgba(10,10,16,0.95)',
                  border: index === 0 ? '1px solid rgba(0,255,65,0.3)' : '1px solid rgba(255,255,255,0.1)',
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.borderColor = index === 0 ? '#00ff41' : 'rgba(255,255,255,0.3)';
                  e.currentTarget.style.boxShadow = index === 0 
                    ? '0 4px 20px rgba(0,255,65,0.2)' 
                    : '0 4px 12px rgba(0,0,0,0.3)';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = index === 0 ? 'rgba(0,255,65,0.3)' : 'rgba(255,255,255,0.1)';
                  e.currentTarget.style.boxShadow = 'none';
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: '1rem',
                  }}
                >
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.75rem',
                        marginBottom: '0.5rem',
                      }}
                    >
                      <h3
                        style={{
                          fontSize: '1rem',
                          fontWeight: 600,
                          color: '#f2f2ff',
                        }}
                      >
                        {entry.description}
                      </h3>
                      {entry.version && (
                        <span
                          style={{
                            padding: '0.25rem 0.6rem',
                            borderRadius: '6px',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            background: index === 0 ? 'rgba(0,255,65,0.2)' : 'rgba(0,191,255,0.2)',
                            color: index === 0 ? '#00ff41' : '#00bfff',
                            border: index === 0 ? '1px solid rgba(0,255,65,0.5)' : '1px solid rgba(0,191,255,0.5)',
                          }}
                        >
                          v{entry.version}
                        </span>
                      )}
                    </div>
                    <p
                      style={{
                        fontSize: '0.85rem',
                        color: '#9a9ab5',
                      }}
                    >
                      {new Date(entry.timestamp).toLocaleString(undefined, {
                        weekday: 'short',
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                  
                  {/* Actions */}
                  <div style={{ display: 'flex', gap: '0.5rem' }}>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        setExpandedDiff(expandedDiff === entry.id ? null : entry.id);
                      }}
                      style={{
                        padding: '0.5rem 1rem',
                        borderRadius: '6px',
                        fontSize: '0.8rem',
                        fontWeight: 500,
                        cursor: 'pointer',
                        transition: 'all 0.2s ease',
                        border: expandedDiff === entry.id 
                          ? '1px solid #00ff41' 
                          : '1px solid rgba(255,255,255,0.1)',
                        background: expandedDiff === entry.id 
                          ? 'rgba(0,255,65,0.15)' 
                          : 'rgba(255,255,255,0.05)',
                        color: expandedDiff === entry.id ? '#00ff41' : '#f2f2ff',
                      }}
                      onMouseEnter={(e) => {
                        if (expandedDiff !== entry.id) {
                          e.currentTarget.style.background = 'rgba(255,255,255,0.1)';
                          e.currentTarget.style.borderColor = '#00ff41';
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (expandedDiff !== entry.id) {
                          e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
                          e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
                        }
                      }}
                    >
                      {expandedDiff === entry.id ? 'Hide Diff' : 'View Diff'}
                    </button>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRestore(entry);
                      }}
                      disabled={restoring === entry.id}
                      style={{
                        padding: '0.5rem 1rem',
                        borderRadius: '6px',
                        fontSize: '0.8rem',
                        fontWeight: 500,
                        cursor: restoring === entry.id ? 'wait' : 'pointer',
                        transition: 'all 0.2s ease',
                        border: '1px solid rgba(255,186,10,0.3)',
                        background: restoring === entry.id 
                          ? 'rgba(255,186,10,0.2)' 
                          : 'rgba(255,186,10,0.1)',
                        color: '#ffba0a',
                        opacity: restoring === entry.id ? 0.6 : 1,
                      }}
                      onMouseEnter={(e) => {
                        if (restoring !== entry.id) {
                          e.currentTarget.style.background = 'rgba(255,186,10,0.2)';
                          e.currentTarget.style.borderColor = '#ffba0a';
                        }
                      }}
                      onMouseLeave={(e) => {
                        if (restoring !== entry.id) {
                          e.currentTarget.style.background = 'rgba(255,186,10,0.1)';
                          e.currentTarget.style.borderColor = 'rgba(255,186,10,0.3)';
                        }
                      }}
                    >
                      {restoring === entry.id ? 'Restoring...' : 'Restore'}
                    </button>
                  </div>
                </div>
                
                {/* Expanded Diff View */}
                {expandedDiff === entry.id && entry.changes && (
                  <div
                    style={{
                      marginTop: '1rem',
                      padding: '1rem',
                      background: 'rgba(0,0,0,0.3)',
                      borderRadius: '8px',
                      border: '1px solid rgba(255,255,255,0.1)',
                    }}
                  >
                    <h4
                      style={{
                        fontSize: '0.8rem',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        color: '#9a9ab5',
                        marginBottom: '0.75rem',
                      }}
                    >
                      Changes
                    </h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                      {entry.changes.map((change, changeIdx) => (
                        <div
                          key={changeIdx}
                          style={{
                            padding: '0.5rem 0.75rem',
                            borderRadius: '6px',
                            background: change.type === 'added' 
                              ? 'rgba(0,255,65,0.1)' 
                              : change.type === 'removed'
                                ? 'rgba(255,77,109,0.1)'
                                : 'rgba(0,191,255,0.1)',
                            border: change.type === 'added'
                              ? '1px solid rgba(0,255,65,0.3)'
                              : change.type === 'removed'
                                ? '1px solid rgba(255,77,109,0.3)'
                                : '1px solid rgba(0,191,255,0.3)',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                            <span
                              style={{
                                fontSize: '0.7rem',
                                fontWeight: 600,
                                textTransform: 'uppercase',
                                color: change.type === 'added' 
                                  ? '#00ff41' 
                                  : change.type === 'removed'
                                    ? '#ff4d6d'
                                    : change.type === 'created'
                                      ? '#00ff41'
                                      : '#00bfff',
                              }}
                            >
                              {change.type}
                            </span>
                            {change.field && (
                              <span style={{ fontSize: '0.85rem', color: '#f2f2ff', fontWeight: 500 }}>
                                {change.field}
                              </span>
                            )}
                          </div>
                          {(change.oldValue || change.newValue) && (
                            <div style={{ fontSize: '0.8rem', fontFamily: 'monospace' }}>
                              {change.oldValue && (
                                <div style={{ color: '#ff4d6d', marginBottom: '0.25rem' }}>
                                  <span style={{ opacity: 0.6 }}>- </span>
                                  {change.oldValue}
                                </div>
                              )}
                              {change.newValue && (
                                <div style={{ color: '#00ff41' }}>
                                  <span style={{ opacity: 0.6 }}>+ </span>
                                  {change.newValue}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
