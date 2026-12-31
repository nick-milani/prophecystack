'use client';

import { useMemo, useEffect, useState } from 'react';
import { useBuilderStore } from '@/lib/store';
import { useRouter } from 'next/navigation';
import { cronToHumanReadable } from '@/lib/cron-utils';

interface Trigger {
  id: string;
  triggerType: 'schedule' | 'webhook' | 'event' | 'api';
  name: string | null;
  isEnabled: boolean;
  cronExpression: string | null;
  intervalMinutes: number | null;
  webhookUrl: string | null;
  eventSource: string | null;
  environment: {
    name: string;
  };
}

// Helper to check if a step has a loop-back configured (via metadata or jumpTo in code)
const getLoopBackTarget = (
  step: { metadata?: Record<string, unknown> | null; code?: string },
  allSteps: Array<{ id: string; title: string }>
): { targetId: string | null; targetName: string | null } => {
  // Check metadata first
  if (step.metadata) {
    const meta = step.metadata as Record<string, unknown>;
    if (meta.loopBackTo && typeof meta.loopBackTo === 'string') {
      return { targetId: meta.loopBackTo, targetName: null };
    }
    if (meta.loopTo && typeof meta.loopTo === 'string') {
      return { targetId: meta.loopTo, targetName: null };
    }
    if (meta.gotoStep && typeof meta.gotoStep === 'string') {
      return { targetId: meta.gotoStep, targetName: null };
    }
  }
  
  // Check code for jumpTo('Step Name') pattern
  if (step.code) {
    // Match jumpTo('...') or jumpTo("...")
    const jumpToMatch = step.code.match(/jumpTo\s*\(\s*['"]([^'"]+)['"]\s*\)/);
    if (jumpToMatch) {
      const targetName = jumpToMatch[1];
      // Find the step with this name
      const targetStep = allSteps.find(
        (s) => s.title.toLowerCase() === targetName.toLowerCase()
      );
      if (targetStep) {
        return { targetId: targetStep.id, targetName };
      }
      // Return name even if step not found (might be a typo or future step)
      return { targetId: null, targetName };
    }
  }
  
  return { targetId: null, targetName: null };
};

