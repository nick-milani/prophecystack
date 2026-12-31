'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
// import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useAgentStore, useWorkspaceStore, useBuilderStore, useMascotStore, AgentMessage, ContextChip } from '@/lib/store';
import { streamAgentChat } from '@/lib/api/agent';
import { useSpeechRecognition } from '@/hooks/useSpeechRecognition';
import { UserAvatar } from '@/components/molecules/UserAvatar';

// =============================================================================
// 3D HEAD - COMMENTED OUT FOR NOW (keeping for potential future use)
// =============================================================================
// Dynamically import Head3D and TypingDetector to avoid SSR issues with Three.js
// const Head3D = dynamic(() => import('@/components/3d/Head3D').then(mod => ({ default: mod.Head3D })), {
//   ssr: false,
//   loading: () => (
//     <div style={{ 
//       width: '100%', 
//       height: '100%', 
//       display: 'flex', 
//       alignItems: 'center', 
//       justifyContent: 'center',
//       background: 'transparent',
//     }}>
//       {/* Small loading spinner */}
//       <div style={{
//         width: '16px',
//         height: '16px',
//         borderRadius: '50%',
//         border: '2px solid rgba(0,255,65,0.2)',
//         borderTopColor: '#00ff41',
//         animation: 'spin 0.8s linear infinite',
//       }} />
//     </div>
//   ),
// });

// const TypingDetector = dynamic(
//   () => import('@/components/3d/TypingDetector').then(mod => ({ default: mod.TypingDetector })),
//   { ssr: false }
// );
// =============================================================================

