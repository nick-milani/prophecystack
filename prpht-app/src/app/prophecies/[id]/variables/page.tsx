'use client';

import { useEffect, useState, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { EnvironmentVariablesPanel, EnvironmentVariablesPanelRef } from '@/components/organisms/EnvironmentVariablesPanel';
import { updateProphecy } from '@/lib/api/prophecies';

interface Prophecy {
  id: string;
  name: string;
  workspaceId: string;
  outputStyle?: string;
}

export default function VariablesPage() {
  const params = useParams();
  const router = useRouter();
  const prophecyId = params.id as string;
  
  const [prophecy, setProphecy] = useState<Prophecy | null>(null);
  const [loading, setLoading] = useState(true);
  const [outputStyle, setOutputStyle] = useState<string>('text');
  const [pendingOutputStyle, setPendingOutputStyle] = useState<string | null>(null);
  const [isSavingOutputStyle, setIsSavingOutputStyle] = useState(false);
  const [hasEnvVarChanges, setHasEnvVarChanges] = useState(false);
  const hasOutputStyleChanges = pendingOutputStyle !== null && pendingOutputStyle !== outputStyle;
  const hasUnsavedChanges = hasEnvVarChanges || hasOutputStyleChanges;
  const navigationBlockedRef = useRef(false);
  const envVarsPanelRef = useRef<EnvironmentVariablesPanelRef>(null);

  // Warn before browser unload
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges) {
        e.preventDefault();
        e.returnValue = 'You have unsaved changes. Are you sure you want to leave?';
        return e.returnValue;
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [hasUnsavedChanges]);

  // Helper to check and confirm navigation
  const checkUnsavedChanges = (): boolean => {
    if (hasUnsavedChanges && !navigationBlockedRef.current) {
      return confirm('You have unsaved changes. Are you sure you want to leave?');
    }
    return true;
  };

  useEffect(() => {
    async function fetchProphecy() {
      try {
        const response = await fetch(`/api/prophecies/${prophecyId}/builder`);
        if (response.ok) {
        const data = await response.json();
        setProphecy(data.prophecy);
        if (data.prophecy.outputStyle) {
          setOutputStyle(data.prophecy.outputStyle);
          setPendingOutputStyle(null); // Reset pending changes when loading
        }
        }
      } catch (error) {
        console.error('Failed to fetch prophecy:', error);
      } finally {
        setLoading(false);
      }
    }
    fetchProphecy();
  }, [prophecyId]);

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
          onClick={(e) => {
            if (!checkUnsavedChanges()) {
              e.preventDefault();
            }
          }}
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
          onClick={(e) => {
            if (!checkUnsavedChanges()) {
              e.preventDefault();
            }
          }}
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
        <span style={{ color: '#f2f2ff', fontWeight: 500 }}>Environment Variables</span>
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
            Variables
          </p>
          <h1
            style={{
              fontSize: '1.8rem',
              fontWeight: 600,
              color: '#f2f2ff',
              marginTop: '0.25rem',
            }}
          >
            Environment Variables
          </h1>
        </div>
        <button
          onClick={() => {
            if (checkUnsavedChanges()) {
              router.push(`/prophecies/${prophecyId}`);
            }
          }}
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

      {/* Mobile Output Style Section */}
      <div
        style={{
          background: 'rgba(10,10,16,0.95)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: '14px',
          padding: '1.5rem',
          marginBottom: '1.5rem',
        }}
      >
        <div style={{ marginBottom: '1rem' }}>
          <h2
            style={{
              fontSize: '1.1rem',
              fontWeight: 600,
              color: '#f2f2ff',
              marginBottom: '0.5rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
            }}
          >
            <span>📱</span>
            Mobile Output Style
          </h2>
          <p
            style={{
              fontSize: '0.85rem',
              color: '#9a9ab5',
              lineHeight: '1.5',
              marginBottom: '1rem',
            }}
          >
            Choose how results from this prophecy are displayed in the mobile app. This setting only affects the mobile viewing experience.
          </p>
        </div>
        
        <div>
          <label
            style={{
              display: 'block',
              fontSize: '0.85rem',
              color: '#9a9ab5',
              marginBottom: '0.5rem',
              fontWeight: 500,
            }}
          >
            Output Style:
          </label>
          <select
            value={pendingOutputStyle !== null ? pendingOutputStyle : outputStyle}
            onChange={(e) => {
              const newStyle = e.target.value as 'text' | 'carousel' | 'list' | 'cards' | 'grid' | 'stats' | 'summary';
              setPendingOutputStyle(newStyle);
            }}
            style={{
              width: '100%',
              padding: '0.75rem 1rem',
              background: 'rgba(0,0,0,0.3)',
              border: hasOutputStyleChanges ? '1px solid rgba(255,186,10,0.5)' : '1px solid rgba(255,255,255,0.1)',
              borderRadius: '8px',
              color: '#f2f2ff',
              fontSize: '0.9rem',
              cursor: 'pointer',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.borderColor = hasOutputStyleChanges ? 'rgba(255,186,10,0.7)' : 'rgba(0,255,65,0.3)';
              e.currentTarget.style.background = 'rgba(0,0,0,0.4)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.borderColor = hasOutputStyleChanges ? 'rgba(255,186,10,0.5)' : 'rgba(255,255,255,0.1)';
              e.currentTarget.style.background = 'rgba(0,0,0,0.3)';
            }}
          >
            <option value="text">Text - Clean formatted text</option>
            <option value="carousel">Carousel - Swipeable cards (5+ items)</option>
            <option value="list">List - Bulleted items with icons</option>
            <option value="cards">Cards - Stacked vertical cards (2-5 items)</option>
            <option value="grid">Grid - Horizontal cards (2-3 per row)</option>
            <option value="stats">Stats - Big numbers with labels</option>
            <option value="summary">Summary - Headline + key points</option>
          </select>
          {hasOutputStyleChanges && (
            <div
              style={{
                marginTop: '0.75rem',
                padding: '0.5rem 0.75rem',
                background: 'rgba(255,186,10,0.1)',
                border: '1px solid rgba(255,186,10,0.3)',
                borderRadius: '6px',
                fontSize: '0.75rem',
                color: '#ffba0a',
                fontWeight: 500,
              }}
            >
              ⚠️ Unsaved changes
            </div>
          )}
        </div>
      </div>

      {/* Content */}
      <div
        style={{
          background: 'rgba(10,10,16,0.95)',
          border: '1px solid rgba(255,255,255,0.1)',
          borderRadius: '14px',
          overflow: 'hidden',
          marginBottom: '1.5rem',
        }}
      >
        <EnvironmentVariablesPanel 
          ref={envVarsPanelRef}
          workspaceId={prophecy?.workspaceId}
          onChangesChange={setHasEnvVarChanges}
          hideSaveButtons={true}
        />
      </div>

      {/* Save/Cancel Buttons */}
      {hasUnsavedChanges && (
        <div
          style={{
            position: 'sticky',
            bottom: 0,
            background: 'rgba(10,10,16,0.98)',
            borderTop: '1px solid rgba(255,255,255,0.1)',
            padding: '1.5rem',
            margin: '0 -2rem -2rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '1rem',
            boxShadow: '0 -4px 20px rgba(0,0,0,0.5)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.85rem', color: '#ffba0a', fontWeight: 500 }}>
              ⚠️ You have unsaved changes
            </span>
          </div>
          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              onClick={() => {
                setPendingOutputStyle(null);
                // Discard environment variable changes
                envVarsPanelRef.current?.discard();
              }}
              disabled={isSavingOutputStyle}
              style={{
                padding: '0.65rem 1.25rem',
                background: 'transparent',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '8px',
                color: isSavingOutputStyle ? '#6b6b80' : '#f2f2ff',
                fontSize: '0.9rem',
                fontWeight: 500,
                cursor: isSavingOutputStyle ? 'not-allowed' : 'pointer',
                opacity: isSavingOutputStyle ? 0.5 : 1,
                transition: 'all 0.2s ease',
              }}
              onMouseEnter={(e) => {
                if (!isSavingOutputStyle) {
                  e.currentTarget.style.borderColor = 'rgba(255,255,255,0.3)';
                  e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
                }
              }}
              onMouseLeave={(e) => {
                if (!isSavingOutputStyle) {
                  e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
                  e.currentTarget.style.background = 'transparent';
                }
              }}
            >
              Cancel
            </button>
            <button
              onClick={async () => {
                if (!prophecyId || isSavingOutputStyle) return;
                setIsSavingOutputStyle(true);
                try {
                  // Save environment variables first if there are changes
                  if (hasEnvVarChanges) {
                    await envVarsPanelRef.current?.save();
                  }

                  // Save output style if changed
                  if (hasOutputStyleChanges && pendingOutputStyle) {
                    const outputStyleValue = pendingOutputStyle as 'text' | 'carousel' | 'list' | 'cards' | 'grid' | 'stats' | 'summary';
                    await updateProphecy(prophecyId, { outputStyle: outputStyleValue });
                    setOutputStyle(pendingOutputStyle);
                    setPendingOutputStyle(null);
                    
                    // Trigger a custom event to notify other components (like OutputPreview) that output style changed
                    window.dispatchEvent(new CustomEvent('prophecyOutputStyleChanged', {
                      detail: { prophecyId, outputStyle: outputStyleValue }
                    }));
                  }
                } catch (error) {
                  console.error('Failed to save changes:', error);
                  alert('Failed to save changes. Please try again.');
                } finally {
                  setIsSavingOutputStyle(false);
                }
              }}
              disabled={!hasUnsavedChanges || isSavingOutputStyle}
              style={{
                padding: '0.65rem 1.25rem',
                background: !hasUnsavedChanges || isSavingOutputStyle ? 'rgba(0,255,65,0.3)' : '#00ff41',
                border: 'none',
                borderRadius: '8px',
                color: '#050505',
                fontSize: '0.9rem',
                fontWeight: 600,
                cursor: !hasUnsavedChanges || isSavingOutputStyle ? 'not-allowed' : 'pointer',
                opacity: !hasUnsavedChanges || isSavingOutputStyle ? 0.5 : 1,
                transition: 'all 0.2s ease',
              }}
              onMouseEnter={(e) => {
                if (hasUnsavedChanges && !isSavingOutputStyle) {
                  e.currentTarget.style.background = '#39ff14';
                  e.currentTarget.style.transform = 'translateY(-1px)';
                }
              }}
              onMouseLeave={(e) => {
                if (hasUnsavedChanges && !isSavingOutputStyle) {
                  e.currentTarget.style.background = '#00ff41';
                  e.currentTarget.style.transform = 'translateY(0)';
                }
              }}
            >
              {isSavingOutputStyle ? 'Saving...' : 'Save All Changes'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