export const WorkflowView = () => {
  const router = useRouter();
  const { steps, stepsLoading, currentOpenStepId, setCurrentOpenStepId, prophecyId } = useBuilderStore();
  const [triggers, setTriggers] = useState<Trigger[]>([]);
  const isPanelVisible = !!currentOpenStepId;

  // Fetch triggers for this prophecy
  useEffect(() => {
    if (!prophecyId) return;
    
    const fetchTriggers = async () => {
      try {
        const response = await fetch(`/api/prophecies/${prophecyId}/triggers`, {
          credentials: 'include',
        });
        if (response.ok) {
          const data = await response.json();
          setTriggers(data);
        }
      } catch (error) {
        console.error('Failed to fetch triggers:', error);
      }
    };
    
    fetchTriggers();
  }, [prophecyId]);

  // Group steps by parallel execution
  const groupedSteps = useMemo(() => {
    const result: Array<{ isGroup: boolean; steps: typeof steps }> = [];
    let currentGroup: typeof steps = [];
    let currentGroupId: string | undefined;

    steps.forEach((step) => {
      if (step.parallelGroupId) {
        if (step.parallelGroupId === currentGroupId) {
          currentGroup = [...currentGroup, step];
        } else {
          if (currentGroup.length > 0) {
            result.push({ isGroup: true, steps: currentGroup });
          }
          currentGroup = [step];
          currentGroupId = step.parallelGroupId;
        }
      } else {
        if (currentGroup.length > 0) {
          result.push({ isGroup: true, steps: currentGroup });
          currentGroup = [];
          currentGroupId = undefined;
        }
        result.push({ isGroup: false, steps: [step] });
      }
    });

    if (currentGroup.length > 0) {
      result.push({ isGroup: true, steps: currentGroup });
    }

    return result;
  }, [steps]);

  const getLanguageLabel = (language?: string) => {
    if (!language) return 'JS';
    if (language === 'javascript') return 'JS';
    if (language === 'typescript') return 'TS';
    if (language === 'python') return 'PY';
    if (language === 'computer-use') return 'CU';
    return 'JS';
  };

  const getStepColors = (step: typeof steps[0]) => {
    if (!step.isEnabled) {
      return {
        border: 'rgba(255,255,255,0.25)',
        bg: 'rgba(20,20,30,0.6)',
        text: '#6b6b80',
        accent: '#4a4a5a',
      };
    }
    if (step.validationStatus === 'failed') {
      return {
        border: '#ff4444',
        bg: 'rgba(255,68,68,0.08)',
        text: '#ff6b6b',
        accent: '#ff4444',
      };
    }
    if (step.validationStatus === 'validated') {
      return {
        border: '#00bfff',
        bg: 'rgba(0,191,255,0.08)',
        text: '#66d9ff',
        accent: '#00bfff',
      };
    }
    return {
      border: 'rgba(0,255,65,0.5)',
      bg: 'rgba(0,255,65,0.05)',
      text: '#f2f2ff',
      accent: '#00ff41',
    };
  };

  // Removed getStatusIcon - no icons in workflow view to preserve ASCII alignment

  // Removed getTriggerIcon - no icons in workflow view to preserve ASCII alignment

  const getTriggerDescription = (trigger: Trigger) => {
    switch (trigger.triggerType) {
      case 'schedule':
        return cronToHumanReadable(trigger.cronExpression, trigger.intervalMinutes);
      case 'webhook':
        return 'Webhook';
      case 'event':
        return trigger.eventSource || 'Event';
      case 'api':
        return 'API Call';
      default:
        return 'Trigger';
    }
  };

  // Get unique trigger types for display
  const uniqueTriggerTypes = useMemo(() => {
    const typeMap = new Map<string, { type: string; count: number; triggers: Trigger[] }>();
    triggers.forEach((t) => {
      const existing = typeMap.get(t.triggerType);
      if (existing) {
        existing.count++;
        existing.triggers.push(t);
      } else {
        typeMap.set(t.triggerType, { type: t.triggerType, count: 1, triggers: [t] });
      }
    });
    return Array.from(typeMap.values());
  }, [triggers]);

  const handleTriggerClick = () => {
    if (prophecyId) {
      router.push(`/prophecies/${prophecyId}/triggers`);
    }
  };

  // Track global step index for numbering
  let globalStepIndex = 0;

  return (
    <div
      style={{
        height: '100%',
        overflowY: 'auto',
        overflowX: 'auto',
        padding: '2rem',
        position: 'relative',
        background: 'radial-gradient(circle at top left, rgba(0,255,65,0.08), transparent 55%)',
        borderRight: isPanelVisible ? '1px solid rgba(0,255,65,0.25)' : 'none',
        minHeight: 0,
        fontFamily: '"JetBrains Mono", "Fira Code", "Consolas", monospace',
      }}
    >
      {stepsLoading ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '3rem 0',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: '40px',
              height: '40px',
              border: '3px solid rgba(0,255,65,0.3)',
              borderTop: '3px solid #00ff41',
              borderRadius: '50%',
              animation: 'spin 1s linear infinite',
              marginBottom: '1rem',
            }}
          />
          <style>{`
            @keyframes spin {
              0% { transform: rotate(0deg); }
              100% { transform: rotate(360deg); }
            }
          `}</style>
          <p style={{ color: '#9a9ab5' }}>Loading steps...</p>
        </div>
      ) : steps.length === 0 ? (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '3rem 0',
            textAlign: 'center',
          }}
        >
          <pre style={{ color: '#00ff41', fontSize: '0.8rem', marginBottom: '1rem' }}>
{`┌─────────────────────────────┐
│                             │
│     No steps defined yet    │
│                             │
└─────────────────────────────┘`}
          </pre>
          <p style={{ color: '#9a9ab5' }}>Add steps in the Steps view</p>
        </div>
      ) : (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '0',
          }}
        >
          {/* Trigger Box */}
          <TriggerBox
            triggers={triggers}
            uniqueTriggerTypes={uniqueTriggerTypes}
            getTriggerDescription={getTriggerDescription}
            onClick={handleTriggerClick}
          />

          {/* Connector from trigger to first step */}
          {steps.length > 0 && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                padding: '0',
              }}
            >
              <pre style={{ color: 'rgba(255,193,7,0.5)', margin: 0, lineHeight: 1 }}>
                {'│\n│\n▼'}
              </pre>
            </div>
          )}

          {groupedSteps.map((group, groupIndex) => {
            const startIndex = globalStepIndex;
            globalStepIndex += group.steps.length;

            return (
              <div key={groupIndex} style={{ width: '100%' }}>
                {/* Connector line from previous group */}
                {groupIndex > 0 && (
                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'center',
                      padding: '0',
                    }}
                  >
                    <pre style={{ color: 'rgba(0,255,65,0.5)', margin: 0, lineHeight: 1 }}>
                      {'│\n│\n▼'}
                    </pre>
                  </div>
                )}

                {group.isGroup ? (
                  // Parallel group - show boxes side by side
                  <div>
                    {/* Parallel indicator banner */}
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'center',
                        marginBottom: '0.5rem',
                      }}
                    >
                      <div
                        style={{
                          background: 'rgba(0,255,65,0.1)',
                          border: '1px dashed rgba(0,255,65,0.4)',
                          borderRadius: '4px',
                          padding: '0.25rem 0.75rem',
                          fontSize: '0.65rem',
                          color: '#00ff41',
                          fontFamily: 'monospace',
                          textTransform: 'uppercase',
                          letterSpacing: '0.1em',
                        }}
                      >
                        PARALLEL ({group.steps.length} steps)
                      </div>
                    </div>
                    
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'center',
                        gap: '1rem',
                        flexWrap: 'wrap',
                        padding: '0.5rem',
                        background: 'rgba(0,255,65,0.03)',
                        border: '1px dashed rgba(0,255,65,0.2)',
                        borderRadius: '8px',
                      }}
                    >
                      {group.steps.map((step, idx) => {
                        const loopBack = getLoopBackTarget(step, steps);
                        let loopBackToNumber: number | null = null;
                        let loopBackName: string | null = loopBack.targetName;
                        if (loopBack.targetId) {
                          const targetIdx = steps.findIndex((s) => s.id === loopBack.targetId);
                          if (targetIdx !== -1) {
                            loopBackToNumber = targetIdx + 1;
                            loopBackName = steps[targetIdx].title;
                          }
                        }
                        return (
                          <WorkflowBox
                            key={step.id}
                            step={step}
                            stepNumber={startIndex + idx + 1}
                            isSelected={currentOpenStepId === step.id}
                            colors={getStepColors(step)}
                            languageLabel={getLanguageLabel(step.language)}
                            onClick={() => setCurrentOpenStepId(step.id)}
                            isParallel
                            loopBackToNumber={loopBackToNumber}
                            loopBackName={loopBackName}
                          />
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  // Single step
                  (() => {
                    const step = group.steps[0];
                    const loopBack = getLoopBackTarget(step, steps);
                    let loopBackToNumber: number | null = null;
                    let loopBackName: string | null = loopBack.targetName;
                    if (loopBack.targetId) {
                      const targetIdx = steps.findIndex((s) => s.id === loopBack.targetId);
                      if (targetIdx !== -1) {
                        loopBackToNumber = targetIdx + 1;
                        loopBackName = steps[targetIdx].title;
                      }
                    }
                    return (
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'center',
                          position: 'relative',
                        }}
                      >
                        <WorkflowBox
                          step={step}
                          stepNumber={startIndex + 1}
                          isSelected={currentOpenStepId === step.id}
                          colors={getStepColors(step)}
                          languageLabel={getLanguageLabel(step.language)}
                          onClick={() => setCurrentOpenStepId(step.id)}
                          loopBackToNumber={loopBackToNumber}
                          loopBackName={loopBackName}
                        />
                      </div>
                    );
                  })()
                )}
              </div>
            );
          })}

          {/* End marker */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'center',
              padding: '0',
            }}
          >
            <pre style={{ color: 'rgba(0,255,65,0.5)', margin: 0, lineHeight: 1 }}>
              {'│\n│\n◆'}
            </pre>
          </div>
          <div
            style={{
              color: 'rgba(0,255,65,0.4)',
              fontSize: '0.7rem',
              textTransform: 'uppercase',
              letterSpacing: '0.1em',
              marginTop: '0.25rem',
            }}
          >
            END
          </div>
        </div>
      )}
    </div>
  );
};

