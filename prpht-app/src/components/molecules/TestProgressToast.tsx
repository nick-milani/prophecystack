'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useBuilderStore, useAgentStore, useNavigationStore } from '@/lib/store';

interface StepProgress {
  id: string;
  name: string;
  label: string; // '1', '2a', '2b', etc. - matches builder view
  status: 'pending' | 'testing' | 'passed' | 'failed';
  duration?: number;
  startTime?: number; // When this step started testing
}

export const TestProgressToast = () => {
  const {
    isTestingAll,
    testRunId,
    steps,
    getEnabledSteps,
    setCurrentOpenStepId,
    executionResults,
    prophecyId,
    prophecyTitle,
  } = useBuilderStore();
  
  const { setContextChips, setPendingMessage, setMode } = useAgentStore();
  const { setCurrentView } = useNavigationStore();

  const [isVisible, setIsVisible] = useState(false);
  const [stepProgress, setStepProgress] = useState<StepProgress[]>([]);
  const [summary, setSummary] = useState<{ type: 'success' | 'failure'; message: string } | null>(null);
  const [currentTestRunId, setCurrentTestRunId] = useState<number>(0);
  const [elapsedTimes, setElapsedTimes] = useState<Record<string, number>>({});
  
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const stepProgressRef = useRef<StepProgress[]>([]);

  // Initialize progress when testing starts
  useEffect(() => {
    if (isTestingAll && testRunId !== currentTestRunId) {
      const enabledSteps = getEnabledSteps();
      setStepProgress(
        enabledSteps.map((step) => ({
          id: step.id,
          name: step.title,
          label: step.stepLabel, // Use the label from builder (1, 2a, 2b, etc.)
          status: 'pending',
        }))
      );
      setSummary(null);
      setIsVisible(true);
      setCurrentTestRunId(testRunId);
      setElapsedTimes({});
      
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }
  }, [isTestingAll, testRunId, currentTestRunId, getEnabledSteps]);

  // Watch executionResults for status updates - this is the source of truth
  useEffect(() => {
    if (!isVisible) return;
    
    setStepProgress((prev) =>
      prev.map((progressStep) => {
        const result = executionResults[progressStep.id];
        
        if (result) {
          if (result.status === 'running') {
            // Step is currently running
            return {
              ...progressStep,
              status: 'testing',
              startTime: result.startedAt ? new Date(result.startedAt).getTime() : Date.now(),
            };
          } else {
            // Step has completed (success or error)
            const isSuccess = result.status === 'success';
            const duration = result.durationMs ? result.durationMs / 1000 : undefined;
            
            return {
              ...progressStep,
              status: isSuccess ? 'passed' : 'failed',
              duration,
              startTime: undefined,
            };
          }
        }
        
        return progressStep;
      })
    );
  }, [executionResults, isVisible]);

  // Keep ref in sync with state
  useEffect(() => {
    stepProgressRef.current = stepProgress;
  }, [stepProgress]);

  // Timer for elapsed time on testing steps
  useEffect(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    
    const hasTestingSteps = stepProgress.some(s => s.status === 'testing');
    
    if (hasTestingSteps && isTestingAll) {
      timerRef.current = setInterval(() => {
        const now = Date.now();
        const newElapsed: Record<string, number> = {};
        
        // Use ref to get fresh step data
        stepProgressRef.current.forEach(step => {
          if (step.status === 'testing' && step.startTime) {
            newElapsed[step.id] = (now - step.startTime) / 1000;
          }
        });
        
        if (Object.keys(newElapsed).length > 0) {
          setElapsedTimes(newElapsed);
        }
      }, 100);
    }
    
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [stepProgress, isTestingAll]);

  // Show summary when testing completes
  useEffect(() => {
    if (!isTestingAll && stepProgress.length > 0 && isVisible) {
      const passedCount = stepProgress.filter((s) => s.status === 'passed').length;
      const failedCount = stepProgress.filter((s) => s.status === 'failed').length;
      const total = stepProgress.length;

      if (failedCount > 0) {
        setSummary({
          type: 'failure',
          message: `✕ ${failedCount} of ${total} step${total > 1 ? 's' : ''} failed - click to view logs`,
        });
      } else if (passedCount === total) {
        setSummary({
          type: 'success',
          message: `✓ All ${total} step${total > 1 ? 's' : ''} passed! Ready to publish`,
        });
        const timer = setTimeout(() => {
          handleClose();
        }, 5000);
        return () => clearTimeout(timer);
      }
    }
  }, [isTestingAll, stepProgress, isVisible]);

  const handleClose = useCallback(() => {
    setIsVisible(false);
    setStepProgress([]);
    setSummary(null);
    setElapsedTimes({});
  }, []);

  const handleStepClick = useCallback((stepId: string, status: string) => {
    if (status === 'failed') {
      setCurrentOpenStepId(stepId, true);
      handleClose();
    }
  }, [setCurrentOpenStepId, handleClose]);

  const handleGetAIHelpForAllErrors = useCallback(() => {
    const failedSteps = stepProgress.filter(sp => sp.status === 'failed');
    if (failedSteps.length === 0) return;

    const errorDetails: Array<{
      stepName: string;
      stepCode: string;
      error: string;
      logs: string[];
    }> = [];

    failedSteps.forEach(failedStep => {
      const actualStep = steps.find(s => s.id === failedStep.id);
      const result = executionResults[failedStep.id];
      
      if (actualStep) {
        const errorLogs = result?.logs
          .filter(log => log.type === 'error' || log.type === 'warn')
          .map(l => l.message) || [];
        
        errorDetails.push({
          stepName: actualStep.title,
          stepCode: actualStep.code,
          error: result?.error || 'Execution failed',
          logs: errorLogs,
        });
      }
    });

    const now = new Date();
    setContextChips([
      {
        type: 'error',
        label: `${failedSteps.length} step${failedSteps.length > 1 ? 's' : ''} failed`,
        addedAt: now,
        data: {
          prophecyId: prophecyId || undefined,
          prophecyName: prophecyTitle || 'Current Prophecy',
          errorType: 'multiple_step_errors',
          failedSteps: errorDetails,
          totalFailed: failedSteps.length,
        },
      },
    ]);

    const errorSummary = errorDetails.map((e, i) => 
      `${i + 1}. **${e.stepName}**: ${e.error}`
    ).join('\n');

    setPendingMessage(
      `Help me fix these ${failedSteps.length} step errors:\n\n${errorSummary}\n\nPlease analyze each error and provide fixes.`
    );

    setMode('agent');
    setCurrentView('agent');
    handleClose();
  }, [stepProgress, steps, executionResults, prophecyId, prophecyTitle, setContextChips, setPendingMessage, setMode, setCurrentView, handleClose]);

  if (!isVisible) return null;

  return (
    <div
      style={{
        position: 'fixed',
        bottom: '2rem',
        right: '2rem',
        background: 'rgba(10,10,16,0.98)',
        border: '1px solid rgba(0,255,65,0.25)',
        borderRadius: '12px',
        padding: '1rem 1.25rem',
        minWidth: '320px',
        boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
        zIndex: 1000,
        animation: 'slideInUp 0.3s ease',
      }}
    >
      <style>{`
        @keyframes slideInUp {
          from {
            transform: translateY(20px);
            opacity: 0;
          }
          to {
            transform: translateY(0);
            opacity: 1;
          }
        }
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes pulse {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.6; }
        }
      `}</style>

      {/* Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: '0.75rem',
        }}
      >
        <div style={{ fontWeight: 600, fontSize: '0.9rem', color: '#f2f2ff' }}>
          {isTestingAll ? (
            <span>
              Testing Prophecy
              <span style={{ 
                marginLeft: '4px',
                color: '#FFC107',
                animation: 'pulse 1s ease-in-out infinite',
              }}>
                ...
              </span>
            </span>
          ) : 'Test Complete'}
        </div>
        <button
          onClick={handleClose}
          style={{
            background: 'none',
            border: 'none',
            color: '#9a9ab5',
            cursor: 'pointer',
            padding: '0.25rem',
            fontSize: '1.2rem',
            lineHeight: 1,
            opacity: 0.6,
            transition: 'opacity 0.2s ease',
          }}
          onMouseEnter={(e) => { e.currentTarget.style.opacity = '1'; }}
          onMouseLeave={(e) => { e.currentTarget.style.opacity = '0.6'; }}
        >
          ×
        </button>
      </div>

      {/* Steps */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
        {stepProgress.map((step) => {
          const elapsed = elapsedTimes[step.id];
          
          return (
            <div
              key={step.id}
              onClick={() => handleStepClick(step.id, step.status)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                fontSize: '0.85rem',
                cursor: step.status === 'failed' ? 'pointer' : 'default',
                padding: '0.25rem 0.5rem',
                margin: '0 -0.5rem',
                borderRadius: '4px',
                transition: 'background 0.15s ease',
                background: step.status === 'testing' ? 'rgba(255,193,7,0.1)' : 'transparent',
                animation: step.status === 'testing' ? 'pulse 2s ease-in-out infinite' : 'none',
                color:
                  step.status === 'pending'
                    ? '#9a9ab5'
                    : step.status === 'testing'
                    ? '#FFC107'
                    : step.status === 'passed'
                    ? '#00f7a0'
                    : '#ff4444',
              }}
              onMouseEnter={(e) => {
                if (step.status === 'failed') {
                  e.currentTarget.style.background = 'rgba(255,68,68,0.15)';
                }
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = step.status === 'testing' 
                  ? 'rgba(255,193,7,0.1)' 
                  : 'transparent';
              }}
            >
              <span
                style={{
                  width: '16px',
                  height: '16px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '0.7rem',
                }}
              >
                {step.status === 'pending' && '○'}
                {step.status === 'testing' && (
                  <span style={{ animation: 'spin 1s linear infinite', display: 'inline-block' }}>⏳</span>
                )}
                {step.status === 'passed' && '✓'}
                {step.status === 'failed' && '✕'}
              </span>
              <span style={{ flex: 1 }}>
                {step.label}. {step.name}
              </span>
              {/* Show live elapsed time while executing */}
              {step.status === 'testing' && elapsed !== undefined && (
                <span 
                  style={{ 
                    fontSize: '0.75rem', 
                    color: '#FFC107',
                    fontFamily: 'monospace',
                    minWidth: '48px',
                    textAlign: 'right',
                  }}
                >
                  {elapsed.toFixed(1)}s
                </span>
              )}
              {step.status === 'failed' && (
                <span style={{ fontSize: '0.7rem', color: '#9a9ab5' }}>
                  View logs →
                </span>
              )}
              {step.duration !== undefined && step.status === 'passed' && (
                <span style={{ fontSize: '0.75rem', color: '#9a9ab5' }}>
                  {step.duration.toFixed(1)}s
                </span>
              )}
            </div>
          );
        })}
      </div>

      {/* Summary */}
      {summary && (
        <div
          style={{
            marginTop: '0.75rem',
            paddingTop: '0.75rem',
            borderTop: '1px solid rgba(0,255,65,0.25)',
            fontSize: '0.85rem',
            fontWeight: 600,
            color: summary.type === 'success' ? '#00f7a0' : '#ff4444',
          }}
        >
          {summary.message}
        </div>
      )}

      {/* Get AI Help button for failures */}
      {summary?.type === 'failure' && (
        <button
          onClick={handleGetAIHelpForAllErrors}
          style={{
            marginTop: '0.75rem',
            width: '100%',
            padding: '0.625rem 1rem',
            background: 'linear-gradient(135deg, rgba(255,68,68,0.15), rgba(255,120,68,0.15))',
            border: '1px solid rgba(255,68,68,0.35)',
            borderRadius: '8px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.5rem',
            transition: 'all 0.2s ease',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'linear-gradient(135deg, rgba(255,68,68,0.25), rgba(255,120,68,0.25))';
            e.currentTarget.style.transform = 'translateY(-1px)';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'linear-gradient(135deg, rgba(255,68,68,0.15), rgba(255,120,68,0.15))';
            e.currentTarget.style.transform = 'translateY(0)';
          }}
        >
          <span style={{ fontSize: '1rem' }}>🤖</span>
          <span style={{ color: '#ff6b6b', fontWeight: 600, fontSize: '0.85rem' }}>
            Get AI Help
          </span>
          <span style={{ color: 'rgba(255,107,107,0.7)', fontSize: '0.75rem' }}>
            Fix all errors
          </span>
        </button>
      )}
    </div>
  );
};