// Expandable details section for agent thinking and tool execution
const AgentDetailsSection = ({ message }: { message: AgentMessage }) => {
  const [isExpanded, setIsExpanded] = useState(false);

  // Only show if there's something to expand (thinking, tool calls, or agent type)
  const hasDetails = 
    message.content === '...' || // Currently thinking
    message.agentType || 
    (message.toolCalls && message.toolCalls.length > 0) ||
    (message.toolResults && message.toolResults.length > 0);

  if (!hasDetails) return null;

  const toolCallCount = message.toolCalls?.length || 0;
  const toolResultCount = message.toolResults?.length || 0;
  const successCount = message.toolResults?.filter((tr: any) => tr.success).length || 0;
  const failureCount = toolResultCount - successCount;

  return (
    <div style={{ marginTop: '0.75rem' }}>
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.5rem 0.75rem',
          background: 'rgba(0, 0, 0, 0.3)',
          border: '1px solid rgba(0, 255, 65, 0.2)',
          borderRadius: '6px',
          color: '#9a9ab5',
          fontSize: '0.75rem',
          cursor: 'pointer',
          transition: 'all 0.2s ease',
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.4)';
          e.currentTarget.style.color = '#00ff41';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.2)';
          e.currentTarget.style.color = '#9a9ab5';
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span>{isExpanded ? '▼' : '▶'}</span>
          <span>
            {message.content === '...' ? 'Thinking' : 'Details'}
            {message.agentType && ` • ${message.agentType}`}
            {toolCallCount > 0 && ` • ${toolCallCount} tool${toolCallCount !== 1 ? 's' : ''}`}
            {toolResultCount > 0 && ` • ${successCount}✓${failureCount > 0 ? ` ${failureCount}✗` : ''}`}
          </span>
        </span>
      </button>

      {isExpanded && (
        <div
          style={{
            marginTop: '0.5rem',
            padding: '0.75rem',
            background: 'rgba(0, 0, 0, 0.4)',
            border: '1px solid rgba(0, 255, 65, 0.2)',
            borderRadius: '6px',
            fontSize: '0.75rem',
            color: '#9a9ab5',
          }}
        >
          {/* Thinking status (when no other data) */}
          {message.content === '...' && !message.agentType && (!message.toolCalls || message.toolCalls.length === 0) && (!message.toolResults || message.toolResults.length === 0) && (
            <div style={{ color: '#9a9ab5', fontStyle: 'italic' }}>
              Agent is processing your request...
            </div>
          )}

          {/* Agent Type */}
          {message.agentType && (
            <div style={{ marginBottom: '0.75rem' }}>
              <div style={{ fontWeight: 600, color: '#00ff41', marginBottom: '0.25rem' }}>
                Agent
              </div>
              <div style={{ color: '#f2f2ff' }}>{message.agentType}</div>
            </div>
          )}

          {/* Tool Calls */}
          {message.toolCalls && message.toolCalls.length > 0 && (
            <div style={{ marginBottom: '0.75rem' }}>
              <div style={{ fontWeight: 600, color: '#00ff41', marginBottom: '0.5rem' }}>
                Tool Calls ({message.toolCalls.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {message.toolCalls.map((toolCall: any, idx: number) => (
                  <div
                    key={idx}
                    style={{
                      padding: '0.5rem',
                      background: 'rgba(0, 0, 0, 0.3)',
                      borderRadius: '4px',
                      border: '1px solid rgba(0, 255, 65, 0.15)',
                    }}
                  >
                    <div style={{ color: '#00ff41', fontWeight: 500, marginBottom: '0.25rem' }}>
                      {toolCall.name || 'unknown'}
                    </div>
                    {toolCall.arguments && (
                      <pre
                        style={{
                          margin: 0,
                          fontSize: '0.7rem',
                          color: '#9a9ab5',
                          overflow: 'auto',
                          maxHeight: '150px',
                          fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                        }}
                      >
                        {JSON.stringify(toolCall.arguments, null, 2)}
                      </pre>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Tool Results */}
          {message.toolResults && message.toolResults.length > 0 && (
            <div>
              <div style={{ fontWeight: 600, color: '#00ff41', marginBottom: '0.5rem' }}>
                Tool Results ({message.toolResults.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                {message.toolResults.map((result: any, idx: number) => (
                  <div
                    key={idx}
                    style={{
                      padding: '0.5rem',
                      background: result.success 
                        ? 'rgba(0, 255, 65, 0.05)' 
                        : 'rgba(239, 68, 68, 0.1)',
                      borderRadius: '4px',
                      border: `1px solid ${result.success ? 'rgba(0, 255, 65, 0.2)' : 'rgba(239, 68, 68, 0.3)'}`,
                    }}
                  >
                    <div style={{ 
                      display: 'flex', 
                      alignItems: 'center', 
                      gap: '0.5rem',
                      marginBottom: result.result || result.error ? '0.25rem' : 0,
                    }}>
                      <span style={{ 
                        color: result.success ? '#00ff41' : '#ef4444',
                        fontWeight: 600,
                      }}>
                        {result.success ? '✓' : '✗'}
                      </span>
                      <span style={{ 
                        color: result.success ? '#00ff41' : '#ef4444',
                        fontWeight: 500,
                      }}>
                        {result.name || 'unknown'}
                      </span>
                    </div>
                    {result.error && (
                      <div style={{ 
                        color: '#ef4444', 
                        fontSize: '0.7rem',
                        marginTop: '0.25rem',
                        fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                      }}>
                        {result.error}
                      </div>
                    )}
                    {result.result && typeof result.result === 'object' && (
                      <pre
                        style={{
                          margin: '0.25rem 0 0 0',
                          fontSize: '0.7rem',
                          color: '#9a9ab5',
                          overflow: 'auto',
                          maxHeight: '150px',
                          fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                        }}
                      >
                        {JSON.stringify(result.result, null, 2)}
                      </pre>
                    )}
                    {result.result && typeof result.result !== 'object' && (
                      <div style={{ 
                        color: '#f2f2ff', 
                        fontSize: '0.7rem',
                        marginTop: '0.25rem',
                      }}>
                        {String(result.result)}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

// Thinking indicator component with animated dots and status text
const ThinkingIndicator = () => {
  const [thinkingPhrase, setThinkingPhrase] = useState(0);
  const phrases = [
    'Thinking',
    'Analyzing request',
    'Gathering context',
    'Processing',
    'Working on it',
  ];

  useEffect(() => {
    const interval = setInterval(() => {
      setThinkingPhrase(prev => (prev + 1) % phrases.length);
    }, 2500);
    return () => clearInterval(interval);
  }, [phrases.length]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <span style={{ color: '#00ff41', fontWeight: 500 }}>{phrases[thinkingPhrase]}</span>
        <span className="thinking-dots" style={{ display: 'inline-flex', gap: '3px' }}>
          <span className="thinking-dot" style={{ 
            width: '6px', 
            height: '6px', 
            borderRadius: '50%', 
            background: '#00ff41',
            animation: 'thinkingBounce 1.4s ease-in-out infinite',
            animationDelay: '0s',
          }} />
          <span className="thinking-dot" style={{ 
            width: '6px', 
            height: '6px', 
            borderRadius: '50%', 
            background: '#00ff41',
            animation: 'thinkingBounce 1.4s ease-in-out infinite',
            animationDelay: '0.2s',
          }} />
          <span className="thinking-dot" style={{ 
            width: '6px', 
            height: '6px', 
            borderRadius: '50%', 
            background: '#00ff41',
            animation: 'thinkingBounce 1.4s ease-in-out infinite',
            animationDelay: '0.4s',
          }} />
        </span>
      </div>
      <div style={{ 
        fontSize: '0.75rem', 
        color: '#9a9ab5',
        display: 'flex',
        alignItems: 'center',
        gap: '0.5rem',
      }}>
        <span className="thinking-spinner" style={{
          width: '12px',
          height: '12px',
          border: '2px solid rgba(0,255,65,0.2)',
          borderTop: '2px solid #00ff41',
          borderRadius: '50%',
          animation: 'spin 1s linear infinite',
        }} />
        <span>Agent is working...</span>
      </div>
      <style jsx global>{`
        @keyframes thinkingBounce {
          0%, 80%, 100% { 
            transform: translateY(0);
            opacity: 0.4;
          }
          40% { 
            transform: translateY(-6px);
            opacity: 1;
          }
        }
        @keyframes spin {
          0% { transform: rotate(0deg); }
          100% { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  );
};

// Types for context picker
interface ProphecyOption {
  id: string;
  name: string;
  steps: { id: string; name: string; label: string; order: number }[];
}

export const AgentView = () => {
  const router = useRouter();
  const { 
    chatHistory, 
    addMessage, 
    clearChat, 
    setMode,
    contextChips,
    contextSentInMessage,
    markContextSent,
    removeContextChip,
    clearContextChips,
    addContextChip,
    pendingMessage,
    setPendingMessage,
  } = useAgentStore();
  const { currentWorkspace } = useWorkspaceStore();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [inputValue, setInputValue] = useState('');
  const formRef = useRef<HTMLFormElement>(null);
  const chatContainerRef = useRef<HTMLDivElement>(null);
  const isAtBottomRef = useRef(true);
  const abortControllerRef = useRef<AbortController | null>(null);
  const pendingMessageProcessedRef = useRef<string | null>(null);
  
  // Speech recognition for voice input
  const {
    isListening,
    isSupported: isSpeechSupported,
    interimTranscript,
    toggleListening,
    resetTranscript,
  } = useSpeechRecognition({
    onTranscript: (transcript, isFinal) => {
      setInputValue(transcript);
      // Set head to listening state while speaking
      if (!isFinal) {
        useMascotStore.getState().setHeadState('listening');
      }
    },
    onEnd: () => {
      // Return head to idle when done speaking
      useMascotStore.getState().setHeadState('idle');
    },
    onError: (error) => {
      console.error('Speech recognition error:', error);
      useMascotStore.getState().setHeadState('idle');
    },
  });
  
  // Context picker state
  const [showContextPicker, setShowContextPicker] = useState(false);
  const [prophecies, setProphecies] = useState<ProphecyOption[]>([]);
  const [loadingProphecies, setLoadingProphecies] = useState(false);
  const [selectedProphecy, setSelectedProphecy] = useState<string>('');
  const [selectedStep, setSelectedStep] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const contextPickerRef = useRef<HTMLDivElement>(null);

  // Check if user is at the bottom of the scroll
  const checkIfAtBottom = useCallback(() => {
    const container = chatContainerRef.current;
    if (!container) return true;
    const threshold = 50; // pixels from bottom to consider "at bottom"
    return container.scrollHeight - container.scrollTop - container.clientHeight < threshold;
  }, []);

  // Scroll to bottom
  const scrollToBottom = useCallback(() => {
    const container = chatContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }, []);

  // Handle scroll events to track if user is at bottom
  const handleScroll = useCallback(() => {
    isAtBottomRef.current = checkIfAtBottom();
  }, [checkIfAtBottom]);

  // Auto-scroll when chat history changes (if user was at bottom)
  useEffect(() => {
    if (isAtBottomRef.current) {
      // Use requestAnimationFrame to ensure DOM has updated
      requestAnimationFrame(() => {
        scrollToBottom();
      });
    }
  }, [chatHistory, scrollToBottom]);

  // Fetch prophecies when context picker opens
  useEffect(() => {
    if (showContextPicker && prophecies.length === 0 && !loadingProphecies) {
      setLoadingProphecies(true);
      fetch('/api/prophecies')
        .then(res => res.json())
        .then(async (data) => {
          // API returns array directly, not { prophecies: [...] }
          const prophecyList = Array.isArray(data) ? data : (data.prophecies || []);
          
          // Fetch steps for each prophecy
          const propheciesWithSteps = await Promise.all(
            prophecyList.map(async (p: any) => {
              try {
                const stepsRes = await fetch(`/api/prophecies/${p.id}/steps`);
                const stepsData = await stepsRes.json();
                
                // Calculate step labels (1, 2a, 2b, 3, etc.) based on parallelGroupId
                const sortedSteps = Array.isArray(stepsData) 
                  ? [...stepsData].sort((a, b) => (a.stepOrder ?? 0) - (b.stepOrder ?? 0))
                  : [];
                
                let stepNumber = 1;
                const processedGroupIds = new Set<string>();
                const groupLabels: Record<string, { baseNumber: number; stepIndices: Record<string, number> }> = {};
                
                const labeledSteps = sortedSteps.map((s: any) => {
                  const stepName = s.stepName || s.step_name || s.title || s.name || 'Untitled Step';
                  let label: string;
                  
                  if (s.parallelGroupId) {
                    if (!processedGroupIds.has(s.parallelGroupId)) {
                      // Find all steps in this parallel group
                      const parallelSteps = sortedSteps.filter((ps: any) => ps.parallelGroupId === s.parallelGroupId);
                      
                      if (parallelSteps.length === 1) {
                        label = String(stepNumber);
                        stepNumber++;
                      } else {
                        // Multiple parallel steps - use letters (2a, 2b, etc.)
                        const stepIndices: Record<string, number> = {};
                        parallelSteps.forEach((ps: any, idx: number) => {
                          stepIndices[ps.id] = idx;
                        });
                        
                        groupLabels[s.parallelGroupId] = {
                          baseNumber: stepNumber,
                          stepIndices,
                        };
                        processedGroupIds.add(s.parallelGroupId);
                        stepNumber++;
                        
                        const letterIndex = stepIndices[s.id];
                        label = `${groupLabels[s.parallelGroupId].baseNumber}${String.fromCharCode(97 + letterIndex)}`;
                      }
                    } else {
                      // Already processed this group
                      const letterIndex = groupLabels[s.parallelGroupId].stepIndices[s.id];
                      label = `${groupLabels[s.parallelGroupId].baseNumber}${String.fromCharCode(97 + letterIndex)}`;
                    }
                  } else {
                    label = String(stepNumber);
                    stepNumber++;
                  }
                  
                  return {
                    id: s.id,
                    name: stepName,
                    label,
                    order: s.stepOrder ?? 0,
                  };
                });
                
                return {
                  id: p.id,
                  name: p.name,
                  steps: labeledSteps,
                };
              } catch {
                return { id: p.id, name: p.name, steps: [] };
              }
            })
          );
          
          setProphecies(propheciesWithSteps);
        })
        .catch(err => console.error('Failed to fetch prophecies:', err))
        .finally(() => setLoadingProphecies(false));
    }
  }, [showContextPicker, prophecies.length, loadingProphecies]);

  // Close context picker when clicking outside
  useEffect(() => {
    if (!showContextPicker) return;

    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement;

      // Don't close if clicking inside the picker
      if (contextPickerRef.current?.contains(target)) return;

      // Don't close if clicking on select/option elements (they can render outside DOM tree)
      if (target.tagName === 'OPTION' || target.tagName === 'SELECT') return;
      
      // Don't close for any form elements to prevent issues with dropdowns
      if (target.closest('select') || target.closest('textarea') || target.closest('input')) return;

      // Don't close if target is no longer in document (happens with select options)
      if (!document.body.contains(target)) return;

      setShowContextPicker(false);
    };

    // Use mousedown instead of click - more reliable for dropdowns
    // Longer delay to ensure picker is fully rendered
    const timeoutId = setTimeout(() => {
      document.addEventListener('mousedown', handleClickOutside);
    }, 100);

    return () => {
      clearTimeout(timeoutId);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [showContextPicker]);

  // Handle adding context from picker
  const handleAddContext = () => {
    const prophecy = prophecies.find(p => p.id === selectedProphecy);
    const step = prophecy?.steps.find(s => s.id === selectedStep);
    const now = new Date();
    
    if (prophecy) {
      addContextChip({
        type: step ? 'step' : 'prophecy',
        label: step ? `${prophecy.name} → ${step.label}. ${step.name}` : prophecy.name,
        addedAt: now,
        data: {
          prophecyId: prophecy.id,
          prophecyName: prophecy.name,
          ...(step && {
            stepId: step.id,
            stepName: step.name,
            stepLabel: step.label,
          }),
        },
      });
    }
    
    if (errorMessage.trim()) {
      addContextChip({
        type: 'error',
        label: errorMessage.slice(0, 50) + (errorMessage.length > 50 ? '...' : ''),
        addedAt: now,
        data: {
          errorMessage: errorMessage,
          errorType: 'unknown',
        },
      });
    }
    
    // Reset and close
    setSelectedProphecy('');
    setSelectedStep('');
    setErrorMessage('');
    setShowContextPicker(false);
  };

  // Remove context chips and refresh builder when a fix/update is detected in response
  const removeErrorChipsOnFix = useCallback(async (responseContent: string, toolResults: any[]) => {
    // Check if response indicates a fix was made
    const fixIndicators = [
      'update_step',
      'fixed',
      'updated',
      'corrected',
      'resolved',
      'modified the code',
      'changed the code',
      'here\'s the fix',
    ];
    
    const hasFixIndicator = fixIndicators.some(indicator => 
      responseContent.toLowerCase().includes(indicator)
    );
    
    const stepModifyResult = toolResults?.find(tr => 
      ['update_step', 'add_step', 'delete_step'].includes(tr.name) && tr.success
    );
    
    if (hasFixIndicator || stepModifyResult) {
      const chips = useAgentStore.getState().contextChips;
      
      // Remove all error chips (the fix addressed the error)
      const errorChips = chips.filter(c => c.type === 'error');
      errorChips.forEach(chip => removeContextChip(chip.id));
      
      // If a specific step was updated, remove that step's context chip
      if (stepModifyResult?.result?.stepId) {
        const stepChip = chips.find(
          c => c.type === 'step' && c.data.stepId === stepModifyResult.result.stepId
        );
        if (stepChip) removeContextChip(stepChip.id);
      }
      
      // Refresh the builder to show the updated code
      try {
        await useBuilderStore.getState().refetchSteps();
        console.log('[AgentView] Refreshed builder with updated steps');
      } catch (error) {
        console.error('[AgentView] Failed to refresh builder:', error);
      }
    }
  }, [removeContextChip]);

  // Link style for reuse
  const linkStyle: React.CSSProperties = {
    color: '#00ff41',
    textDecoration: 'underline',
    textUnderlineOffset: '2px',
    cursor: 'pointer',
    textDecorationSkipInk: 'auto', // Prevent underline from merging with adjacent text
  };

  // Render markdown content with proper formatting
  const renderMessageContent = (content: string) => {
    // Check if internal app path
    const isInternalPath = (href: string) => href.startsWith('/');
    
    // Convert broken vertical tables to bullet lists (AI often outputs tables with each cell on its own line)
    // Pattern: lines starting with | followed by content
    const convertBrokenTablesToLists = (text: string): string => {
      const lines = text.split('\n');
      const result: string[] = [];
      let inBrokenTable = false;
      let currentItems: string[] = [];
      let skipSeparator = false;
      
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i].trim();
        
        // Detect separator row (| --- | --- | or similar)
        if (line.match(/^\|[\s\-:]+\|[\s\-:|]*$/)) {
          skipSeparator = true;
          continue;
        }
        
        // Detect a line that's just "| content" or "| | content" (broken table cell)
        const cellMatch = line.match(/^\|+\s*(.+?)(?:\s*\|)?$/);
        if (cellMatch && !line.includes('|') || (line.match(/\|/g) || []).length <= 2) {
          // This looks like a broken table cell
          const cellContent = cellMatch ? cellMatch[1].trim() : line.replace(/^\|+\s*/, '').replace(/\s*\|+$/, '').trim();
          
          if (cellContent && !cellContent.match(/^[\-:]+$/)) {
            inBrokenTable = true;
            // Skip if it looks like a header row item
            if (cellContent.toLowerCase() === 'step' || 
                cellContent.toLowerCase() === 'description' ||
                cellContent.toLowerCase() === 'status' ||
                cellContent.toLowerCase() === 'action' ||
                cellContent.toLowerCase() === 'integration' ||
                cellContent.toLowerCase() === 'what it does') {
              continue;
            }
            currentItems.push(cellContent);
          }
          continue;
        }
        
        // If we were in a broken table and hit a non-table line
        if (inBrokenTable && currentItems.length > 0) {
          // Convert accumulated items to bullet list
          for (const item of currentItems) {
            if (item.trim()) {
              result.push(`- ${item}`);
            }
          }
          result.push('');
          currentItems = [];
          inBrokenTable = false;
        }
        
        // Regular line - just keep it
        if (!skipSeparator) {
          result.push(lines[i]);
        }
        skipSeparator = false;
      }
      
      // Handle remaining items
      if (currentItems.length > 0) {
        for (const item of currentItems) {
          if (item.trim()) {
            result.push(`- ${item}`);
          }
        }
      }
      
      return result.join('\n');
    };
    
    // Fix proper markdown tables (when cells are on same line with pipes)
    const fixProperTables = (text: string): string => {
      return text
        // Ensure proper spacing around table separators
        .replace(/\|[\s]*---[\s]*\|/g, '| --- |')
        // Fix tables missing closing pipe
        .replace(/^(\|[^|\n]+)$/gm, '$1 |');
    };
    
    let processedContent = content;
    
    // First, detect if this looks like broken vertical tables
    const pipeOnlyLines = (content.match(/^\|[^|]+$/gm) || []).length;
    const totalLines = content.split('\n').length;
    
    if (pipeOnlyLines > 3 && pipeOnlyLines / totalLines > 0.2) {
      // Lots of single-pipe lines = broken table format
      processedContent = convertBrokenTablesToLists(processedContent);
    } else {
      // Normal content - fix proper tables
      processedContent = fixProperTables(processedContent);
    }
    
    // Fix common spacing issues
    processedContent = processedContent
      // Add space after colons followed by a letter (but not in URLs like https://)
      .replace(/:([A-Za-z])/g, (match, letter, offset, str) => {
        const before = str.substring(Math.max(0, offset - 5), offset);
        if (before.match(/https?$/i) || before.match(/ftp$/i)) return match;
        if (before.match(/\d$/) && letter.match(/\d/)) return match;
        return ': ' + letter;
      })
      // Add space after periods followed by capital letters
      .replace(/\.([A-Z])/g, '. $1')
      // Add space after closing parenthesis followed by a word
      .replace(/\)([A-Za-z])/g, ') $1')
      // Add space after exclamation/question marks followed by a word  
      .replace(/!([A-Za-z])/g, '! $1')
      .replace(/\?([A-Za-z])/g, '? $1')
      // Clean up orphaned pipes at start of lines
      .replace(/^\|\s*$/gm, '')
      // Clean up ]( link issues 
      .replace(/\]\(\/([^)]+)\)/g, '](/\$1)');
    
    
    // App page patterns for auto-linking mentions
    // Order matters - more specific patterns first to avoid partial matches
    const appPagePatterns: Array<{ pattern: RegExp; path: string }> = [
      // Specific sub-pages first
      { pattern: /\b(prophecy\s*builder)\b/gi, path: '/prophecies' },
      { pattern: /\b(run\s*history|execution\s*history)\b/gi, path: '/monitoring' },
      { pattern: /\b(triggers?\s*(?:page|section|list)?)\b/gi, path: '/prophecies' },
      { pattern: /\b(variables?\s*(?:page|section|panel)?)\b/gi, path: '/prophecies' },
      
      // Main pages
      { pattern: /\b(Dashboard)\b/gi, path: '/dashboard' },
      { pattern: /\b(Integrations?\s*(?:page|screen|section|list)?)\b/gi, path: '/integrations' },
      { pattern: /\b(Prophec(?:y|ies)\s*(?:page|screen|section|list)?)\b/gi, path: '/prophecies' },
      { pattern: /\b(Monitoring\s*(?:page|screen|section)?)\b/gi, path: '/monitoring' },
      { pattern: /\b(Settings?\s*(?:page|screen|section)?)\b/gi, path: '/settings' },
      { pattern: /\b(Environments?\s*(?:page|screen|section|list)?)\b/gi, path: '/environments' },
      { pattern: /\b(Alerts?\s*(?:page|screen|section|list)?)\b/gi, path: '/monitoring' },
      
      // Common references
      { pattern: /\b(connect(?:ion)?s?\s*page)\b/gi, path: '/integrations' },
      { pattern: /\b(automation(?:s)?\s*(?:page|list)?)\b/gi, path: '/prophecies' },
    ];
    
    // Fix malformed markdown links - orphaned ](url) without preceding [text]
    // This can happen from corrupted data or AI errors
    processedContent = processedContent.replace(/(?<!\[.{0,50})\]\(([^)]+)\)/g, (match, url) => {
      // Try to extract a sensible link text from the URL
      const pathParts = url.split('/').filter(Boolean);
      const linkText = pathParts[pathParts.length - 1] || url;
      // Capitalize first letter
      const displayText = linkText.charAt(0).toUpperCase() + linkText.slice(1);
      return `[${displayText}](${url})`;
    });
    
    // Auto-link app pages, but be smart about it
    // Skip words that are already part of a markdown link
    for (const { pattern, path } of appPagePatterns) {
      pattern.lastIndex = 0;
      processedContent = processedContent.replace(pattern, (match, ...args) => {
        const offset = args[args.length - 2] as number;
        const fullStr = args[args.length - 1] as string;
        
        // Check if we're inside an existing markdown link
        // Look for [...] pattern that contains this match
        const before = fullStr.substring(Math.max(0, offset - 100), offset);
        const after = fullStr.substring(offset + match.length, Math.min(fullStr.length, offset + match.length + 50));
        
        // If there's an unclosed [ before us (we're in link text)
        const lastOpenBracket = before.lastIndexOf('[');
        const lastCloseBracket = before.lastIndexOf(']');
        if (lastOpenBracket > lastCloseBracket) {
          return match; // Inside link text, don't replace
        }
        
        // If we're followed by ]( (we're the link text)
        if (after.match(/^\s*\]\s*\(/)) {
          return match; // Already has link, don't replace
        }
        
        // If we're inside a URL (after ]( and before ))
        if (before.match(/\]\([^)]*$/) && after.match(/^[^(]*\)/)) {
          return match; // Inside URL, don't replace
        }
        
        return `[${match}](${path})`;
      });
    }

    return (
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          // Custom link renderer for internal/external links
          a: ({ href, children }) => {
            if (!href) return <>{children}</>;
            
            if (isInternalPath(href)) {
              return (
                <Link
                  href={href}
                  style={linkStyle}
                  onClick={() => {
                    setMode('app');
                    // Refresh router to ensure fresh data when navigating to integration/prophecy pages
                    // This ensures data is refetched after agent actions
                    router.refresh();
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.color = '#39ff14'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.color = '#00ff41'; }}
                >
                  {children}
                </Link>
              );
            }
            
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                style={linkStyle}
                onMouseEnter={(e) => { e.currentTarget.style.color = '#39ff14'; }}
                onMouseLeave={(e) => { e.currentTarget.style.color = '#00ff41'; }}
              >
                {children}
              </a>
            );
          },
          // Bold text
          strong: ({ children }) => (
            <strong style={{ color: '#00ff41', fontWeight: 600 }}>{children}</strong>
          ),
          // Italic text
          em: ({ children }) => (
            <em style={{ color: '#f2f2ff', fontStyle: 'italic' }}>{children}</em>
          ),
          // Code blocks
          code: ({ className, children }) => {
            const isBlock = className?.includes('language-');
            if (isBlock) {
              return (
                <pre
                  style={{
                    background: 'rgba(0,0,0,0.4)',
                    border: '1px solid rgba(0,255,65,0.2)',
                    borderRadius: '6px',
                    padding: '0.75rem 1rem',
                    overflow: 'auto',
                    fontSize: '0.85rem',
                    fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                    margin: '0.5rem 0',
                  }}
                >
                  <code style={{ color: '#00ff41' }}>{children}</code>
                </pre>
              );
            }
            return (
              <code
                style={{
                  background: 'rgba(0,255,65,0.1)',
                  border: '1px solid rgba(0,255,65,0.2)',
                  borderRadius: '4px',
                  padding: '0.15rem 0.4rem',
                  fontSize: '0.85em',
                  fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
                  color: '#00ff41',
                }}
              >
                {children}
              </code>
            );
          },
          // Pre blocks (for code)
          pre: ({ children }) => <>{children}</>,
          // Headers
          h1: ({ children }) => (
            <h1 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#00ff41', margin: '1rem 0 0.5rem' }}>{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#00ff41', margin: '0.75rem 0 0.5rem' }}>{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#f2f2ff', margin: '0.5rem 0 0.25rem' }}>{children}</h3>
          ),
          // Lists
          ul: ({ children }) => (
            <ul style={{ margin: '0.5rem 0', paddingLeft: '1.5rem', listStyleType: 'disc' }}>{children}</ul>
          ),
          ol: ({ children }) => (
            <ol style={{ margin: '0.5rem 0', paddingLeft: '1.5rem', listStyleType: 'decimal' }}>{children}</ol>
          ),
          li: ({ children }) => (
            <li style={{ margin: '0.25rem 0', color: '#f2f2ff' }}>{children}</li>
          ),
          // Paragraphs
          p: ({ children }) => (
            <p style={{ margin: '0.5rem 0', lineHeight: 1.6 }}>{children}</p>
          ),
          // Blockquotes
          blockquote: ({ children }) => (
            <blockquote
              style={{
                borderLeft: '3px solid #00ff41',
                paddingLeft: '1rem',
                margin: '0.5rem 0',
                color: '#9a9ab5',
                fontStyle: 'italic',
              }}
            >
              {children}
            </blockquote>
          ),
          // Horizontal rule
          hr: () => (
            <hr style={{ border: 'none', borderTop: '1px solid rgba(0,255,65,0.3)', margin: '1rem 0' }} />
          ),
          // Tables
          table: ({ children }) => (
            <div style={{ overflowX: 'auto', margin: '0.75rem 0' }}>
              <table
                style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '0.85rem',
                  background: 'rgba(0,0,0,0.3)',
                  borderRadius: '8px',
                  overflow: 'hidden',
                }}
              >
                {children}
              </table>
            </div>
          ),
          thead: ({ children }) => (
            <thead style={{ background: 'rgba(0,255,65,0.15)' }}>{children}</thead>
          ),
          tbody: ({ children }) => <tbody>{children}</tbody>,
          tr: ({ children }) => (
            <tr style={{ borderBottom: '1px solid rgba(0,255,65,0.15)' }}>{children}</tr>
          ),
          th: ({ children }) => (
            <th
              style={{
                padding: '0.6rem 0.75rem',
                textAlign: 'left',
                fontWeight: 600,
                color: '#00ff41',
                borderBottom: '2px solid rgba(0,255,65,0.3)',
              }}
            >
              {children}
            </th>
          ),
          td: ({ children }) => (
            <td
              style={{
                padding: '0.5rem 0.75rem',
                color: '#f2f2ff',
                verticalAlign: 'top',
              }}
            >
              {children}
            </td>
          ),
        }}
      >
        {processedContent}
      </ReactMarkdown>
    );
  };

  const formatTimestamp = (timestamp: Date | string): string => {
    // Handle both Date objects and strings (from localStorage serialization)
    const date = timestamp instanceof Date ? timestamp : new Date(timestamp);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    
    if (diffMins < 1) return 'Just now';
    if (diffMins === 1) return '1 minute ago';
    if (diffMins < 60) return `${diffMins} minutes ago`;
    
    const diffHours = Math.floor(diffMins / 60);
    if (diffHours === 1) return '1 hour ago';
    if (diffHours < 24) return `${diffHours} hours ago`;
    
    const diffDays = Math.floor(diffHours / 24);
    if (diffDays === 1) return '1 day ago';
    return `${diffDays} days ago`;
  };

  // Build context summary from chips for the message
  // Only returns content if context hasn't been sent yet (avoids repeating on confirmations)
  const buildContextSummary = (): string => {
    // Don't repeat context if it's already been sent in this conversation
    if (contextSentInMessage || contextChips.length === 0) return '';
    
    let summary = '\n\n---\n**Context provided:**\n';
    
    for (const chip of contextChips) {
      if (chip.type === 'prophecy') {
        summary += `- Prophecy: ${chip.data.prophecyName || chip.data.name} (ID: ${chip.data.prophecyId || chip.data.id})\n`;
        // Include existing steps if available
        if ((chip.data as any).stepNames && (chip.data as any).stepNames.length > 0) {
          summary += `  Current steps:\n`;
          (chip.data as any).stepNames.forEach((name: string, i: number) => {
            summary += `    ${i + 1}. ${name}\n`;
          });
        }
      } else if (chip.type === 'step') {
        summary += `- Step: ${chip.data.stepName || chip.data.name} in prophecy "${chip.data.prophecyName}"\n`;
        if (chip.data.stepCode) {
          summary += `  Code:\n\`\`\`javascript\n${chip.data.stepCode}\n\`\`\`\n`;
        }
      } else if (chip.type === 'integration') {
        summary += `- Integration: ${chip.data.provider} (ID: ${chip.data.integrationId || chip.data.id})\n`;
      } else if (chip.type === 'run') {
        summary += `- Run: ${chip.data.runId} (${chip.data.status}) in ${chip.data.environment}\n`;
      } else if (chip.type === 'error') {
        summary += `- Error: ${chip.data.errorMessage}\n`;
        if (chip.data.logs && chip.data.logs.length > 0) {
          summary += `  Logs:\n${chip.data.logs.map(l => `    ${l}`).join('\n')}\n`;
        }
      }
    }
    
    return summary;
  };

  // Core submit function that can be called from form or programmatically
  const submitMessage = useCallback(async (userMessage: string) => {
    if (!userMessage.trim() || isSubmitting) return;
    
    setIsSubmitting(true);
    
    // Reset boredom and set head to thinking state
    const mascotStore = useMascotStore.getState();
    mascotStore.resetBoredom();
    mascotStore.setHeadState('thinking');
    
    const contextSummary = buildContextSummary();
    const fullMessage = userMessage + contextSummary;

    // Ensure we scroll to bottom when user sends a message
    isAtBottomRef.current = true;

    // Add user message immediately (show only the user's text, not context)
    addMessage({
      role: 'user',
      content: userMessage,
    });
    
    // Scroll to bottom after adding message
    requestAnimationFrame(() => scrollToBottom());

    // Add loading message
    addMessage({
      role: 'assistant',
      content: '...',
    });

    // Build structured context for API
    const apiContext: Record<string, any> = {
      currentView: 'agent_chat',
      workspaceId: currentWorkspace?.id,
      // Always include context chips for full context
      chips: contextChips.map(chip => ({
        type: chip.type,
        id: chip.id,
        name: chip.label,
        addedAt: chip.addedAt,
        data: chip.data,
      })),
    };
    
    // Add structured data from chips (for backwards compatibility and easier access)
    for (const chip of contextChips) {
      if (chip.type === 'prophecy' || chip.type === 'step') {
        apiContext.prophecyId = chip.data.prophecyId || chip.data.id;
        apiContext.prophecyName = chip.data.prophecyName || chip.data.name;
        if (chip.data.stepId) {
          apiContext.stepId = chip.data.stepId;
          apiContext.stepName = chip.data.stepName;
          apiContext.stepCode = chip.data.stepCode;
        }
      } else if (chip.type === 'integration') {
        apiContext.integrationId = chip.data.integrationId || chip.data.id;
        apiContext.provider = chip.data.provider;
      } else if (chip.type === 'run') {
        apiContext.runId = chip.data.runId;
        apiContext.runStatus = chip.data.status;
        apiContext.environment = chip.data.environment;
      } else if (chip.type === 'error') {
        apiContext.errorMessage = chip.data.errorMessage;
        apiContext.errorType = chip.data.errorType;
        apiContext.errorLogs = chip.data.logs;
      }
    }

    // Create abort controller for this request
    abortControllerRef.current = new AbortController();
    
    try {
      // Response received - switch from thinking to speaking immediately
      useMascotStore.getState().setHeadState('speaking');
      
      // Mark context as sent so we don't repeat it on follow-up messages (like "yes" confirmations)
      if (contextChips.length > 0 && !contextSentInMessage) {
        markContextSent();
      }

      // Track the current message being updated in real-time
      const currentMessageId = `msg-${Date.now()}-${Math.random()}`;
      let responseContent = '';
      let actionButton: any = null;
      let agentType: string | undefined;
      const toolCalls: any[] = [];
      const toolResults: any[] = [];

      // Create initial message for streaming updates
      const store = useAgentStore.getState();
      // Only filter out exact "..." placeholder messages, not messages that contain "..." as part of content
      const initialMessages = store.chatHistory.filter(
        (msg) => msg.content.trim() !== '...' || msg.role !== 'assistant'
      );

      const initialMessage: AgentMessage = {
        id: currentMessageId,
        role: 'assistant',
        content: '...',
        timestamp: new Date(),
      };

      useAgentStore.setState({
        chatHistory: [...initialMessages, initialMessage],
      });

      // Stream agent chat with real-time updates
      await streamAgentChat(
        {
          message: fullMessage,
          stream: true,
          context: apiContext,
        },
        (event) => {
          const currentStore = useAgentStore.getState();
          const currentMessages = [...currentStore.chatHistory];
          const messageIndex = currentMessages.findIndex(m => m.id === currentMessageId);
          
          if (messageIndex === -1) return;

          switch (event.type) {
            case 'thinking':
              // Update thinking status
              if (event.data?.message) {
                currentMessages[messageIndex] = {
                  ...currentMessages[messageIndex],
                  content: '...',
                  agentType: event.data?.agentType || agentType,
                };
              }
              break;

            case 'tool_call':
              // Add tool call to message
              if (event.data) {
                const existingCall = toolCalls.find(tc => tc.id === event.data.id);
                if (!existingCall) {
                  toolCalls.push(event.data);
                  currentMessages[messageIndex] = {
                    ...currentMessages[messageIndex],
                    toolCalls: [...toolCalls],
                  };
                }
              }
              break;

            case 'tool_result':
              // Add tool result to message
              if (event.data) {
                // Check if we need to parse the result
                let parsedResult = event.data.result;
                if (typeof parsedResult === 'string') {
                  try {
                    parsedResult = JSON.parse(parsedResult);
                  } catch {
                    // Keep as string if not valid JSON
                  }
                }

                // Update or add tool result
                const existingResultIndex = toolResults.findIndex(
                  tr => tr.toolCallId === event.data.toolCallId
                );
                const toolResult = {
                  success: !event.data.error,
                  result: parsedResult,
                  error: event.data.error,
                  name: event.data.name,
                };

                if (existingResultIndex >= 0) {
                  toolResults[existingResultIndex] = toolResult;
                } else {
                  toolResults.push(toolResult);
                }

                // Handle special cases (OAuth, step creation, etc.)
                if (toolResult.success && parsedResult) {
                  if (parsedResult.action === 'oauth_required') {
                    actionButton = {
                      text: parsedResult.buttonText,
                      url: parsedResult.oauthUrl,
                      provider: parsedResult.provider,
                    };
                  }
                }

                currentMessages[messageIndex] = {
                  ...currentMessages[messageIndex],
                  toolResults: [...toolResults],
                };
              }
              break;

            case 'agent_response':
              // Accumulate response content
              if (event.data?.content) {
                responseContent += event.data.content;
                currentMessages[messageIndex] = {
                  ...currentMessages[messageIndex],
                  content: responseContent || '...',
                };
              }
              break;

            case 'done':
              // Finalize message with all data
              if (event.data) {
                let finalContent = event.data.content || responseContent;
                agentType = event.data.agentType || agentType;

                // Build final response content including tool results summary
                if (event.data.toolResults && event.data.toolResults.length > 0) {
                  for (const toolResult of event.data.toolResults) {
                    if (toolResult.success && toolResult.result) {
                      const result = typeof toolResult.result === 'string' 
                        ? (() => { try { return JSON.parse(toolResult.result); } catch { return toolResult.result; } })()
                        : toolResult.result;
                      
                      // Handle step creation confirmation
                      if (result?.id && result?.name && result?.order !== undefined) {
                        finalContent += `\n\n✅ Created step: **${result.name}** (position ${result.order + 1})`;
                      }
                      
                      // Handle test results
                      if (result?.status && result?.stepsCompleted !== undefined) {
                        finalContent += `\n\n📊 Test Results: ${result.stepsCompleted}/${result.stepsTotal} passed`;
                        if (result.stepResults) {
                          result.stepResults.forEach((s: any) => {
                            const icon = s.status === 'success' ? '✅' : '❌';
                            finalContent += `\n  ${icon} ${s.name}`;
                          });
                        }
                      }
                    } else if (!toolResult.success && toolResult.error) {
                      finalContent += `\n\n⚠️ ${toolResult.error}`;
                    }
                  }
                }

                currentMessages[messageIndex] = {
                  ...currentMessages[messageIndex],
                  content: finalContent,
                  agentType: agentType,
                  actionButton: actionButton || undefined,
                  toolCalls: event.data.toolCalls || toolCalls.length > 0 ? toolCalls : undefined,
                  toolResults: event.data.toolResults || toolResults.length > 0 ? toolResults : undefined,
                };
              }
              break;

            case 'error':
              // Handle errors
              currentMessages[messageIndex] = {
                ...currentMessages[messageIndex],
                content: `Sorry, I encountered an error: ${event.data?.error || 'Unknown error'}. Please try again.`,
              };
              break;
          }

          useAgentStore.setState({ chatHistory: currentMessages });
        },
        { signal: abortControllerRef.current.signal }
      );

      // Get final message for additional processing
      const finalStore = useAgentStore.getState();
      const finalMessage = finalStore.chatHistory.find(m => m.id === currentMessageId);
      
      // Check if agent modified any steps and refresh the builder
      const stepModifyingTools = ['add_step', 'update_step', 'delete_step', 'reorder_steps'];
      const didModifySteps = finalMessage?.toolResults?.some(
        (tr: any) => stepModifyingTools.includes(tr.name) && tr.success
      );
      
      if (didModifySteps) {
        console.log('[AgentView] Agent modified steps, refreshing builder...');
        try {
          await useBuilderStore.getState().refetchSteps();
          console.log('[AgentView] Builder refreshed successfully');
        } catch (error) {
          console.error('[AgentView] Failed to refresh builder:', error);
        }
      }
      
      // Check if agent created a new prophecy and add it to context
      const createdProphecy = finalMessage?.toolResults?.find(
        (tr: any) => tr.name === 'create_prophecy' && tr.success && tr.result?.id
      );
      
      if (createdProphecy?.result) {
        console.log('[AgentView] Agent created prophecy, adding to context:', createdProphecy.result.name);
        // Clear any existing prophecy AND step context to avoid confusion
        // Step chips reference old prophecies, so they must be cleared too
        const existingChips = useAgentStore.getState().contextChips;
        const chipsToRemove = existingChips.filter(c => c.type === 'prophecy' || c.type === 'step');
        chipsToRemove.forEach(chip => removeContextChip(chip.id));
        
        // Add the newly created prophecy as context
        addContextChip({
          type: 'prophecy',
          label: createdProphecy.result.name,
          addedAt: new Date(),
          data: {
            prophecyId: createdProphecy.result.id,
            prophecyName: createdProphecy.result.name,
          },
        });
      }
      
      // Check if agent made a fix and remove error chips
      removeErrorChipsOnFix(finalMessage?.content || '', finalMessage?.toolResults || []);
      
      // Head is already speaking from when response started arriving
      // Keep speaking for duration based on content length, then go idle
      const finalContent = finalMessage?.content || '';
      const speakingDuration = Math.min(Math.max(finalContent.length * 20, 2000), 8000);
      setTimeout(() => {
        useMascotStore.getState().setHeadState('idle');
      }, speakingDuration);
    } catch (error: any) {
      // Check if this was an abort (user clicked stop)
      if (error.name === 'AbortError') {
        // Update the current message to show stopped
        const store = useAgentStore.getState();
        const currentMessages = [...store.chatHistory];
        const messageIndex = currentMessages.findIndex(m => m.content === '...' && m.role === 'assistant');
        if (messageIndex >= 0) {
          currentMessages[messageIndex] = {
            ...currentMessages[messageIndex],
            content: '⏹️ Stopped',
          };
          useAgentStore.setState({ chatHistory: currentMessages });
        } else {
          // Fallback: add new stopped message
          useAgentStore.setState({
            chatHistory: [
              ...currentMessages,
              {
                id: `msg-${Date.now()}-${Math.random()}`,
                role: 'assistant',
                content: '⏹️ Stopped',
                timestamp: new Date(),
              },
            ],
          });
        }
        useMascotStore.getState().setHeadState('idle');
      } else {
        // Set head to error state
        useMascotStore.getState().setHeadState('error');
        // Update the current message to show error
        const store = useAgentStore.getState();
        const currentMessages = [...store.chatHistory];
        const messageIndex = currentMessages.findIndex(m => m.content === '...' && m.role === 'assistant');
        if (messageIndex >= 0) {
          currentMessages[messageIndex] = {
            ...currentMessages[messageIndex],
            content: `Sorry, I encountered an error: ${error.message || 'Unknown error'}. Please try again.`,
          };
          useAgentStore.setState({ chatHistory: currentMessages });
        } else {
          // Fallback: add new error message
          useAgentStore.setState({
            chatHistory: [
              ...currentMessages,
              {
                id: `msg-${Date.now()}-${Math.random()}`,
                role: 'assistant',
                content: `Sorry, I encountered an error: ${error.message || 'Unknown error'}. Please try again.`,
                timestamp: new Date(),
              },
            ],
          });
        }
        
        // Return head to idle after error display
        setTimeout(() => {
          useMascotStore.getState().setHeadState('idle');
        }, 3000);
      }
    } finally {
      abortControllerRef.current = null;
      setIsSubmitting(false);
    }
  }, [contextChips, contextSentInMessage, markContextSent, currentWorkspace?.id, addMessage, scrollToBottom, isSubmitting, removeErrorChipsOnFix]);

  // Auto-submit pending message when it exists
  useEffect(() => {
    if (pendingMessage && !isSubmitting) {
      // Prevent double-submission by checking if we already processed this exact message
      if (pendingMessageProcessedRef.current === pendingMessage) {
        return;
      }
      pendingMessageProcessedRef.current = pendingMessage;
      const message = pendingMessage;
      
      // Clear pending message and submit
      setPendingMessage(null);
      submitMessage(message);
    } else if (!pendingMessage) {
      // Reset the ref when there's no pending message
      pendingMessageProcessedRef.current = null;
    }
  }, [pendingMessage, isSubmitting, setPendingMessage, submitMessage]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputValue.trim()) return;

    const userMessage = inputValue.trim();
    setInputValue('');
    
    await submitMessage(userMessage);
  };

  const handleStop = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  }, []);

  // Get head state controls
  const { setHeadState, resetBoredom } = useMascotStore();

  return (
    <div
        style={{
          position: 'fixed',
          top: '64px',
          left: 0,
          right: 0,
          bottom: 0,
          background: 'radial-gradient(circle at center, rgba(0,255,65,0.15), #030303 70%)',
          display: 'flex',
          flexDirection: 'column',
          zIndex: 50,
          overflow: 'visible', // Allow head to burst out left side
          touchAction: 'none', // Prevent body scroll, allow chat scroll
        }}
      >
      {/* =================================================================
          Typing Detection for boredom/insult system - COMMENTED OUT WITH 3D HEAD
          =================================================================
      <TypingDetector 
        inputSelector="[data-chat-input]"
        formSelector="[data-chat-form]"
        enabled={true}
      />
          ================================================================= */}
      <div
        className="agent-container"
        style={{
          display: 'grid',
          gridTemplateRows: '1fr',
          flex: 1,
          maxWidth: '1400px',
          width: '100%',
          margin: '0 auto',
          padding: '0.75rem',
          gap: '0.75rem',
          minHeight: 0,
          overflow: 'visible', // Allow head to burst out left side
          position: 'relative',
        }}
      >
        <div
          className="agent-layout"
          style={{
            display: 'grid',
            gridTemplateColumns: '320px 1fr',
            gap: '0.75rem',
            minHeight: 0,
            overflow: 'visible', // Allow head to burst out left side
            height: '100%',
            position: 'relative',
          }}
        >
          {/* Left Panel - 3D Head (bursting from left edge) - Hidden on mobile */}
          <div
            className="agent-head-panel"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative',
              overflow: 'visible',
              width: '320px',
              pointerEvents: 'none', // Let clicks pass through to chat panel
              touchAction: 'none', // Don't interfere with scroll gestures
            }}
          >
            {/* Original Prophet Avatar - Bigger and bursting from left */}
            <div
              className="agent-avatar-head"
              style={{
                width: '580px',
                height: '580px',
                position: 'relative',
                left: '-160px', // Push further left to burst off screen
                top: '0px',
                marginRight: '-140px', // More encroachment into chat
                animation: 'float 6s ease-in-out infinite',
                zIndex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'auto',
              }}
            >
              {/* Prophet Avatar Image - bigger with enhanced glow */}
              <Image
                src="/head-wireframe.png"
                alt="Prophet AI"
                width={540}
                height={540}
                style={{
                  width: '540px',
                  height: '540px',
                  objectFit: 'contain',
                  filter: 'brightness(1.15) drop-shadow(0 0 40px rgba(0,255,65,0.6)) drop-shadow(0 0 80px rgba(0,255,65,0.3))',
                  animation: 'headPulse 3s ease-in-out infinite',
                }}
              />
            </div>
            
            {/* =================================================================
                3D HEAD - COMMENTED OUT FOR NOW (keeping for potential future use)
                =================================================================
            <div
              className="agent-3d-head"
              style={{
                width: '620px',
                height: '600px',
                position: 'relative',
                left: '-80px',
                top: '-80px',
                marginRight: '-140px',
                marginBottom: '-120px',
                animation: 'float 6s ease-in-out infinite',
                zIndex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                pointerEvents: 'auto',
                overflow: 'visible',
              }}
            >
              <Head3D size="large" interactive={true} />
            </div>
                ================================================================= */}
          </div>

          {/* Chat Panel */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              background: 'rgba(10,10,16,0.6)',
              border: '1px solid rgba(0,255,65,0.2)',
              borderRadius: '12px',
              overflow: 'hidden',
              minHeight: 0,
              height: '100%',
            }}
          >
            {/* Chat Feed */}
            <div
              ref={chatContainerRef}
              onScroll={handleScroll}
              style={{
                flex: 1,
                overflowY: 'auto',
                overflowX: 'hidden',
                padding: '1rem 0.5rem 1rem 1rem', // Less padding on right (scrollbar side)
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem',
                minHeight: 0,
                width: '100%', // Ensure full width for scroll area
                position: 'relative', // Ensure it's positioned for event handling
                WebkitOverflowScrolling: 'touch', // Smooth scrolling on iOS
                touchAction: 'pan-y', // Allow vertical touch scrolling
              }}
            >
              {chatHistory.length === 0 ? (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    height: '100%',
                    textAlign: 'center',
                  }}
                >
                  <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>👋</div>
                  <h2
                    style={{
                      fontSize: '1.5rem',
                      fontWeight: 600,
                      color: '#f2f2ff',
                      marginBottom: '0.5rem',
                    }}
                  >
                    Hey! What can I help you build today?
                  </h2>
                  <p
                    style={{
                      color: '#9a9ab5',
                      maxWidth: '28rem',
                      marginBottom: '1.5rem',
                    }}
                  >
                    I can help you create prophecies, connect APIs, troubleshoot issues, and more.
                  </p>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {[
                      'Create a new prophecy',
                      'Show me how to connect Stripe',
                      'Help me debug a failed step',
                    ].map((suggestion) => (
                      <button
                        key={suggestion}
                        onClick={() => setInputValue(suggestion)}
                        style={{
                          padding: '0.4rem 0.75rem',
                          fontSize: '0.85rem',
                          background: 'rgba(0,255,65,0.15)',
                          border: '1px solid rgba(0,255,65,0.4)',
                          color: '#00ff41',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          transition: 'all 0.2s ease',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = 'rgba(0,255,65,0.25)';
                          e.currentTarget.style.borderColor = '#00ff41';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'rgba(0,255,65,0.15)';
                          e.currentTarget.style.borderColor = 'rgba(0,255,65,0.4)';
                        }}
                      >
                        {suggestion}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                chatHistory.map((message) => (
                  <div
                    key={message.id}
                    style={{
                      display: 'flex',
                      gap: '1rem',
                      flexDirection: message.role === 'user' ? 'row-reverse' : 'row',
                      animation: 'messageSlideIn 0.3s ease',
                    }}
                  >
                    
                    {message.role === 'assistant' && (
                      <div
                        style={{
                          width: '36px',
                          height: '36px',
                          borderRadius: '50%',
                          flexShrink: 0,
                          display: 'grid',
                          placeItems: 'center',
                          border: '2px solid #00ff41',
                          background: 'rgba(0,255,65,0.2)',
                          overflow: 'hidden',
                          padding: '2px',
                        }}
                      >
                        <Image
                          src="/head-wireframe.png"
                          alt="AI"
                          width={36}
                          height={36}
                          style={{
                            width: '100%',
                            height: '100%',
                            maxWidth: '36px',
                            maxHeight: '36px',
                            objectFit: 'contain',
                          }}
                        />
                      </div>
                    )}
                    
                    {message.role === 'user' && (
                      <UserAvatar size={36} />
                    )}
                    
                    <div
                      style={{
                        flex: 1,
                        background:
                          message.role === 'assistant'
                            ? 'rgba(0,255,65,0.08)'
                            : 'rgba(255,255,255,0.03)',
                        border:
                          message.role === 'assistant'
                            ? '1px solid rgba(0,255,65,0.3)'
                            : '1px solid rgba(255,255,255,0.08)',
                        borderRadius: '12px',
                        padding: '1rem',
                        lineHeight: 1.6,
                        maxWidth: message.role === 'user' ? '85%' : '95%', // User messages slightly narrower, assistant uses more space
                        color: '#f2f2ff',
                      }}
                    >
                      <div className="markdown-content">
                        {message.content === '...' ? (
                          <ThinkingIndicator />
                        ) : message.role === 'user' ? (
                          // User messages: preserve line breaks with pre-wrap
                          <div style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                            {message.content}
                          </div>
                        ) : (
                          // Assistant messages: use markdown rendering
                          renderMessageContent(message.content)
                        )}
                      </div>

                      {/* Expandable Details Section */}
                      {message.role === 'assistant' && (
                        <AgentDetailsSection message={message} />
                      )}

                      {/* Agent Type Badge - Hidden per user request */}

                      {/* Action Button (e.g., OAuth connect) */}
                      {message.actionButton && (
                        <a
                          href={message.actionButton.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                            marginTop: '1rem',
                            padding: '0.75rem 1.25rem',
                            background: '#00ff41',
                            color: '#050505',
                            borderRadius: '8px',
                            fontWeight: 600,
                            textDecoration: 'none',
                            fontSize: '0.9rem',
                            transition: 'all 0.2s ease',
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = '#dd00ff';
                            e.currentTarget.style.transform = 'translateY(-1px)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = '#00ff41';
                            e.currentTarget.style.transform = 'translateY(0)';
                          }}
                        >
                          🔗 {message.actionButton.text}
                        </a>
                      )}
                      
                      {/* Hide timestamp for loading messages */}
                      {message.content !== '...' && (
                        <div
                          style={{
                            fontSize: '0.75rem',
                            color: '#9a9ab5',
                            marginTop: '0.5rem',
                          }}
                        >
                          {formatTimestamp(message.timestamp)}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Chat Input with Context Chips */}
            <div
              style={{
                padding: '0.5rem 1rem',
                borderTop: '1px solid rgba(0,255,65,0.25)',
                background: 'rgba(10,10,16,0.95)',
                position: 'relative',
                zIndex: 10, // Stay above the 3D head which has zIndex: 1
              }}
            >
              {/* Context Picker Popover */}
              {showContextPicker && (
                <div
                  ref={contextPickerRef}
                  style={{
                    position: 'absolute',
                    bottom: '100%',
                    left: '1rem',
                    right: '1rem',
                    marginBottom: '0.5rem',
                    background: '#0f0f14',
                    border: '1px solid rgba(0,255,65,0.3)',
                    borderRadius: '12px',
                    padding: '1rem',
                    boxShadow: '0 -4px 20px rgba(0,0,0,0.5)',
                    zIndex: 100,
                  }}
                >
                  <div style={{ marginBottom: '0.75rem', fontWeight: 600, color: '#f2f2ff', fontSize: '0.9rem' }}>
                    Add Context
                  </div>
                  
                  {/* Prophecy Select */}
                  <div style={{ marginBottom: '0.75rem' }}>
                    <label style={{ fontSize: '0.75rem', color: '#9a9ab5', display: 'block', marginBottom: '0.25rem' }}>
                      Prophecy
                    </label>
                    <select
                      value={selectedProphecy}
                      onChange={(e) => {
                        setSelectedProphecy(e.target.value);
                        setSelectedStep(''); // Reset step when prophecy changes
                      }}
                      style={{
                        width: '100%',
                        padding: '0.5rem',
                        background: 'rgba(255,255,255,0.05)',
                        border: '1px solid rgba(255,255,255,0.15)',
                        borderRadius: '6px',
                        color: '#f2f2ff',
                        fontSize: '0.85rem',
                      }}
                    >
                      <option value="">Select a prophecy...</option>
                      {loadingProphecies ? (
                        <option disabled>Loading...</option>
                      ) : (
                        prophecies.map(p => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))
                      )}
                    </select>
                  </div>
                  
                  {/* Step Select (only if prophecy selected) */}
                  {selectedProphecy && (
                    <div style={{ marginBottom: '0.75rem' }}>
                      <label style={{ fontSize: '0.75rem', color: '#9a9ab5', display: 'block', marginBottom: '0.25rem' }}>
                        Step (optional)
                      </label>
                      <select
                        value={selectedStep}
                        onChange={(e) => setSelectedStep(e.target.value)}
                        style={{
                          width: '100%',
                          padding: '0.5rem',
                          background: 'rgba(255,255,255,0.05)',
                          border: '1px solid rgba(255,255,255,0.15)',
                          borderRadius: '6px',
                          color: '#f2f2ff',
                          fontSize: '0.85rem',
                        }}
                      >
                        <option value="">All steps</option>
                        {prophecies.find(p => p.id === selectedProphecy)?.steps
                          .sort((a, b) => a.order - b.order)
                          .map(s => (
                            <option key={s.id} value={s.id}>{s.label}. {s.name}</option>
                          ))
                        }
                      </select>
                    </div>
                  )}
                  
                  {/* Error Message Input */}
                  <div style={{ marginBottom: '0.75rem' }}>
                    <label style={{ fontSize: '0.75rem', color: '#9a9ab5', display: 'block', marginBottom: '0.25rem' }}>
                      Error Message (optional)
                    </label>
                    <textarea
                      value={errorMessage}
                      onChange={(e) => setErrorMessage(e.target.value)}
                      placeholder="Paste error message or describe the issue..."
                      rows={2}
                      style={{
                        width: '100%',
                        padding: '0.5rem',
                        background: 'rgba(255,255,255,0.05)',
                        border: '1px solid rgba(255,255,255,0.15)',
                        borderRadius: '6px',
                        color: '#f2f2ff',
                        fontSize: '0.85rem',
                        resize: 'vertical',
                        fontFamily: 'inherit',
                      }}
                    />
                  </div>
                  
                  {/* Actions */}
                  <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      onClick={() => setShowContextPicker(false)}
                      style={{
                        padding: '0.5rem 1rem',
                        background: 'rgba(255,255,255,0.05)',
                        border: '1px solid rgba(255,255,255,0.15)',
                        borderRadius: '6px',
                        color: '#9a9ab5',
                        fontSize: '0.85rem',
                        cursor: 'pointer',
                      }}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleAddContext}
                      disabled={!selectedProphecy && !errorMessage.trim()}
                      style={{
                        padding: '0.5rem 1rem',
                        background: (!selectedProphecy && !errorMessage.trim()) ? 'rgba(0,255,65,0.2)' : '#00ff41',
                        border: 'none',
                        borderRadius: '6px',
                        color: (!selectedProphecy && !errorMessage.trim()) ? '#9a9ab5' : '#050505',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        cursor: (!selectedProphecy && !errorMessage.trim()) ? 'not-allowed' : 'pointer',
                      }}
                    >
                      Add Context
                    </button>
                  </div>
                </div>
              )}

              {/* Context Chips */}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '0.5rem',
                  marginBottom: '0.5rem',
                  padding: '0.5rem',
                  background: contextChips.length > 0 ? 'rgba(0,255,65,0.05)' : 'transparent',
                  borderRadius: '8px',
                  border: contextChips.length > 0 ? '1px solid rgba(0,255,65,0.15)' : 'none',
                  minHeight: '36px',
                  alignItems: 'center',
                }}
              >
                {contextChips.length > 0 ? (
                  <>
                    <span style={{ 
                      fontSize: '0.75rem', 
                      color: '#9a9ab5', 
                      display: 'flex', 
                      alignItems: 'center',
                      marginRight: '0.25rem',
                    }}>
                      Context:
                    </span>
                    {contextChips.map((chip) => (
                      <ContextChipBadge 
                        key={chip.id} 
                        chip={chip} 
                        onRemove={() => removeContextChip(chip.id)} 
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() => setShowContextPicker(true)}
                      style={{
                        fontSize: '0.75rem',
                        color: '#00ff41',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: '0.25rem 0.5rem',
                      }}
                      onMouseEnter={(e) => { e.currentTarget.style.color = '#dd00ff'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.color = '#00ff41'; }}
                    >
                      + Add
                    </button>
                    <button
                      type="button"
                      onClick={clearContextChips}
                      style={{
                        fontSize: '0.7rem',
                        color: '#9a9ab5',
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: '0.25rem 0.5rem',
                        marginLeft: 'auto',
                      }}
                      onMouseEnter={(e) => { e.currentTarget.style.color = '#ff6b6b'; }}
                      onMouseLeave={(e) => { e.currentTarget.style.color = '#9a9ab5'; }}
                    >
                      Clear all
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setShowContextPicker(true)}
                    style={{
                      fontSize: '0.8rem',
                      color: '#9a9ab5',
                      background: 'none',
                      border: '1px dashed rgba(255,255,255,0.2)',
                      borderRadius: '6px',
                      cursor: 'pointer',
                      padding: '0.35rem 0.75rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      transition: 'all 0.2s ease',
                    }}
                    onMouseEnter={(e) => { 
                      e.currentTarget.style.color = '#00ff41'; 
                      e.currentTarget.style.borderColor = 'rgba(0,255,65,0.4)';
                    }}
                    onMouseLeave={(e) => { 
                      e.currentTarget.style.color = '#9a9ab5'; 
                      e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)';
                    }}
                  >
                    <span>📎</span> Add context (prophecy, step, error)
                  </button>
                )}
              </div>
              
              <form
                ref={formRef}
                onSubmit={handleSubmit}
                data-chat-form
                style={{
                  display: 'flex',
                  gap: '0.5rem',
                  alignItems: 'center',
                }}
              >
                <div style={{ flex: 1, position: 'relative' }}>
                  <textarea
                    value={inputValue}
                    onChange={(e) => setInputValue(e.target.value)}
                    onKeyDown={(e) => {
                      // Enter without Shift: submit form
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        if (inputValue.trim() && formRef.current) {
                          // Stop listening if we're dictating
                          if (isListening) {
                            toggleListening();
                            resetTranscript();
                          }
                          formRef.current.requestSubmit();
                        }
                      }
                      // Shift+Enter: allow default (new line)
                    }}
                    placeholder={isListening ? '' : 'Ask me anything...'}
                    data-chat-input
                    className="agent-textarea"
                    style={{
                      width: '100%',
                      background: isListening ? 'rgba(0, 255, 65, 0.08)' : 'rgba(255,255,255,0.05)',
                      border: isListening ? '2px solid #00ff41' : '1px solid rgba(255,255,255,0.15)',
                      borderRadius: '12px',
                      padding: '0.75rem 1rem',
                      color: '#f2f2ff',
                      fontSize: '0.95rem',
                      fontFamily: 'inherit',
                      resize: 'vertical',
                      minHeight: '44px',
                      maxHeight: '300px',
                      outline: 'none',
                      transition: 'border-color 0.2s ease, box-shadow 0.2s ease, background 0.2s ease',
                      boxSizing: 'border-box',
                      lineHeight: '1.4',
                      overflowY: 'auto',
                      boxShadow: isListening ? '0 0 0 3px rgba(0,255,65,0.2), inset 0 0 20px rgba(0,255,65,0.05)' : 'none',
                    }}
                    onFocus={(e) => {
                      if (!isListening) {
                        e.currentTarget.style.borderColor = '#00ff41';
                        e.currentTarget.style.boxShadow = '0 0 0 2px rgba(0,255,65,0.1)';
                      }
                    }}
                    onBlur={(e) => {
                      if (!isListening) {
                        e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)';
                        e.currentTarget.style.boxShadow = 'none';
                      }
                    }}
                    onInput={(e) => {
                      const target = e.target as HTMLTextAreaElement;
                      // Auto-grow up to maxHeight
                      target.style.height = 'auto';
                      target.style.height = `${Math.min(target.scrollHeight, 300)}px`;
                    }}
                  />
                  {/* Dictation indicator overlay */}
                  {isListening && !inputValue && (
                    <div
                      style={{
                        position: 'absolute',
                        top: '50%',
                        left: '1rem',
                        transform: 'translateY(-50%)',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        pointerEvents: 'none',
                        color: '#00ff41',
                        fontSize: '0.95rem',
                      }}
                    >
                      <span style={{ 
                        display: 'flex', 
                        alignItems: 'center', 
                        gap: '3px',
                      }}>
                        <span style={{ 
                          width: '4px', 
                          height: '12px', 
                          background: '#00ff41', 
                          borderRadius: '2px',
                          animation: 'soundBar1 0.5s ease-in-out infinite',
                        }} />
                        <span style={{ 
                          width: '4px', 
                          height: '18px', 
                          background: '#00ff41', 
                          borderRadius: '2px',
                          animation: 'soundBar2 0.5s ease-in-out infinite',
                        }} />
                        <span style={{ 
                          width: '4px', 
                          height: '8px', 
                          background: '#00ff41', 
                          borderRadius: '2px',
                          animation: 'soundBar3 0.5s ease-in-out infinite',
                        }} />
                        <span style={{ 
                          width: '4px', 
                          height: '14px', 
                          background: '#00ff41', 
                          borderRadius: '2px',
                          animation: 'soundBar1 0.5s ease-in-out infinite 0.1s',
                        }} />
                      </span>
                      <span style={{ fontWeight: 500 }}>Listening... speak now</span>
                    </div>
                  )}
                </div>
                
                {(chatHistory.length > 0 || contextChips.length > 0) && (
                  <button
                    type="button"
                    onClick={() => {
                      const hasContext = contextChips.length > 0;
                      const hasChat = chatHistory.length > 0;
                      const message = hasContext && hasChat 
                        ? 'Start fresh? This will clear the chat and all context.'
                        : hasContext 
                        ? 'Clear all context?'
                        : 'Clear chat history?';
                      if (confirm(message)) {
                        clearChat(); // This now also clears context chips
                      }
                    }}
                    style={{
                      background: 'rgba(255,255,255,0.05)',
                      border: '1px solid rgba(255,255,255,0.15)',
                      color: '#9a9ab5',
                      padding: '0',
                      borderRadius: '12px',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      fontSize: '1.1rem',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '44px',
                      height: '44px',
                      flexShrink: 0,
                      boxSizing: 'border-box',
                    }}
                    title="Start fresh (clear chat & context)"
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(239, 68, 68, 0.15)';
                      e.currentTarget.style.borderColor = 'rgba(239, 68, 68, 0.5)';
                      e.currentTarget.style.color = '#ef4444';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
                      e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)';
                      e.currentTarget.style.color = '#9a9ab5';
                    }}
                  >
                    🗑️
                  </button>
                )}
                
{isSpeechSupported && (
                  <button
                    type="button"
                    onClick={toggleListening}
                    style={{
                      background: isListening
                        ? 'linear-gradient(135deg, #00ff41, #00cc33)'
                        : 'rgba(255,255,255,0.05)',
                      border: isListening
                        ? '2px solid #00ff41'
                        : '1px solid rgba(255,255,255,0.15)',
                      color: isListening ? '#050505' : '#9a9ab5',
                      padding: isListening ? '0 12px' : '0',
                      borderRadius: '12px',
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      fontSize: isListening ? '0.8rem' : '1.1rem',
                      fontWeight: isListening ? 600 : 400,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '6px',
                      minWidth: '44px',
                      height: '44px',
                      flexShrink: 0,
                      boxSizing: 'border-box',
                      animation: isListening ? 'pulse-mic 1.5s ease-in-out infinite' : 'none',
                      boxShadow: isListening ? '0 0 12px rgba(0,255,65,0.5)' : 'none',
                    }}
                    onMouseEnter={(e) => {
                      if (!isListening) {
                        e.currentTarget.style.background = 'rgba(255,255,255,0.1)';
                        e.currentTarget.style.borderColor = '#00ff41';
                        e.currentTarget.style.color = '#00ff41';
                      } else {
                        e.currentTarget.style.background = 'linear-gradient(135deg, #ff4444, #cc3333)';
                        e.currentTarget.style.borderColor = '#ff4444';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (!isListening) {
                        e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
                        e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)';
                        e.currentTarget.style.color = '#9a9ab5';
                      } else {
                        e.currentTarget.style.background = 'linear-gradient(135deg, #00ff41, #00cc33)';
                        e.currentTarget.style.borderColor = '#00ff41';
                      }
                    }}
                    title={isListening ? 'Click to stop dictation' : 'Click to start voice dictation'}
                  >
                    {isListening ? (
                      <>
                        <span style={{ 
                          width: '8px', 
                          height: '8px', 
                          borderRadius: '50%', 
                          background: '#050505',
                          animation: 'blink 1s ease-in-out infinite',
                        }} />
                        <span style={{ fontSize: '0.9rem' }}>⏹</span>
                        <span>End Recording</span>
                      </>
                    ) : (
                      '🎤'
                    )}
                  </button>
                )}
                
{isSubmitting ? (
                  <button
                    type="button"
                    onClick={handleStop}
                    style={{
                      background: '#ff4444',
                      border: 'none',
                      color: '#ffffff',
                      padding: '0.875rem 1.5rem',
                      borderRadius: '10px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      transition: 'all 0.2s ease',
                      whiteSpace: 'nowrap',
                      height: '44px',
                      boxSizing: 'border-box',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.5rem',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = '#ff6666';
                      e.currentTarget.style.transform = 'translateY(-1px)';
                      e.currentTarget.style.boxShadow = '0 4px 12px rgba(255,68,68,0.4)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = '#ff4444';
                      e.currentTarget.style.transform = 'translateY(0)';
                      e.currentTarget.style.boxShadow = 'none';
                    }}
                  >
                    <span style={{ fontSize: '0.9rem' }}>⏹</span> Cancel
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={!inputValue.trim()}
                    style={{
                      background: '#00ff41',
                      border: 'none',
                      color: '#050505',
                      padding: '0.875rem 1.5rem',
                      borderRadius: '10px',
                      fontWeight: 600,
                      cursor: inputValue.trim() ? 'pointer' : 'not-allowed',
                      transition: 'all 0.2s ease',
                      whiteSpace: 'nowrap',
                      opacity: inputValue.trim() ? 1 : 0.5,
                      height: '44px',
                      boxSizing: 'border-box',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    onMouseEnter={(e) => {
                      if (inputValue.trim()) {
                        e.currentTarget.style.background = '#dd00ff';
                        e.currentTarget.style.transform = 'translateY(-1px)';
                        e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,255,65,0.4)';
                      }
                    }}
                    onMouseLeave={(e) => {
                      if (inputValue.trim()) {
                        e.currentTarget.style.background = '#00ff41';
                        e.currentTarget.style.transform = 'translateY(0)';
                        e.currentTarget.style.boxShadow = 'none';
                      }
                    }}
                  >
                    Send
                  </button>
                )}
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

// Context Chip Badge Component
const ContextChipBadge = ({
  chip,
  onRemove
}: {
  chip: ContextChip;
  onRemove: () => void;
}) => {
  // Calculate staleness
  const getAgeText = () => {
    if (!chip.addedAt) return null;
    const addedAt = chip.addedAt instanceof Date ? chip.addedAt : new Date(chip.addedAt);
    const ageMs = Date.now() - addedAt.getTime();
    const ageMins = Math.floor(ageMs / 60000);
    
    if (ageMins < 1) return null; // Don't show for very recent
    if (ageMins < 60) return `${ageMins}m`;
    const ageHours = Math.floor(ageMins / 60);
    return `${ageHours}h`;
  };

  const ageText = getAgeText();
  const isStale = ageText && (ageText.includes('h') || parseInt(ageText) > 10);

  const getChipStyle = () => {
    switch (chip.type) {
      case 'prophecy':
        return { bg: 'rgba(0,255,65,0.15)', border: 'rgba(0,255,65,0.4)', icon: '📜' };
      case 'step':
        return { bg: 'rgba(0,200,255,0.15)', border: 'rgba(0,200,255,0.4)', icon: '⚡' };
      case 'integration':
        return { bg: 'rgba(221,0,255,0.15)', border: 'rgba(221,0,255,0.4)', icon: '🔌' };
      case 'run':
        return { bg: 'rgba(255,186,10,0.15)', border: 'rgba(255,186,10,0.4)', icon: '▶️' };
      case 'error':
        return { bg: 'rgba(255,68,68,0.15)', border: 'rgba(255,68,68,0.4)', icon: '⚠️' };
      default:
        return { bg: 'rgba(255,255,255,0.1)', border: 'rgba(255,255,255,0.2)', icon: '📎' };
    }
  };

  const style = getChipStyle();

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.35rem',
        padding: '0.25rem 0.5rem',
        background: isStale ? 'rgba(255,255,255,0.05)' : style.bg,
        border: `1px solid ${isStale ? 'rgba(255,255,255,0.15)' : style.border}`,
        borderRadius: '6px',
        fontSize: '0.8rem',
        color: isStale ? '#9a9ab5' : '#f2f2ff',
        opacity: isStale ? 0.7 : 1,
      }}
      title={isStale ? 'This context may be outdated' : undefined}
    >
      <span style={{ fontSize: '0.75rem' }}>{style.icon}</span>
      <span style={{ maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {chip.label}
      </span>
      {ageText && (
        <span style={{ 
          fontSize: '0.65rem', 
          color: isStale ? '#ff6b6b' : '#9a9ab5',
          marginLeft: '-0.1rem',
        }}>
          {ageText}
        </span>
      )}
      <button
        type="button"
        onClick={onRemove}
        style={{
          background: 'none',
          border: 'none',
          color: '#9a9ab5',
          cursor: 'pointer',
          padding: '0',
          fontSize: '0.9rem',
          lineHeight: 1,
          display: 'flex',
          alignItems: 'center',
        }}
        onMouseEnter={(e) => { e.currentTarget.style.color = '#ff6b6b'; }}
        onMouseLeave={(e) => { e.currentTarget.style.color = '#9a9ab5'; }}
      >
        ×
      </button>
    </div>
  );
};