// Individual workflow box component
interface WorkflowBoxProps {
  step: {
    id: string;
    title: string;
    description?: string;
    isEnabled: boolean;
    validationStatus: string;
    metadata?: Record<string, unknown> | null;
    code?: string;
  };
  stepNumber: number;
  isSelected: boolean;
  colors: {
    border: string;
    bg: string;
    text: string;
    accent: string;
  };
  languageLabel: string;
  onClick: () => void;
  isParallel?: boolean;
  loopBackToNumber?: number | null; // Step number to loop back to
  loopBackName?: string | null; // Name of step to loop back to
}

const WorkflowBox = ({
  step,
  stepNumber,
  isSelected,
  colors,
  languageLabel,
  onClick,
  isParallel = false,
  loopBackToNumber = null,
  loopBackName = null,
}: WorkflowBoxProps) => {
  // Truncate title if too long
  const maxTitleLength = isParallel ? 16 : 24;
  const displayTitle =
    step.title.length > maxTitleLength
      ? step.title.substring(0, maxTitleLength - 2) + '..'
      : step.title;

  // Calculate box width based on content
  const boxWidth = isParallel ? 22 : 30;
  const innerWidth = boxWidth - 2;

  // Pad or truncate to fit
  const padCenter = (str: string, len: number) => {
    if (str.length >= len) return str.substring(0, len);
    const totalPad = len - str.length;
    const leftPad = Math.floor(totalPad / 2);
    const rightPad = totalPad - leftPad;
    return ' '.repeat(leftPad) + str + ' '.repeat(rightPad);
  };

  const padLeft = (str: string, len: number) => {
    if (str.length >= len) return str.substring(0, len);
    return str + ' '.repeat(len - str.length);
  };

  const padRight = (str: string, len: number) => {
    if (str.length >= len) return str.substring(0, len);
    return ' '.repeat(len - str.length) + str;
  };

  // Build the ASCII box
  const topBorder = '╔' + '═'.repeat(innerWidth) + '╗';
  const bottomBorder = '╚' + '═'.repeat(innerWidth) + '╝';
  const emptyLine = '║' + ' '.repeat(innerWidth) + '║';

  // Header line: step number and language
  const headerLeft = ` #${stepNumber}`;
  const headerRight = `[${languageLabel}] `;
  const headerPadding = innerWidth - headerLeft.length - headerRight.length;
  const headerLine = '║' + headerLeft + ' '.repeat(Math.max(0, headerPadding)) + headerRight + '║';

  // Title line
  const titleLine = '║' + padCenter(displayTitle, innerWidth) + '║';

  // Status line (no icon to preserve ASCII alignment)
  const statusText = step.isEnabled
    ? step.validationStatus === 'validated'
      ? 'PASSED'
      : step.validationStatus === 'failed'
      ? 'FAILED'
      : 'READY'
    : 'DISABLED';
  const statusLine = '║' + padCenter(statusText, innerWidth) + '║';

  // Divider
  const divider = '╟' + '─'.repeat(innerWidth) + '╢';

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.5rem',
      }}
    >
      <div
        onClick={onClick}
        style={{
          cursor: 'pointer',
          transition: 'all 0.2s ease',
          transform: isSelected ? 'scale(1.02)' : 'scale(1)',
          filter: isSelected ? `drop-shadow(0 0 8px ${colors.accent})` : 'none',
        }}
        onMouseEnter={(e) => {
          if (!isSelected) {
            e.currentTarget.style.filter = `drop-shadow(0 0 4px ${colors.accent})`;
          }
        }}
        onMouseLeave={(e) => {
          if (!isSelected) {
            e.currentTarget.style.filter = 'none';
          }
        }}
      >
        <pre
          style={{
            margin: 0,
            padding: '0.25rem',
            color: colors.text,
            background: colors.bg,
            borderRadius: '4px',
            fontSize: isParallel ? '0.7rem' : '0.75rem',
            lineHeight: 1.3,
            border: isSelected ? `2px solid ${colors.accent}` : `1px solid ${colors.border}`,
            boxShadow: isSelected
              ? `0 0 16px ${colors.accent}40, inset 0 0 20px ${colors.accent}10`
              : `inset 0 0 20px ${colors.bg}`,
          }}
        >
          <span style={{ color: colors.accent }}>{topBorder}</span>
          {'\n'}
          <span style={{ color: colors.border }}>{headerLine}</span>
          {'\n'}
          <span style={{ color: colors.accent }}>{divider}</span>
          {'\n'}
          <span style={{ color: colors.text, fontWeight: 600 }}>{titleLine}</span>
          {'\n'}
          <span style={{ color: colors.accent }}>{divider}</span>
          {'\n'}
          <span style={{ color: colors.accent }}>{statusLine}</span>
          {'\n'}
          <span style={{ color: colors.accent }}>{bottomBorder}</span>
        </pre>
      </div>
      
      {/* Loop-back indicator */}
      {(loopBackToNumber || loopBackName) && !isParallel && (
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            color: '#ff9800',
            fontSize: '0.7rem',
            fontFamily: 'monospace',
          }}
          title={loopBackToNumber ? `Loops back to step #${loopBackToNumber}: ${loopBackName || ''}` : `Loops to: ${loopBackName}`}
        >
          <pre
            style={{
              margin: 0,
              lineHeight: 1,
              color: '#ff9800',
            }}
          >
{`  ╭──╮
  │  │
◄─╯  │
     │
  ↑  │
  ╰──╯`}
          </pre>
          <span style={{ 
            fontSize: '0.6rem', 
            marginTop: '0.25rem',
            maxWidth: '80px',
            textOverflow: 'ellipsis',
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            textAlign: 'center',
          }}>
            {loopBackToNumber ? `→ #${loopBackToNumber}` : `→ ${loopBackName}`}
          </span>
        </div>
      )}
    </div>
  );
};

