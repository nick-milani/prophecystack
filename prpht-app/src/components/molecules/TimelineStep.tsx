'use client';

import { ProphecyStep } from '@/lib/store';

interface TimelineStepProps {
  step: ProphecyStep;
  isOpen: boolean;
  onOpenStep: () => void;
  onToggleEnabled: () => void;
  onToggleParallel: () => void;
  onTestStep: () => void;
  onDeleteStep?: () => void;
  isFirstStep?: boolean;
  isTesting?: boolean;
  dragListeners?: any;
}

export const TimelineStep = ({
  step,
  isOpen,
  onOpenStep,
  onToggleEnabled,
  onToggleParallel,
  onTestStep,
  onDeleteStep,
  isFirstStep = false,
  isTesting = false,
  dragListeners,
}: TimelineStepProps) => {
  const getStatusIcon = () => {
    if (isTesting) return '⋯';
    if (step.validationStatus === 'validated') return '✓';
    if (step.validationStatus === 'failed') return '✕';
    return '▶';
  };

  const getLanguageLabel = () => {
    if (!step.language) return 'JS'; // Default to JS if undefined
    if (step.language === 'javascript') return 'JS';
    if (step.language === 'typescript') return 'TS';
    if (step.language === 'python') return 'PY';
    if (step.language === 'computer-use') return 'CU';
    // Exhaustive check - all language types handled above
    return 'JS';
  };

  const getStepNumberStyles = () => {
    if (!step.isEnabled) {
      return {
        borderColor: 'rgba(255,255,255,0.35)',
        background: '#09090f',
        color: '#9a9ab5',
      };
    }
    if (step.validationStatus === 'failed') {
      return {
        borderColor: '#ff4444',
        background: 'rgba(255,68,68,0.12)',
        color: '#ff4444',
      };
    }
    if (step.validationStatus === 'validated') {
      return {
        borderColor: '#00bfff',
        background: 'rgba(0,191,255,0.12)',
        color: '#00bfff',
      };
    }
    return {
      borderColor: 'rgba(0,255,65,0.6)',
      background: '#111',
      color: '#f2f2ff',
    };
  };

  const getControlStyles = (type: 'enabled' | 'validation' | 'parallel') => {
    const base = {
      width: '28px',
      height: '28px',
      borderWidth: '1px',
      borderStyle: 'solid',
      borderColor: 'rgba(255,255,255,0.2)',
      background: 'rgba(0,0,0,0.5)',
      borderRadius: '8px',
      color: '#f2f2ff',
      cursor: 'pointer',
      display: 'grid',
      placeItems: 'center',
      fontSize: '0.85rem',
      transition: '0.2s ease',
      position: 'relative' as const,
    };

    if (type === 'enabled') {
      if (step.isEnabled) {
        return {
          ...base,
          fontSize: '1rem',
          fontWeight: 700,
          background: 'rgba(0,247,160,0.2)',
          borderColor: 'rgba(0,247,160,0.5)',
          color: '#00f7a0',
        };
      } else {
        return {
          ...base,
          fontSize: '1rem',
          fontWeight: 700,
          background: 'rgba(255,0,0,0.2)',
          borderColor: 'rgba(255,0,0,0.4)',
          color: '#FF0000',
        };
      }
    }

    if (type === 'validation') {
      if (step.validationStatus === 'validated') {
        return {
          ...base,
          background: 'rgba(0,191,255,0.15)',
          borderColor: '#00bfff',
          color: '#00bfff',
          fontSize: '0.75rem',
        };
      }
      if (step.validationStatus === 'failed') {
        return {
          ...base,
          background: 'rgba(255,68,68,0.15)',
          borderColor: '#ff4444',
          color: '#ff4444',
          fontSize: '0.75rem',
        };
      }
      return {
        ...base,
        fontSize: '0.55rem',
      };
    }

    if (type === 'parallel') {
      if (step.parallelGroupId) {
        return {
          ...base,
          background: 'rgba(0,255,65,0.2)',
          borderColor: '#00ff41',
          color: '#00ff41',
        };
      }
      return base;
    }

    return base;
  };

  const stepNumberStyles = getStepNumberStyles();
  const enabledStyles = getControlStyles('enabled');
  const validationStyles = getControlStyles('validation');
  const parallelStyles = getControlStyles('parallel');

  return (
    <article
      onClick={(e) => {
        // Don't open step if clicking on a button or control
        const target = e.target as HTMLElement;
        if (target.tagName === 'BUTTON' || target.closest('button')) {
          return;
        }
        onOpenStep();
      }}
      style={{
        position: 'relative',
        padding: '1.25rem 1rem 1.5rem 3rem',
        marginLeft: '-2rem',
        marginRight: '-2rem',
        marginBottom: '0.5rem',
        paddingLeft: '3rem',
        paddingRight: '2rem',
        cursor: 'grab',
        borderRadius: isOpen ? '0' : '12px',
        transition: 'background 0.2s ease, transform 0.2s ease, opacity 0.2s ease, border-radius 0.2s ease',
        userSelect: 'none',
        background: isOpen ? 'rgba(0,255,65,0.05)' : 'transparent',
        opacity: !step.isEnabled ? 0.4 : 1,
      }}
      onMouseEnter={(e) => {
        if (!isOpen) {
          e.currentTarget.style.background = 'rgba(0,255,65,0.03)';
        }
      }}
      onMouseLeave={(e) => {
        if (!isOpen) {
          e.currentTarget.style.background = 'transparent';
        }
      }}
    >
      {/* Drag Handle (visual indicator only, drag works from anywhere) */}
      <div
        className="drag-handle"
        style={{
          position: 'absolute',
          left: '-1rem',
          top: '0.95rem',
          width: '28px',
          height: '28px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'grab',
          color: '#9a9ab5',
          opacity: 0.3,
          transition: 'opacity 0.2s ease',
          fontSize: '0.95rem',
          lineHeight: 1,
          zIndex: 10,
          pointerEvents: 'none' as const, // Don't interfere with drag
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.opacity = '1';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.opacity = '0.3';
        }}
      >
        ⋮⋮
      </div>

      {/* Step Number Circle (::before equivalent) */}
      <div
        style={{
          content: `"${step.stepLabel}"`,
          position: 'absolute',
          left: '0.5rem',
          top: '0.95rem',
          width: '32px',
          height: '32px',
          borderRadius: '50%',
          border: `2px solid ${stepNumberStyles.borderColor}`,
          background: stepNumberStyles.background,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '0.75rem',
          fontWeight: 600,
          letterSpacing: '0.02em',
          textTransform: 'uppercase',
          color: stepNumberStyles.color,
        }}
      >
        {step.stepLabel}
      </div>

      {/* Controls */}
      <div
        style={{
          position: 'absolute',
          right: '0.75rem',
          top: '0.75rem',
          display: 'flex',
          flexDirection: 'row',
          gap: '0.4rem',
          zIndex: 30,
          pointerEvents: 'auto' as const,
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
        }}
        onMouseDown={(e) => {
          e.stopPropagation();
        }}
      >
        {/* Enable/Disable Toggle */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onToggleEnabled();
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
          }}
          onMouseDown={(e) => {
            e.stopPropagation();
          }}
          style={{
            ...enabledStyles,
            pointerEvents: 'auto' as const,
            zIndex: 20,
          }}
          onMouseEnter={(e) => {
            if (step.isEnabled) {
              e.currentTarget.style.background = 'rgba(0,247,160,0.3)';
              e.currentTarget.style.borderColor = '#00f7a0';
            } else {
              e.currentTarget.style.background = 'rgba(255,0,0,0.3)';
              e.currentTarget.style.borderColor = '#FF0000';
            }
            e.currentTarget.style.transform = 'scale(1.05)';
          }}
          onMouseLeave={(e) => {
            if (step.isEnabled) {
              e.currentTarget.style.background = 'rgba(0,247,160,0.2)';
              e.currentTarget.style.borderColor = 'rgba(0,247,160,0.5)';
            } else {
              e.currentTarget.style.background = 'rgba(255,0,0,0.2)';
              e.currentTarget.style.borderColor = 'rgba(255,0,0,0.4)';
            }
            e.currentTarget.style.transform = 'scale(1)';
          }}
          title={step.isEnabled ? 'Step enabled - click to disable' : 'Step disabled - click to enable'}
        >
          ●
        </button>

        {/* Test/Validation Button */}
        <button
          data-onboarding="test-step-btn"
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onTestStep();
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
          }}
          onMouseDown={(e) => {
            e.stopPropagation();
          }}
          disabled={!step.isEnabled || isTesting}
          style={{
            ...validationStyles,
            opacity: !step.isEnabled || isTesting ? 0.3 : 1,
            cursor: !step.isEnabled || isTesting ? 'not-allowed' : 'pointer',
            pointerEvents: !step.isEnabled || isTesting ? 'none' : ('auto' as const),
            zIndex: 20,
          }}
          onMouseEnter={(e) => {
            if (step.isEnabled && !isTesting) {
              if (step.validationStatus === 'validated') {
                e.currentTarget.style.background = 'rgba(0,191,255,0.25)';
              } else if (step.validationStatus === 'failed') {
                e.currentTarget.style.background = 'rgba(255,68,68,0.25)';
              } else {
                e.currentTarget.style.background = 'rgba(0,255,65,0.15)';
                e.currentTarget.style.borderColor = 'rgba(0,255,65,0.4)';
              }
              e.currentTarget.style.transform = 'scale(1.05)';
            }
          }}
          onMouseLeave={(e) => {
            if (step.isEnabled && !isTesting) {
              if (step.validationStatus === 'validated') {
                e.currentTarget.style.background = 'rgba(0,191,255,0.15)';
              } else if (step.validationStatus === 'failed') {
                e.currentTarget.style.background = 'rgba(255,68,68,0.15)';
              } else {
                e.currentTarget.style.background = 'rgba(0,0,0,0.5)';
                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)';
              }
              e.currentTarget.style.transform = 'scale(1)';
            }
          }}
          title={
            !step.isEnabled
              ? 'Enable step to test'
              : isTesting
              ? 'Testing...'
              : step.validationStatus === 'validated'
              ? 'Test passed - click to retry'
              : step.validationStatus === 'failed'
              ? 'Test failed - click to retry'
              : 'Test this step (dry run)'
          }
        >
          {getStatusIcon()}
        </button>

        {/* Parallel Toggle */}
        <button
          onClick={(e) => {
            e.stopPropagation();
            e.preventDefault();
            onToggleParallel();
          }}
          onPointerDown={(e) => {
            e.stopPropagation();
          }}
          onMouseDown={(e) => {
            e.stopPropagation();
          }}
          disabled={isFirstStep}
          style={{
            ...parallelStyles,
            opacity: isFirstStep ? 0.3 : 1,
            cursor: isFirstStep ? 'not-allowed' : 'pointer',
            pointerEvents: isFirstStep ? 'none' : ('auto' as const),
            zIndex: 20,
          }}
          onMouseEnter={(e) => {
            if (!isFirstStep) {
              if (step.parallelGroupId) {
                e.currentTarget.style.background = 'rgba(0,255,65,0.3)';
              } else {
                e.currentTarget.style.background = 'rgba(0,255,65,0.15)';
                e.currentTarget.style.borderColor = 'rgba(0,255,65,0.4)';
              }
              e.currentTarget.style.transform = 'scale(1.05)';
            }
          }}
          onMouseLeave={(e) => {
            if (!isFirstStep) {
              if (step.parallelGroupId) {
                e.currentTarget.style.background = 'rgba(0,255,65,0.2)';
              } else {
                e.currentTarget.style.background = 'rgba(0,0,0,0.5)';
                e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)';
              }
              e.currentTarget.style.transform = 'scale(1)';
            }
          }}
          title={
            isFirstStep
              ? 'First step cannot be parallel'
              : step.parallelGroupId
              ? 'Remove from parallel group'
              : 'Run in parallel with previous step'
          }
        >
          ⚡
        </button>

        {/* Delete Button */}
        {onDeleteStep && (
          <button
            onClick={(e) => {
              e.stopPropagation();
              e.preventDefault();
              if (confirm(`Delete step "${step.title}"?`)) {
                onDeleteStep();
              }
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
            }}
            onMouseDown={(e) => {
              e.stopPropagation();
            }}
            style={{
              width: '28px',
              height: '28px',
              borderWidth: '1px',
              borderStyle: 'solid',
              borderColor: 'rgba(255,68,68,0.3)',
              background: 'rgba(255,68,68,0.1)',
              borderRadius: '8px',
              color: '#ff6666',
              cursor: 'pointer',
              display: 'grid',
              placeItems: 'center',
              fontSize: '0.85rem',
              transition: '0.2s ease',
              pointerEvents: 'auto' as const,
              zIndex: 20,
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(255,68,68,0.25)';
              e.currentTarget.style.borderColor = 'rgba(255,68,68,0.6)';
              e.currentTarget.style.transform = 'scale(1.05)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(255,68,68,0.1)';
              e.currentTarget.style.borderColor = 'rgba(255,68,68,0.3)';
              e.currentTarget.style.transform = 'scale(1)';
            }}
            title="Delete this step"
          >
            🗑
          </button>
        )}
      </div>

      {/* Timeline Meta */}
      <div
        style={{
          fontSize: '0.75rem',
          textTransform: 'uppercase',
          letterSpacing: '0.08em',
          color: '#9a9ab5',
          marginBottom: '0.2rem',
        }}
      >
        Step {step.stepLabel} · {getLanguageLabel()}
      </div>

      {/* Title */}
      <h4
        style={{
          fontSize: '1rem',
          marginBottom: '0.25rem',
          color: '#f2f2ff',
          fontWeight: 600,
        }}
      >
        {step.title}
      </h4>

      {/* Description */}
      {step.description && (
        <p
          style={{
            fontSize: '0.875rem',
            color: '#9a9ab5',
            lineHeight: 1.5,
            opacity: !step.isEnabled ? 0.6 : 1,
          }}
        >
          {step.description}
        </p>
      )}

      {/* Disabled Overlay */}
      {!step.isEnabled && (
        <div
          style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            background: 'rgba(0,0,0,0.85)',
            padding: '0.5rem 1rem',
            borderRadius: '8px',
            fontSize: '0.75rem',
            fontWeight: 700,
            letterSpacing: '0.1em',
            color: '#ff4444',
            border: '1px solid rgba(255,68,68,0.4)',
            pointerEvents: 'none',
            zIndex: 10,
            textTransform: 'uppercase',
          }}
        >
          DISABLED
        </div>
      )}
    </article>
  );
};
