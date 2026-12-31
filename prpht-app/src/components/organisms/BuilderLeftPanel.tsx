'use client';

import { useState, useEffect, useRef } from 'react';
import { useBuilderStore } from '@/lib/store';
import { Button, Modal } from '@/components/atoms';

export const BuilderLeftPanel = () => {
  const {
    prophecyTitle,
    currentVersion,
    lastTestedVersion,
    hasChangesSinceLastTest,
    deployedVersions,
    steps,
    isTestingAll,
    editHistory,
    setProphecyTitle,
    incrementVersion,
    setTestingAll,
    updateStep,
    setDeployedVersion,
    getEnabledSteps,
  } = useBuilderStore();

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [titleValue, setTitleValue] = useState(prophecyTitle);
  const [isPublishMenuOpen, setIsPublishMenuOpen] = useState(false);
  const [isHistoryModalOpen, setIsHistoryModalOpen] = useState(false);
  const isEditingRef = useRef(false); // Ref to track editing state across renders

  // Sync titleValue with prophecyTitle when NOT editing (e.g., when prophecy loads)
  // Use ref to prevent sync during editing even if component re-renders
  useEffect(() => {
    if (!isEditingRef.current) {
      setTitleValue(prophecyTitle);
    }
  }, [prophecyTitle]);

  const handleTitleEdit = () => {
    isEditingRef.current = true;
    setIsEditingTitle(true);
    setTitleValue(prophecyTitle);
  };

  const handleTitleSave = () => {
    if (titleValue.trim()) {
      setProphecyTitle(titleValue.trim());
    }
    isEditingRef.current = false;
    setIsEditingTitle(false);
  };

  const handleTitleCancel = () => {
    setTitleValue(prophecyTitle);
    isEditingRef.current = false;
    setIsEditingTitle(false);
  };

  const handleTestAllSteps = async () => {
    const enabledSteps = getEnabledSteps();
    if (enabledSteps.length === 0) return;

    setTestingAll(true);

    // Test each enabled step sequentially
    for (const step of enabledSteps) {
      useBuilderStore.getState().setTestingStepId(step.id);
      
      // Simulate test execution
      await new Promise((resolve) => setTimeout(resolve, 1000));
      
      const passed = Math.random() > 0.2;
      
      updateStep(step.id, {
        validationStatus: passed ? 'validated' : 'failed',
        lastTestedAt: new Date(),
      });
      
      if (!passed) {
        // Stop on first failure
        useBuilderStore.getState().setTestingStepId(null);
        setTestingAll(false);
        return;
      }
    }

    useBuilderStore.getState().setTestingStepId(null);
    setTestingAll(false);

    // Check if all enabled steps are validated
    const allPassed = enabledSteps.every((step) => step.validationStatus === 'validated');
    
    if (allPassed) {
      // Increment version and mark as tested
      incrementVersion();
      
      // Auto-deploy to Dev
      const newVersion = useBuilderStore.getState().currentVersion;
      setDeployedVersion('dev', newVersion);
    }
  };

  const handlePublish = async (env: 'dev' | 'test' | 'prod') => {
    if (!lastTestedVersion) return;

    setIsPublishMenuOpen(false);

    // Simulate deployment
    await new Promise((resolve) => setTimeout(resolve, 1500));

    setDeployedVersion(env, lastTestedVersion);

    alert(`Published v${lastTestedVersion} to ${env.toUpperCase()} environment`);
  };

  const handlePublishAll = async () => {
    if (!lastTestedVersion) return;

    setIsPublishMenuOpen(false);

    // Sequential deployment
    for (const env of ['dev', 'test', 'prod'] as const) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      setDeployedVersion(env, lastTestedVersion);
    }

    alert(`Published v${lastTestedVersion} to all environments`);
  };

  const enabledSteps = getEnabledSteps();
  const allStepsValidated = enabledSteps.length > 0 && enabledSteps.every((s) => s.validationStatus === 'validated');
  const canPublish = allStepsValidated && lastTestedVersion && !hasChangesSinceLastTest;
  // Always allow testing if there are enabled steps
  const canTestAll = enabledSteps.length > 0;

  const versionDisplay = hasChangesSinceLastTest ? '(draft)' : `v${currentVersion}`;

  return (
    <div
      style={{
        width: '320px',
        height: '100%',
        background: 'rgba(0,0,0,0.45)',
        borderRight: '1px solid rgba(0,255,65,0.25)',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        overflow: 'hidden',
      }}
    >
      {/* Header */}
      <div
        style={{
          padding: '1rem 1.75rem',
          borderBottom: '1px solid rgba(0,255,65,0.25)',
          background: 'rgba(10,10,16,0.95)',
        }}
      >
        {isEditingTitle ? (
          <div className="space-y-2">
            <input
              type="text"
              value={titleValue}
              onChange={(e) => setTitleValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleTitleSave();
                if (e.key === 'Escape') handleTitleCancel();
              }}
              className="w-full px-3 py-2 bg-bg-dark border border-accent rounded-lg text-text-primary focus:outline-none focus:ring-2 focus:ring-accent/20"
              autoFocus
            />
            <div className="flex gap-2">
              <Button size="small" onClick={handleTitleSave}>
                Save
              </Button>
              <Button variant="ghost" size="small" onClick={handleTitleCancel}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div>
            <h2
              onClick={handleTitleEdit}
              style={{
                fontSize: '0.95rem',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                color: '#9a9ab5',
                cursor: 'pointer',
                padding: '0.25rem 0.5rem',
                borderRadius: '6px',
                transition: 'background 0.2s ease',
                display: 'inline-block',
                marginBottom: '0.25rem',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent';
              }}
              title="Click to edit"
            >
              {prophecyTitle}
            </h2>
            <p
              style={{
                fontSize: '0.75rem',
                color: '#9a9ab5',
                marginTop: '0.25rem',
                marginLeft: '0.75rem',
              }}
            >
              {versionDisplay}
            </p>
          </div>
        )}
      </div>

      {/* Actions */}
      <div
        style={{
          padding: '1rem 1.75rem',
          borderBottom: '1px solid rgba(0,255,65,0.25)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <button
          onClick={handleTestAllSteps}
          disabled={!canTestAll || isTestingAll}
          style={{
            background: isTestingAll
              ? 'rgba(255,193,7,0.12)'
              : 'rgba(0,191,255,0.12)',
            border: isTestingAll
              ? '1px solid rgba(255,193,7,0.3)'
              : '1px solid rgba(0,191,255,0.3)',
            color: isTestingAll ? '#FFC107' : '#00bfff',
            padding: '0.5rem 1rem',
            borderRadius: '8px',
            fontSize: '0.85rem',
            fontWeight: 600,
            cursor: !canTestAll || isTestingAll ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.5rem',
            transition: 'all 0.2s ease',
            opacity: !canTestAll || isTestingAll ? 0.5 : 1,
            width: '100%',
          }}
          onMouseEnter={(e) => {
            if (canTestAll && !isTestingAll) {
              e.currentTarget.style.background = 'rgba(0,191,255,0.2)';
              e.currentTarget.style.borderColor = '#00bfff';
              e.currentTarget.style.transform = 'translateY(-1px)';
            }
          }}
          onMouseLeave={(e) => {
            if (canTestAll && !isTestingAll) {
              e.currentTarget.style.background = 'rgba(0,191,255,0.12)';
              e.currentTarget.style.borderColor = 'rgba(0,191,255,0.3)';
              e.currentTarget.style.transform = 'translateY(0)';
            }
          }}
        >
          <span style={{ fontSize: '0.75rem' }}>▶</span>
          <span>{isTestingAll ? 'Testing All Steps...' : 'Test All Steps'}</span>
        </button>

        <div style={{ position: 'relative' }}>
          <button
            onClick={() => setIsPublishMenuOpen(!isPublishMenuOpen)}
            disabled={!canPublish}
            style={{
              background: 'rgba(0,255,65,0.15)',
              border: '1px solid rgba(0,255,65,0.3)',
              color: '#00ff41',
              padding: '0.5rem 1rem',
              borderRadius: '8px',
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: !canPublish ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.5rem',
              transition: 'all 0.2s ease',
              opacity: !canPublish ? 0.4 : 1,
              width: '100%',
            }}
            onMouseEnter={(e) => {
              if (canPublish) {
                e.currentTarget.style.background = 'rgba(0,255,65,0.25)';
                e.currentTarget.style.borderColor = '#00ff41';
                e.currentTarget.style.transform = 'translateY(-1px)';
              }
            }}
            onMouseLeave={(e) => {
              if (canPublish) {
                e.currentTarget.style.background = 'rgba(0,255,65,0.15)';
                e.currentTarget.style.borderColor = 'rgba(0,255,65,0.3)';
                e.currentTarget.style.transform = 'translateY(0)';
              }
            }}
          >
            Publish <span style={{ fontSize: '0.7rem', transition: 'transform 0.2s ease', transform: isPublishMenuOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}>▼</span>
          </button>

          {isPublishMenuOpen && (
            <>
              <div
                style={{
                  position: 'fixed',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  zIndex: 40,
                }}
                onClick={() => setIsPublishMenuOpen(false)}
              />
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 0.5rem)',
                  left: 0,
                  right: 0,
                  background: 'rgba(10,10,16,0.95)',
                  border: '1px solid rgba(0,255,65,0.25)',
                  borderRadius: '12px',
                  padding: '0.5rem',
                  minWidth: '220px',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
                  zIndex: 50,
                }}
              >
                <div style={{ padding: '0.5rem 0' }}>
                  <div
                    style={{
                      fontSize: '0.7rem',
                      textTransform: 'uppercase',
                      letterSpacing: '0.08em',
                      color: '#9a9ab5',
                      padding: '0.25rem 0.75rem',
                      marginBottom: '0.25rem',
                    }}
                  >
                    Publish To
                  </div>
                  <button
                    onClick={() => handlePublish('dev')}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.65rem 0.75rem',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      transition: 'background 0.2s ease',
                      border: 'none',
                      background: 'transparent',
                      textAlign: 'left',
                      color: '#f2f2ff',
                      fontSize: '0.85rem',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <span
                      style={{
                        width: '10px',
                        height: '10px',
                        borderRadius: '50%',
                        flexShrink: 0,
                        background: deployedVersions.dev ? 'rgba(0,247,160,0.4)' : 'rgba(255,255,255,0.2)',
                      }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>Dev</div>
                      <div style={{ fontSize: '0.75rem', color: '#9a9ab5' }}>
                        {deployedVersions.dev ? `v${deployedVersions.dev} active` : 'Not deployed'}
                      </div>
                    </div>
                    <span style={{ fontSize: '0.7rem', opacity: 0.5 }}>→</span>
                  </button>
                  <button
                    onClick={() => handlePublish('test')}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.65rem 0.75rem',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      transition: 'background 0.2s ease',
                      border: 'none',
                      background: 'transparent',
                      textAlign: 'left',
                      color: '#f2f2ff',
                      fontSize: '0.85rem',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <span
                      style={{
                        width: '10px',
                        height: '10px',
                        borderRadius: '50%',
                        flexShrink: 0,
                        background: deployedVersions.test ? '#00f7a0' : 'rgba(255,255,255,0.2)',
                        boxShadow: deployedVersions.test ? '0 0 8px rgba(0,247,160,0.5)' : 'none',
                      }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>Test</div>
                      <div style={{ fontSize: '0.75rem', color: '#9a9ab5' }}>
                        {deployedVersions.test ? `v${deployedVersions.test} active` : 'Not deployed'}
                      </div>
                    </div>
                    <span style={{ fontSize: '0.7rem', opacity: 0.5 }}>→</span>
                  </button>
                  <button
                    onClick={() => handlePublish('prod')}
                    disabled={!deployedVersions.test}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.65rem 0.75rem',
                      borderRadius: '8px',
                      cursor: !deployedVersions.test ? 'not-allowed' : 'pointer',
                      transition: 'background 0.2s ease',
                      border: 'none',
                      background: 'transparent',
                      textAlign: 'left',
                      color: '#f2f2ff',
                      fontSize: '0.85rem',
                      opacity: !deployedVersions.test ? 0.4 : 1,
                    }}
                    onMouseEnter={(e) => {
                      if (deployedVersions.test) {
                        e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <span
                      style={{
                        width: '10px',
                        height: '10px',
                        borderRadius: '50%',
                        flexShrink: 0,
                        background: 'rgba(255,255,255,0.2)',
                      }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>Production</div>
                      <div style={{ fontSize: '0.75rem', color: '#9a9ab5' }}>
                        {deployedVersions.test ? 'Deploy to Test first' : 'Not deployed'}
                      </div>
                    </div>
                    <span style={{ fontSize: '0.7rem', opacity: 0.5 }}>→</span>
                  </button>
                </div>
                <div style={{ borderTop: '1px solid rgba(0,255,65,0.25)', padding: '0.5rem 0' }}>
                  <button
                    onClick={handlePublishAll}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.75rem',
                      padding: '0.65rem 0.75rem',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      transition: 'background 0.2s ease',
                      border: 'none',
                      background: 'transparent',
                      textAlign: 'left',
                      color: '#00ff41',
                      fontSize: '0.85rem',
                      fontWeight: 600,
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <span
                      style={{
                        width: '10px',
                        height: '10px',
                        borderRadius: '50%',
                        flexShrink: 0,
                        background: 'linear-gradient(135deg, #00bfff 0%, #00f7a0 50%, #00ff41 100%)',
                        boxShadow: '0 0 12px rgba(0,191,255,0.4)',
                      }}
                    />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>All Environments</div>
                      <div style={{ fontSize: '0.75rem', color: '#9a9ab5' }}>
                        Deploy to Dev → Test → Prod
                      </div>
                    </div>
                    <span style={{ fontSize: '1.2rem' }}>⚡</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Stats */}
      <div
        style={{
          padding: '1rem 1.75rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
          <span style={{ color: '#9a9ab5' }}>Total Steps:</span>
          <span style={{ color: '#f2f2ff', fontWeight: 600 }}>{steps.length}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
          <span style={{ color: '#9a9ab5' }}>Enabled:</span>
          <span style={{ color: '#00f7a0', fontWeight: 600 }}>{enabledSteps.length}</span>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.9rem' }}>
          <span style={{ color: '#9a9ab5' }}>Validated:</span>
          <span style={{ color: '#00bfff', fontWeight: 600 }}>
            {enabledSteps.filter((s) => s.validationStatus === 'validated').length}
          </span>
        </div>
      </div>

      {/* Edit History */}
      <div
        style={{
          padding: '1rem 1.75rem',
          borderTop: '1px solid rgba(0,255,65,0.25)',
        }}
      >
        <button
          onClick={() => setIsHistoryModalOpen(true)}
          style={{
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.1)',
            color: '#f2f2ff',
            padding: '0.4rem 0.85rem',
            borderRadius: '8px',
            fontSize: '0.85rem',
            cursor: 'pointer',
            transition: '0.2s ease',
            width: '100%',
            textAlign: 'left',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
            e.currentTarget.style.borderColor = 'rgba(0,255,65,0.3)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
            e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)';
          }}
        >
          📝 Edit History ({editHistory.length})
        </button>
      </div>

      {/* Edit History Modal */}
      <Modal
        isOpen={isHistoryModalOpen}
        onClose={() => setIsHistoryModalOpen(false)}
        title="Edit History"
        size="large"
      >
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {editHistory.map((edit) => (
            <div
              key={edit.id}
              className="p-3 bg-bg-dark rounded-lg hover:bg-bg-dark/70 transition-colors"
            >
              <div className="flex items-start justify-between mb-1">
                <span className="text-sm text-text-primary">{edit.description}</span>
                {edit.version && (
                  <span className="px-2 py-0.5 bg-validated/20 text-validated text-xs rounded font-mono">
                    v{edit.version}
                  </span>
                )}
              </div>
              <span className="text-xs text-text-secondary">
                {new Date(edit.timestamp).toLocaleString()}
              </span>
            </div>
          ))}
          {editHistory.length === 0 && (
            <p className="text-text-secondary text-center py-8">No edit history yet</p>
          )}
        </div>
      </Modal>
    </div>
  );
};