// Trigger box component
interface TriggerBoxProps {
  triggers: Trigger[];
  uniqueTriggerTypes: { type: string; count: number; triggers: Trigger[] }[];
  getTriggerDescription: (trigger: Trigger) => string;
  onClick: () => void;
}

const TriggerBox = ({
  triggers,
  uniqueTriggerTypes,
  getTriggerDescription,
  onClick,
}: TriggerBoxProps) => {
  const colors = {
    border: 'rgba(255,193,7,0.5)',
    bg: 'rgba(255,193,7,0.08)',
    text: '#ffc107',
    accent: '#ffc107',
    muted: 'rgba(255,193,7,0.6)',
  };

  const boxWidth = 30;
  const innerWidth = boxWidth - 2;

  const padCenter = (str: string, len: number) => {
    if (str.length >= len) return str.substring(0, len);
    const totalPad = len - str.length;
    const leftPad = Math.floor(totalPad / 2);
    const rightPad = totalPad - leftPad;
    return ' '.repeat(leftPad) + str + ' '.repeat(rightPad);
  };

  // Build the ASCII box
  const topBorder = '╔' + '═'.repeat(innerWidth) + '╗';
  const bottomBorder = '╚' + '═'.repeat(innerWidth) + '╝';
  const divider = '╟' + '─'.repeat(innerWidth) + '╢';

  // Header line (no icon to preserve ASCII alignment)
  const headerLine = '║' + padCenter('TRIGGERS', innerWidth) + '║';

  // Content lines based on triggers
  let contentLines: string[] = [];
  
  if (triggers.length === 0) {
    contentLines = [
      '║' + padCenter('No triggers', innerWidth) + '║',
      '║' + padCenter('configured', innerWidth) + '║',
    ];
  } else if (uniqueTriggerTypes.length === 1) {
    const t = uniqueTriggerTypes[0];
    const desc = getTriggerDescription(t.triggers[0]);
    contentLines = [
      '║' + padCenter(t.type.toUpperCase(), innerWidth) + '║',
      '║' + padCenter(desc, innerWidth) + '║',
    ];
    if (t.count > 1) {
      contentLines.push('║' + padCenter(`(${t.count} environments)`, innerWidth) + '║');
    }
  } else {
    // Multiple trigger types
    uniqueTriggerTypes.slice(0, 2).forEach((t) => {
      const suffix = t.count > 1 ? ` ×${t.count}` : '';
      contentLines.push('║' + padCenter(`${t.type}${suffix}`, innerWidth) + '║');
    });
    if (uniqueTriggerTypes.length > 2) {
      contentLines.push('║' + padCenter(`+${uniqueTriggerTypes.length - 2} more...`, innerWidth) + '║');
    }
  }

  // Status line
  const activeCount = triggers.filter((t) => t.isEnabled).length;
  const statusText = triggers.length === 0 
    ? 'Click to add' 
    : `${activeCount}/${triggers.length} active`;
  const statusLine = '║' + padCenter(statusText, innerWidth) + '║';

  return (
    <div
      onClick={onClick}
      style={{
        cursor: 'pointer',
        transition: 'all 0.2s ease',
        marginBottom: '0.5rem',
      }}
      onMouseEnter={(e) => {
        e.currentTarget.style.filter = `drop-shadow(0 0 6px ${colors.accent})`;
        e.currentTarget.style.transform = 'scale(1.02)';
      }}
      onMouseLeave={(e) => {
        e.currentTarget.style.filter = 'none';
        e.currentTarget.style.transform = 'scale(1)';
      }}
    >
      <pre
        style={{
          margin: 0,
          padding: '0.25rem',
          color: colors.text,
          background: colors.bg,
          borderRadius: '4px',
          fontSize: '0.75rem',
          lineHeight: 1.3,
          border: `1px solid ${colors.border}`,
          boxShadow: `inset 0 0 20px ${colors.bg}`,
          fontFamily: '"JetBrains Mono", "Fira Code", "Consolas", monospace',
        }}
      >
        <span style={{ color: colors.accent }}>{topBorder}</span>
        {'\n'}
        <span style={{ color: colors.text, fontWeight: 600 }}>{headerLine}</span>
        {'\n'}
        <span style={{ color: colors.accent }}>{divider}</span>
        {'\n'}
        {contentLines.map((line, i) => (
          <span key={i}>
            <span style={{ color: colors.muted }}>{line}</span>
            {'\n'}
          </span>
        ))}
        <span style={{ color: colors.accent }}>{divider}</span>
        {'\n'}
        <span style={{ color: colors.muted }}>{statusLine}</span>
        {'\n'}
        <span style={{ color: colors.accent }}>{bottomBorder}</span>
      </pre>
    </div>
  );
};
