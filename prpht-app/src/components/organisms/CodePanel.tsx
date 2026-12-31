'use client';

import { useState, useEffect, useRef } from 'react';
import { useBuilderStore, LogEntry } from '@/lib/store';
import { useNavigationStore, useAgentStore } from '@/lib/store';
import { BuilderIntegration, IntegrationEndpoint } from '@/lib/types/integration';
import * as propheciesApi from '@/lib/api/prophecies';
import { extractRunContent } from '@/lib/run-output-parser';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { OutputStyleMapper } from '@/components/organisms/OutputStyleMapper';
import type { OutputStyle, OutputMapping } from '@/lib/types/output-mapping';

type Tab = 'code' | 'apis' | 'logs' | 'output';
type OutputSubTab = 'config' | 'preview';

export const CodePanel = () => {
  const [activeTab, setActiveTab] = useState<Tab>('code');
  const [activeOutputSubTab, setActiveOutputSubTab] = useState<OutputSubTab>('config');
  const {
    steps,
    currentOpenStepId,
    openStepWithLogsTab,
    isCodeDirty,
    testingStepId,
    executionResults,
    updateStep,
    setCodeDirty,
    setExecutionResult,
    saveCodeToDb,
    saveTestInputToDb,
    updateStepInDb,
    workspaceId,
    prophecyId,
    outputStyle,
    outputMapping,
    setOutputStyle,
    setOutputMapping,
    integrations,
    integrationsLoading,
    integrationsError,
    fetchIntegrations,
    markUnsavedChanges,
    setCurrentOpenStepId,
  } = useBuilderStore();
  
  const { setCurrentView } = useNavigationStore();
  const { setMode, setContextChips, setPendingMessage } = useAgentStore();
  
  // Get execution result for current step from store
  const executionResult = currentOpenStepId ? executionResults[currentOpenStepId] : null;

  const currentStep = steps.find((s) => s.id === currentOpenStepId);
  const currentStepIndex = currentOpenStepId ? steps.findIndex((s) => s.id === currentOpenStepId) : -1;
  const isFirstStep = currentStepIndex === 0;
  const isLastStep = currentStepIndex >= 0 && currentStepIndex === steps.length - 1;
  const showOutputTab = isLastStep && steps.length > 0 && !!currentOpenStepId; // Output tab on last step (works for single step or multiple steps)
  const prevStepIdRef = useRef<string | null>(null);
  const [shouldResetDirty, setShouldResetDirty] = useState(false);

  const [codeValue, setCodeValue] = useState(currentStep?.code || '');
  
  // Step name/description editing state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [isEditingDescription, setIsEditingDescription] = useState(false);
  const [titleValue, setTitleValue] = useState(currentStep?.title || '');
  const [descriptionValue, setDescriptionValue] = useState(currentStep?.description || '');
  
  // Test input state
  const [isTestInputExpanded, setIsTestInputExpanded] = useState(false);
  const [testInputValue, setTestInputValue] = useState('');
  const [isGeneratingInput, setIsGeneratingInput] = useState(false);
  const [testInputError, setTestInputError] = useState<string | null>(null);
  const [testInputDirty, setTestInputDirty] = useState(false); // Track if needs DB save
  
  // Track if prophecy has API trigger (on-demand)
  const [hasApiTrigger, setHasApiTrigger] = useState(false);

  // Determine if a step actually needs test input
  const doesStepNeedTestInput = (code: string, stepIndex: number): boolean => {
    // First step always shows test input panel (might receive trigger/webhook data)
    // But we can check if it actually uses it to show "required" vs "optional"
    if (stepIndex === 0) {
      // Check if code actually uses input/trigger/event data
      const usesInput = /\b(input|trigger|event|data)\b/.test(code) || 
                       /getStepData\s*\(/.test(code) ||
                       /\bprpht\.(input|trigger|data)\b/.test(code);
      return true; // Always show for first step, but usesInput determines if it's "required"
    }
    
    // Subsequent steps only need input if they reference previous steps
    const usesPreviousStep = /getStepData\s*\(/.test(code) ||
                            /\bprpht\.getStepData\s*\(/.test(code) ||
                            /\bprpht\.steps\b/.test(code) ||
                            /\bsteps\[/.test(code);
    
    return usesPreviousStep;
  };

  // Track the store's code to detect external updates (e.g., from agent)
  const lastStoreCodeRef = useRef<string | null>(null);

  // Update local code and test input when step changes
  useEffect(() => {
    if (currentStep && currentOpenStepId !== prevStepIdRef.current) {
      prevStepIdRef.current = currentOpenStepId;
      setCodeValue(currentStep.code);
      lastStoreCodeRef.current = currentStep.code; // Reset ref on step change
      // Initialize title and description
      setTitleValue(currentStep.title);
      setDescriptionValue(currentStep.description || '');
      setIsEditingTitle(false);
      setIsEditingDescription(false);
      // Initialize test input from step
      const stepIndex = steps.findIndex(s => s.id === currentOpenStepId);
      let testInputStr = currentStep.testInput 
        ? JSON.stringify(currentStep.testInput, null, 2) 
        : '';
      
      // Auto-generate default test input for first step if prophecy has API trigger and no test input
      if (stepIndex === 0 && !testInputStr && hasApiTrigger) {
        const defaultTestInput = {
          trigger_type: 'api',
          request: {
            method: 'GET',
            path: '/',
            query: {},
            headers: {},
            body: null,
          },
        };
        testInputStr = JSON.stringify(defaultTestInput, null, 2);
        // Auto-save the default test input to the step
        updateStep(currentStep.id, { testInput: defaultTestInput });
        saveTestInputToDb(currentStep.id, defaultTestInput).catch((err) => {
          console.error('Failed to save default test input to database:', err);
        });
      }
      
      setTestInputValue(testInputStr);
      setTestInputError(null);
      setTestInputDirty(false); // Reset dirty flag on step change
      setShouldResetDirty(true);
      
      // Auto-expand test input panel for first step (especially if we just generated defaults)
      if (stepIndex === 0) {
        setIsTestInputExpanded(true);
      }
      
      // Auto-collapse test input for subsequent steps that don't need it
      if (stepIndex > 0 && !testInputStr) {
        const code = currentStep?.code || '';
        const needsInput = doesStepNeedTestInput(code, stepIndex);
        if (!needsInput) {
          setIsTestInputExpanded(false);
        }
      }
      // Don't clear execution results - they persist in the store
      // Check if we should open logs tab (requested by toast click) or if there are existing results
      if (openStepWithLogsTab || executionResults[currentOpenStepId || '']) {
        setActiveTab('logs');
        // Clear the flag after using it
        if (openStepWithLogsTab) {
          setCurrentOpenStepId(currentOpenStepId, false);
        }
      } else {
        setActiveTab('code');
      }
    }
  }, [currentOpenStepId, currentStep, executionResults, openStepWithLogsTab, setCurrentOpenStepId]);
  
  // Switch away from output tab if current step is not the last step
  // This handles both step switching and step reordering
  useEffect(() => {
    if (activeTab === 'output' && !showOutputTab) {
      setActiveTab('code');
    }
  }, [activeTab, showOutputTab]);
  
  // Handle "View Logs" click when step is already open
  // This effect runs when openStepWithLogsTab changes to true for an already-open step
  useEffect(() => {
    if (openStepWithLogsTab && currentOpenStepId) {
      setActiveTab('logs');
      // Clear the flag after using it
      setCurrentOpenStepId(currentOpenStepId, false);
    }
  }, [openStepWithLogsTab, currentOpenStepId, setCurrentOpenStepId]);
  
  // Sync code from store when it changes externally (e.g., agent updates)
  // Only sync if user hasn't made local changes (not dirty)
  useEffect(() => {
    if (!currentStep) return;
    
    const storeCode = currentStep.code;
    const wasExternalUpdate = lastStoreCodeRef.current !== null && 
                               lastStoreCodeRef.current !== storeCode &&
                               storeCode !== codeValue;
    
    if (wasExternalUpdate && !isCodeDirty) {
      console.log('[CodePanel] Syncing code from store (agent update detected)');
      setCodeValue(storeCode);
    }
    
    lastStoreCodeRef.current = storeCode;
  }, [currentStep?.code, codeValue, isCodeDirty, currentStep]);

  // Reset dirty state in a separate effect
  useEffect(() => {
    if (shouldResetDirty) {
      setCodeDirty(false);
      setShouldResetDirty(false);
    }
  }, [shouldResetDirty, setCodeDirty]);

  // Fetch integrations when workspace changes
  useEffect(() => {
    if (workspaceId) {
      fetchIntegrations();
    }
  }, [workspaceId, fetchIntegrations]);
  
  // Check if prophecy has API trigger (on-demand)
  useEffect(() => {
    const checkApiTrigger = async () => {
      if (!prophecyId) {
        setHasApiTrigger(false);
        return;
      }
      
      try {
        const response = await fetch(`/api/prophecies/${prophecyId}/triggers`);
        if (response.ok) {
          const triggers = await response.json();
          const hasApi = triggers.some((t: any) => t.triggerType === 'api' && t.isEnabled);
          setHasApiTrigger(hasApi);
        }
      } catch (error) {
        console.error('Failed to check API trigger:', error);
        setHasApiTrigger(false);
      }
    };
    
    checkApiTrigger();
  }, [prophecyId]);
  
  // State for selected integration in API tab (dropdown selector)
  const [selectedIntegrationId, setSelectedIntegrationId] = useState<string | null>(null);
  
  // Auto-select first integration when integrations load
  useEffect(() => {
    if (integrations.length > 0 && !selectedIntegrationId) {
      setSelectedIntegrationId(integrations[0].id);
    }
  }, [integrations, selectedIntegrationId]);
  
  // Get the currently selected integration
  const selectedIntegration = integrations.find(i => i.id === selectedIntegrationId) || null;
  
  // Get data available from previous steps
  const getPreviousStepsData = () => {
    if (!currentStep) return [];
    const currentIndex = steps.findIndex((s) => s.id === currentStep.id);
    return steps.slice(0, currentIndex).map((step) => ({
      stepLabel: step.stepLabel,
      title: step.title,
      hasOutput: !!executionResults[step.id]?.output,
      output: executionResults[step.id]?.output,
    }));
  };
  
  // Insert code snippet into editor
  const insertCodeSnippet = (snippet: string) => {
    const newCode = codeValue + (codeValue.endsWith('\n') ? '' : '\n') + snippet;
    handleCodeChange(newCode);
  };
  
  // Handle "Ask AI" button
  const handleAskAI = () => {
    setCurrentView('agent');
  };
  
  // Check if execution result has errors or warnings
  const getExecutionIssues = () => {
    if (!executionResult) return { hasErrors: false, hasWarnings: false };
    
    const hasErrors = executionResult.status === 'error' || 
      executionResult.logs.some(log => log.type === 'error');
    const hasWarnings = executionResult.logs.some(log => log.type === 'warn');
    
    return { hasErrors, hasWarnings };
  };
  
  // Handle "Get AI Help" for execution errors
  const handleGetAIHelpForExecution = () => {
    if (!executionResult || !currentStep) return;
    
    // Collect all logs
    const errorLogs = executionResult.logs.filter(log => log.type === 'error').map(l => l.message);
    const warnLogs = executionResult.logs.filter(log => log.type === 'warn').map(l => l.message);
    const allLogs = [...errorLogs, ...warnLogs];
    
    // Set context chips with all the relevant info
    const now = new Date();
    setContextChips([
      {
        type: 'step',
        label: `${currentStep.stepLabel}: ${currentStep.title}`,
        addedAt: now,
        data: {
          prophecyId: prophecyId || undefined,
          prophecyName: useBuilderStore.getState().prophecyTitle || 'Current Prophecy',
          stepId: currentStep.id,
          stepName: currentStep.title,
          stepCode: currentStep.code,
        },
      },
      {
        type: 'error',
        label: executionResult.error?.slice(0, 50) || 'Execution Error',
        addedAt: now,
        data: {
          errorMessage: executionResult.error || 'Step execution failed',
          errorType: 'code_error',
          logs: allLogs.slice(0, 10), // Limit to 10 most relevant logs
          status: executionResult.status,
        },
      },
    ]);
    
    // Set pending message to auto-submit when agent opens
    setPendingMessage('Help me fix this error.');
    
    // Open agent panel
    setMode('agent');
    setCurrentView('agent');
  };

  // Auto-save on code change (debounced)
  useEffect(() => {
    if (!currentStep || codeValue === currentStep.code) return;

    const timer = setTimeout(async () => {
      // Update local store
      updateStep(currentStep.id, { code: codeValue });
      setCodeDirty(false);
      
      // Persist to database (async, non-blocking)
      saveCodeToDb(currentStep.id, codeValue).catch((err) => {
        console.error('Failed to save code to database:', err);
      });
    }, 500);

    return () => clearTimeout(timer);
  }, [codeValue, currentStep, updateStep, setCodeDirty, saveCodeToDb]);

  const handleCodeChange = (value: string) => {
    setCodeValue(value);
    setCodeDirty(true);
    
    // Mark as having unsaved changes (enables Test All, shows draft indicator)
    markUnsavedChanges();
    
    // Reset validation status when code changes
    if (currentStep && currentStep.validationStatus !== 'untested') {
      updateStep(currentStep.id, { validationStatus: 'untested' });
    }
  };

  // Handle title save
  const handleTitleSave = async () => {
    if (!currentStep) return;
    const trimmedTitle = titleValue.trim() || `Step ${currentStep.stepLabel}`;
    setTitleValue(trimmedTitle);
    setIsEditingTitle(false);
    
    if (trimmedTitle !== currentStep.title) {
      updateStep(currentStep.id, { title: trimmedTitle });
      markUnsavedChanges();
      // Persist to DB
      await updateStepInDb(currentStep.id, { title: trimmedTitle });
    }
  };

  // Handle description save
  const handleDescriptionSave = async () => {
    if (!currentStep) return;
    const trimmedDesc = descriptionValue.trim();
    setIsEditingDescription(false);
    
    if (trimmedDesc !== (currentStep.description || '')) {
      updateStep(currentStep.id, { description: trimmedDesc });
      markUnsavedChanges();
      // Persist to DB
      await updateStepInDb(currentStep.id, { description: trimmedDesc });
    }
  };

  // Handle toggle enabled/disabled
  const handleToggleEnabled = async () => {
    if (!currentStep) return;
    
    const originalIsEnabled = currentStep.isEnabled;
    const originalValidationStatus = currentStep.validationStatus;
    const newIsEnabled = !currentStep.isEnabled;
    // When re-enabling a step, reset it to untested since it needs to be tested again
    const newValidationStatus = newIsEnabled ? 'untested' : currentStep.validationStatus;
    
    // Update local state immediately for responsive UI
    updateStep(currentStep.id, {
      isEnabled: newIsEnabled,
      validationStatus: newValidationStatus,
    });
    markUnsavedChanges();
    
    // Sync to database (only for saved steps)
    if (!currentStep.id.match(/^step-\d+-\d/)) {
      const success = await updateStepInDb(currentStep.id, {
        isEnabled: newIsEnabled,
        validationStatus: newValidationStatus,
      });
      
      if (!success) {
        // Revert local state on failure
        updateStep(currentStep.id, {
          isEnabled: originalIsEnabled,
          validationStatus: originalValidationStatus,
        });
        console.error('Failed to save step enabled state');
      }
    }
  };

  // Helper to persist parallelGroupId to DB
  const persistParallelGroup = async (stepId: string, parallelGroupId: string | undefined | null) => {
    if (!stepId.match(/^step-\d+-\d/)) {
      await updateStepInDb(stepId, { parallelGroupId: parallelGroupId || undefined });
    }
  };

  // Handle toggle parallel execution
  const handleToggleParallel = async () => {
    if (!currentStep || isFirstStep) return;
    
    const previousStep = steps[currentStepIndex - 1];
    
    if (currentStep.parallelGroupId) {
      // Remove from parallel group
      const groupId = currentStep.parallelGroupId;
      
      // Check if there are other steps in the same group
      const stepsInGroup = steps.filter((s) => s.parallelGroupId === groupId);
      
      if (stepsInGroup.length <= 2) {
        // Only 2 steps in group, dissolve the whole group
        stepsInGroup.forEach((s) => {
          updateStep(s.id, { parallelGroupId: undefined });
        });
        // Persist to DB
        await Promise.all(stepsInGroup.map((s) => persistParallelGroup(s.id, null)));
      } else {
        // More than 2 steps, just remove this one
        updateStep(currentStep.id, { parallelGroupId: undefined });
        await persistParallelGroup(currentStep.id, null);
      }
    } else {
      // Add to parallel group
      if (previousStep.parallelGroupId) {
        // Join existing parallel group
        updateStep(currentStep.id, { parallelGroupId: previousStep.parallelGroupId });
        await persistParallelGroup(currentStep.id, previousStep.parallelGroupId);
      } else {
        // Create new parallel group
        const newGroupId = `parallel-${Date.now()}`;
        updateStep(previousStep.id, { parallelGroupId: newGroupId });
        updateStep(currentStep.id, { parallelGroupId: newGroupId });
        // Persist both to DB
        await Promise.all([
          persistParallelGroup(previousStep.id, newGroupId),
          persistParallelGroup(currentStep.id, newGroupId),
        ]);
      }
    }
    
    markUnsavedChanges();
  };

  // Handle toggle suppress test notifications
  const handleToggleSuppressTestNotifications = async () => {
    if (!currentStep) return;
    
    const currentValue = currentStep.metadata?.suppressTestNotifications ?? true; // Default to true (suppress)
    const newValue = !currentValue;
    
    // Update local state
    updateStep(currentStep.id, {
      metadata: {
        ...currentStep.metadata,
        suppressTestNotifications: newValue,
      },
    });
    markUnsavedChanges();
    
    // Persist to database
    if (!currentStep.id.match(/^step-\d+-\d/)) {
      await updateStepInDb(currentStep.id, {
        metadata: {
          ...currentStep.metadata,
          suppressTestNotifications: newValue,
        },
      });
    }
  };

  // Formatting state
  const [isFormatting, setIsFormatting] = useState(false);
  const [formatError, setFormatError] = useState<string | null>(null);

  const handleFormatCode = async () => {
    if (!currentStep || isFormatting) return;

    setIsFormatting(true);
    setFormatError(null);

    try {
      const language = currentStep.language;

      // Call server-side API to format code (avoids browser bundling issues with Prettier)
      const response = await fetch('/api/format-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: codeValue, language }),
      });

      const result = await response.json();

      if (result.success) {
        if (result.code !== codeValue) {
          handleCodeChange(result.code);
        }
      } else {
        setFormatError(result.error || 'Formatting failed');
        // Clear error after 3 seconds
        setTimeout(() => setFormatError(null), 3000);
      }
    } catch (error) {
      console.error('Format error:', error);
      setFormatError('Unexpected formatting error');
      setTimeout(() => setFormatError(null), 3000);
    } finally {
      setIsFormatting(false);
    }
  };

  // Handle test input change with validation
  const handleTestInputChange = (value: string) => {
    setTestInputValue(value);
    setTestInputError(null);
    setTestInputDirty(true); // Mark as needing DB save
    
    // Validate JSON
    if (value.trim()) {
      try {
        const parsed = JSON.parse(value);
        // Update step with parsed test input (local store only, DB save is debounced)
        if (currentStep) {
          updateStep(currentStep.id, { testInput: parsed });
        }
      } catch {
        setTestInputError('Invalid JSON');
      }
    } else if (currentStep) {
      // Clear test input if empty (local store only - use clear button to save to DB)
      updateStep(currentStep.id, { testInput: null });
    }
  };

  // Auto-save test input on change (debounced like code)
  useEffect(() => {
    if (!currentStep || !testInputDirty) return;
    
    // If input is empty, clear it from DB
    if (!testInputValue.trim()) {
      const timer = setTimeout(async () => {
        const success = await updateStepInDb(currentStep.id, { testInput: null });
        if (success) {
          setTestInputDirty(false);
          console.log('[CodePanel] Test input cleared from database');
        } else {
          console.error('Failed to clear test input from database');
        }
      }, 500);
      return () => clearTimeout(timer);
    }
    
    // Parse and validate
    let parsed: Record<string, unknown> | null = null;
    try {
      parsed = JSON.parse(testInputValue);
    } catch {
      // Invalid JSON, don't save
      return;
    }

    const timer = setTimeout(async () => {
      // Persist to database (async, non-blocking)
      const success = await saveTestInputToDb(currentStep.id, parsed!);
      if (success) {
        setTestInputDirty(false); // Clear dirty flag after successful save
        console.log('[CodePanel] Test input saved to database');
      } else {
        console.error('Failed to save test input to database');
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [testInputValue, currentStep, saveTestInputToDb, updateStepInDb, testInputDirty]);

  // Clear test input
  const handleClearTestInput = async () => {
    if (!currentStep) return;
    
    setTestInputValue('');
    setTestInputError(null);
    setTestInputDirty(false); // Will be saved immediately
    
    // Update local store - use null to explicitly clear
    updateStep(currentStep.id, { testInput: null });
    
    // Save to database immediately - pass null to explicitly clear the field
    await updateStepInDb(currentStep.id, { testInput: null });
    console.log('[CodePanel] Test input cleared and saved to database');
  };

  // Generate test input using AI
  const handleGenerateTestInput = async () => {
    if (!currentStep || !prophecyId) return;
    
    setIsGeneratingInput(true);
    setTestInputError(null);
    
    try {
      const sampleInput = await propheciesApi.generateStepInput(prophecyId, currentStep.id);
      const formatted = JSON.stringify(sampleInput, null, 2);
      setTestInputValue(formatted);
      
      // Save to step (immediately, not debounced)
      updateStep(currentStep.id, { testInput: sampleInput });
      await saveTestInputToDb(currentStep.id, sampleInput);
      setTestInputDirty(false); // Already saved
      console.log('[CodePanel] Generated test input saved to database');
      
      // Auto-expand the panel
      setIsTestInputExpanded(true);
    } catch (error) {
      console.error('Failed to generate test input:', error);
      setTestInputError('Failed to generate sample data');
    } finally {
      setIsGeneratingInput(false);
    }
  };

  // Get parsed test input for execution
  const getParsedTestInput = (): Record<string, unknown> | null => {
    if (!testInputValue.trim()) return null;
    try {
      return JSON.parse(testInputValue);
    } catch {
      return null;
    }
  };

  const handleTestStep = async () => {
    if (!currentStep || !currentStep.isEnabled) return;

    const { prophecyId, steps } = useBuilderStore.getState();
    useBuilderStore.getState().setTestingStepId(currentStep.id);
    
    const startTime = Date.now();
    const logs: LogEntry[] = [];
    
    // Add system message showing run type
    logs.push({ type: 'system', message: '▶ Individual step test', timestamp: new Date() });

    try {
      // Check if this is a local-only step (not saved to database yet)
      const isLocalStep = currentStep.id.match(/^step-\d+-\d/);

      if (isLocalStep || !prophecyId) {
        // Run local test using simple JavaScript execution
        logs.push({ type: 'info', message: 'Running local test (step not yet saved)...', timestamp: new Date() });
        
        // Get test input data
        const testInput = getParsedTestInput();
        
        // Build context from previous steps or test input
        const stepIndex = steps.findIndex(s => s.id === currentStep.id);
        const previousSteps: Record<string, { output: unknown }> = {};
        
        // If we have test input, use it as the "previous step" data
        if (testInput) {
          logs.push({ type: 'info', message: `Using test input: ${JSON.stringify(testInput, null, 2)}`, timestamp: new Date() });
          // Make the test input available as the previous step's output
          const prevStep = stepIndex > 0 ? steps[stepIndex - 1] : null;
          if (prevStep) {
            previousSteps[prevStep.title] = { output: testInput };
          }
          // Also make it available as 'input' for the first step
          previousSteps['input'] = { output: testInput };
        } else {
          // No test input - just use nulls
          for (let i = 0; i < stepIndex; i++) {
            const s = steps[i];
            previousSteps[s.title] = { output: null };
          }
        }

        try {
          // Sandbox with log capture
          const sandbox = {
            console: {
              log: (...args: unknown[]) => {
                const msg = args.map(a => typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a)).join(' ');
                logs.push({ type: 'log', message: msg, timestamp: new Date() });
              },
              error: (...args: unknown[]) => {
                const msg = args.map(a => typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a)).join(' ');
                logs.push({ type: 'error', message: msg, timestamp: new Date() });
              },
              warn: (...args: unknown[]) => {
                const msg = args.map(a => typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a)).join(' ');
                logs.push({ type: 'warn', message: msg, timestamp: new Date() });
              },
              info: (...args: unknown[]) => {
                const msg = args.map(a => typeof a === 'object' ? JSON.stringify(a, null, 2) : String(a)).join(' ');
                logs.push({ type: 'info', message: msg, timestamp: new Date() });
              },
            },
            // Helper that falls back to test input if step name not found
            getStepData: (stepName: string) => {
              const stepData = previousSteps[stepName]?.output;
              if (stepData !== undefined && stepData !== null) return stepData;
              // Fallback to test input if provided
              return testInput && Object.keys(testInput).length > 0 ? testInput : null;
            },
            // Provide prpht namespace for safe access to input/helpers
            prpht: {
              input: testInput || {},
              trigger: testInput || {},
              data: testInput || {},
              steps: previousSteps,
              getStepData: (stepName: string) => {
                const stepData = previousSteps[stepName]?.output;
                if (stepData !== undefined && stepData !== null) return stepData;
                return testInput && Object.keys(testInput).length > 0 ? testInput : null;
              },
            },
            steps: previousSteps,
            JSON, Date, Math, String, Number, Array, Object, Boolean, Promise, setTimeout,
            fetch: typeof fetch !== 'undefined' ? fetch : undefined,
          };

          const wrappedCode = `
            return (async function(context) {
              with(context) {
                ${currentStep.code}
              }
            })(this);
          `;
          
          const fn = new Function(wrappedCode);
          const result = await fn.call(sandbox);
          
          const durationMs = Date.now() - startTime;
          
          if (result !== undefined) {
            logs.push({ 
              type: 'result', 
              message: `Return value: ${typeof result === 'object' ? JSON.stringify(result, null, 2) : String(result)}`,
              timestamp: new Date() 
            });
          }
          
          setExecutionResult(currentStep.id, {
            stepId: currentStep.id,
            status: 'success',
            logs,
            output: result,
            durationMs,
            timestamp: new Date(),
            runType: 'individual',
          });
          
          updateStep(currentStep.id, {
            validationStatus: 'validated',
            lastTestedAt: new Date(),
          });
          
          // Switch to logs tab to show results
          setActiveTab('logs');
          
        } catch (execError: any) {
          const durationMs = Date.now() - startTime;
          logs.push({ type: 'error', message: execError.message || String(execError), timestamp: new Date() });
          
          setExecutionResult(currentStep.id, {
            stepId: currentStep.id,
            status: 'error',
            logs,
            error: execError.message || String(execError),
            durationMs,
            timestamp: new Date(),
            runType: 'individual',
          });
          
          updateStep(currentStep.id, {
            validationStatus: 'failed',
            lastTestedAt: new Date(),
          });
          
          setActiveTab('logs');
        }
      } else {
        // Call real execution API for saved steps
        logs.push({ type: 'info', message: 'Executing via server...', timestamp: new Date() });
        
        // Get test input to pass to server
        const testInput = getParsedTestInput();
        if (testInput) {
          logs.push({ type: 'info', message: `Using test input: ${JSON.stringify(testInput, null, 2)}`, timestamp: new Date() });
        }
        
        const result = await propheciesApi.testProphecyStep(prophecyId, currentStep.id, testInput || undefined);
        
        const durationMs = Date.now() - startTime;

        // Add logs from API response
        if (result.logs && Array.isArray(result.logs)) {
          result.logs.forEach((log: { level?: string; message: string; timestamp?: Date }) => {
            const logType = log.level === 'error' ? 'error' 
              : log.level === 'warn' ? 'warn' 
              : log.level === 'info' ? 'info' 
              : 'log';
            logs.push({ type: logType as LogEntry['type'], message: log.message, timestamp: log.timestamp || new Date() });
          });
        }
        
        if (result.output !== undefined) {
          logs.push({ 
            type: 'result', 
            message: `Return value: ${typeof result.output === 'object' ? JSON.stringify(result.output, null, 2) : String(result.output)}`,
            timestamp: new Date() 
          });
        }
        
        if (result.error) {
          logs.push({ type: 'error', message: result.error, timestamp: new Date() });
        }

        setExecutionResult(currentStep.id, {
          stepId: currentStep.id,
          status: result.status === 'success' ? 'success' : 'error',
          logs,
          output: result.output,
          error: result.error,
          durationMs: result.durationMs || durationMs,
          timestamp: new Date(),
          runType: 'individual',
        });

        updateStep(currentStep.id, {
          validationStatus: result.status === 'success' ? 'validated' : 'failed',
          lastTestedAt: new Date(),
        });
        
        setActiveTab('logs');
      }
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      logs.push({ type: 'error', message: error.message || 'Test failed', timestamp: new Date() });
      
      setExecutionResult(currentStep.id, {
        stepId: currentStep.id,
        status: 'error',
        logs,
        error: error.message || 'Test failed',
        durationMs,
        timestamp: new Date(),
        runType: 'individual',
      });
      
      updateStep(currentStep.id, {
        validationStatus: 'failed',
        lastTestedAt: new Date(),
      });
      
      setActiveTab('logs');
    }

    useBuilderStore.getState().setTestingStepId(null);
  };

  const isTesting = testingStepId === currentStep?.id;

  const handleClose = () => {
    useBuilderStore.getState().setCurrentOpenStepId(null);
  };

  if (!currentStep) {
    return null;
  }

  return (
    <div
      style={{
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        background: 'rgba(0,0,0,0.55)',
        borderLeft: '1px solid rgba(0,255,65,0.25)',
        minWidth: 0,
        overflow: 'hidden',
        minHeight: 0,
      }}
    >
      {/* Disabled Banner */}
      {!currentStep.isEnabled && (
        <div
          style={{
            padding: '0.5rem 1rem',
            background: 'rgba(255,77,109,0.15)',
            borderBottom: '1px solid rgba(255,77,109,0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '1rem' }}>⏸️</span>
            <span style={{ color: '#ff6b6b', fontSize: '0.85rem', fontWeight: 500 }}>
              This step is disabled and will be skipped during execution
            </span>
          </div>
          <button
            onClick={handleToggleEnabled}
            style={{
              padding: '0.35rem 0.75rem',
              background: 'rgba(0,247,160,0.2)',
              border: '1px solid rgba(0,247,160,0.4)',
              borderRadius: '6px',
              color: '#00f7a0',
              fontSize: '0.8rem',
              fontWeight: 600,
              cursor: 'pointer',
              transition: 'all 0.2s ease',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(0,247,160,0.3)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(0,247,160,0.2)';
            }}
          >
            Enable Step
          </button>
        </div>
      )}

      {/* Header */}
      <div
        style={{
          padding: '1.25rem',
          borderBottom: '1px solid rgba(255,255,255,0.06)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          gap: '1rem',
          minWidth: 0,
        }}
      >
        <div style={{ minWidth: 0, flex: 1 }}>
          <p
            style={{
              fontSize: '0.75rem',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: '#9a9ab5',
              marginBottom: '0.25rem',
            }}
          >
            Step {currentStep.stepLabel}
          </p>
          
          {/* Editable Title */}
          {isEditingTitle ? (
            <input
              type="text"
              value={titleValue}
              onChange={(e) => setTitleValue(e.target.value)}
              onBlur={handleTitleSave}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleTitleSave();
                if (e.key === 'Escape') {
                  setTitleValue(currentStep.title);
                  setIsEditingTitle(false);
                }
              }}
              autoFocus
              style={{
                fontSize: '1rem',
                fontWeight: 600,
                color: '#f2f2ff',
                background: 'rgba(0,0,0,0.4)',
                border: '1px solid rgba(0,255,65,0.4)',
                borderRadius: '6px',
                padding: '0.35rem 0.5rem',
                width: '100%',
                outline: 'none',
                fontFamily: 'inherit',
              }}
            />
          ) : (
            <h3
              onClick={() => setIsEditingTitle(true)}
              title="Click to edit step name"
              style={{
                fontSize: '1rem',
                fontWeight: 600,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                color: '#f2f2ff',
                cursor: 'pointer',
                padding: '0.35rem 0',
                borderRadius: '6px',
                transition: 'background 0.2s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent';
              }}
            >
              {currentStep.title}
              <span style={{ marginLeft: '0.5rem', opacity: 0.4, fontSize: '0.8rem' }}>✏️</span>
            </h3>
          )}
          
          {/* Editable Description */}
          {isEditingDescription ? (
            <input
              type="text"
              value={descriptionValue}
              onChange={(e) => setDescriptionValue(e.target.value)}
              onBlur={handleDescriptionSave}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleDescriptionSave();
                if (e.key === 'Escape') {
                  setDescriptionValue(currentStep.description || '');
                  setIsEditingDescription(false);
                }
              }}
              autoFocus
              placeholder="Add a description..."
              style={{
                fontSize: '0.85rem',
                color: '#9a9ab5',
                background: 'rgba(0,0,0,0.4)',
                border: '1px solid rgba(0,255,65,0.4)',
                borderRadius: '6px',
                padding: '0.3rem 0.5rem',
                width: '100%',
                outline: 'none',
                fontFamily: 'inherit',
                marginTop: '0.25rem',
              }}
            />
          ) : (
            <p
              onClick={() => setIsEditingDescription(true)}
              title="Click to edit description"
              style={{
                fontSize: '0.85rem',
                color: currentStep.description ? '#9a9ab5' : 'rgba(154,154,181,0.5)',
                fontStyle: currentStep.description ? 'normal' : 'italic',
                marginTop: '0.25rem',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                padding: '0.25rem 0',
                borderRadius: '4px',
                transition: 'background 0.2s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'transparent';
              }}
            >
              {currentStep.description || 'Add description...'}
              <span style={{ marginLeft: '0.5rem', opacity: 0.4, fontSize: '0.75rem' }}>✏️</span>
            </p>
          )}
          
          {/* Step Controls - Enable/Disable and Parallel */}
          <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.75rem' }}>
            {/* Enable/Disable Toggle */}
            <button
              onClick={handleToggleEnabled}
              title={currentStep.isEnabled ? 'Disable this step' : 'Enable this step'}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.4rem 0.75rem',
                borderRadius: '6px',
                fontSize: '0.8rem',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                background: currentStep.isEnabled
                  ? 'rgba(0,247,160,0.15)'
                  : 'rgba(255,77,109,0.15)',
                border: currentStep.isEnabled
                  ? '1px solid rgba(0,247,160,0.4)'
                  : '1px solid rgba(255,77,109,0.4)',
                color: currentStep.isEnabled ? '#00f7a0' : '#ff4d6d',
              }}
              onMouseEnter={(e) => {
                if (currentStep.isEnabled) {
                  e.currentTarget.style.background = 'rgba(255,77,109,0.2)';
                  e.currentTarget.style.borderColor = 'rgba(255,77,109,0.5)';
                  e.currentTarget.style.color = '#ff6b6b';
                } else {
                  e.currentTarget.style.background = 'rgba(0,247,160,0.2)';
                  e.currentTarget.style.borderColor = 'rgba(0,247,160,0.5)';
                  e.currentTarget.style.color = '#00f7a0';
                }
              }}
              onMouseLeave={(e) => {
                if (currentStep.isEnabled) {
                  e.currentTarget.style.background = 'rgba(0,247,160,0.15)';
                  e.currentTarget.style.borderColor = 'rgba(0,247,160,0.4)';
                  e.currentTarget.style.color = '#00f7a0';
                } else {
                  e.currentTarget.style.background = 'rgba(255,77,109,0.15)';
                  e.currentTarget.style.borderColor = 'rgba(255,77,109,0.4)';
                  e.currentTarget.style.color = '#ff4d6d';
                }
              }}
            >
              <span style={{ fontSize: '0.7rem' }}>{currentStep.isEnabled ? '●' : '○'}</span>
              {currentStep.isEnabled ? 'Enabled' : 'Disabled'}
            </button>
            
            {/* Parallel Execution Toggle */}
            {!isFirstStep && (
              <button
                onClick={handleToggleParallel}
                title={currentStep.parallelGroupId
                  ? 'Remove from parallel group'
                  : 'Run in parallel with previous step'}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  padding: '0.4rem 0.75rem',
                  borderRadius: '6px',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  transition: 'all 0.2s ease',
                  background: currentStep.parallelGroupId
                    ? 'rgba(0,255,65,0.15)'
                    : 'rgba(255,255,255,0.05)',
                  border: currentStep.parallelGroupId
                    ? '1px solid rgba(0,255,65,0.4)'
                    : '1px solid rgba(255,255,255,0.2)',
                  color: currentStep.parallelGroupId ? '#00ff41' : '#9a9ab5',
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = currentStep.parallelGroupId
                    ? 'rgba(0,255,65,0.25)'
                    : 'rgba(0,255,65,0.1)';
                  e.currentTarget.style.borderColor = 'rgba(0,255,65,0.5)';
                  e.currentTarget.style.color = '#00ff41';
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = currentStep.parallelGroupId
                    ? 'rgba(0,255,65,0.15)'
                    : 'rgba(255,255,255,0.05)';
                  e.currentTarget.style.borderColor = currentStep.parallelGroupId
                    ? 'rgba(0,255,65,0.4)'
                    : 'rgba(255,255,255,0.2)';
                  e.currentTarget.style.color = currentStep.parallelGroupId ? '#00ff41' : '#9a9ab5';
                }}
              >
                <span>⚡</span>
                {currentStep.parallelGroupId ? 'Parallel' : 'Sequential'}
              </button>
            )}
            
            {/* Suppress Test Notifications Toggle - Always visible */}
            <button
              onClick={handleToggleSuppressTestNotifications}
              title={currentStep.metadata?.suppressTestNotifications !== false
                ? 'Notifications muted during tests - click to allow sending'
                : 'Notifications allowed during tests - click to mute'}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.4rem 0.75rem',
                borderRadius: '6px',
                fontSize: '0.8rem',
                fontWeight: 600,
                cursor: 'pointer',
                transition: 'all 0.2s ease',
                background: (currentStep.metadata?.suppressTestNotifications ?? true) !== false
                  ? 'rgba(255,170,0,0.2)'
                  : 'rgba(0,255,65,0.15)',
                border: (currentStep.metadata?.suppressTestNotifications ?? true) !== false
                  ? '1px solid rgba(255,170,0,0.5)'
                  : '1px solid rgba(0,255,65,0.4)',
                color: (currentStep.metadata?.suppressTestNotifications ?? true) !== false ? '#ffaa00' : '#00ff41',
              }}
              onMouseEnter={(e) => {
                const isSuppressed = (currentStep.metadata?.suppressTestNotifications ?? true) !== false;
                e.currentTarget.style.background = isSuppressed
                  ? 'rgba(255,170,0,0.3)'
                  : 'rgba(0,255,65,0.25)';
                e.currentTarget.style.borderColor = isSuppressed
                  ? 'rgba(255,170,0,0.6)'
                  : 'rgba(0,255,65,0.5)';
                e.currentTarget.style.color = isSuppressed ? '#ffaa00' : '#00ff41';
              }}
              onMouseLeave={(e) => {
                const isSuppressed = (currentStep.metadata?.suppressTestNotifications ?? true) !== false;
                e.currentTarget.style.background = isSuppressed
                  ? 'rgba(255,170,0,0.2)'
                  : 'rgba(0,255,65,0.15)';
                e.currentTarget.style.borderColor = isSuppressed
                  ? 'rgba(255,170,0,0.5)'
                  : 'rgba(0,255,65,0.4)';
                e.currentTarget.style.color = isSuppressed ? '#ffaa00' : '#00ff41';
              }}
            >
              <span>{(currentStep.metadata?.suppressTestNotifications ?? true) !== false ? '🔕' : '🔔'}</span>
              {(currentStep.metadata?.suppressTestNotifications ?? true) !== false ? 'Notifications muted' : 'Notifications allowed'}
            </button>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.5rem', flexShrink: 0 }}>
          {/* Run Test Button */}
          <button
            onClick={handleTestStep}
            disabled={isTesting || !currentStep.isEnabled}
            title={!currentStep.isEnabled ? 'Step is disabled' : 'Run Test'}
            style={{
              background: isTesting 
                ? 'rgba(0,255,65,0.2)' 
                : 'linear-gradient(135deg, rgba(0,255,65,0.2), rgba(102,0,255,0.2))',
              border: '1px solid rgba(0,255,65,0.4)',
              color: '#00ff41',
              padding: '0.5rem 1rem',
              borderRadius: '8px',
              fontSize: '0.9rem',
              fontWeight: 600,
              cursor: isTesting || !currentStep.isEnabled ? 'not-allowed' : 'pointer',
              transition: '0.2s ease',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              whiteSpace: 'nowrap',
              opacity: !currentStep.isEnabled ? 0.5 : 1,
            }}
            onMouseEnter={(e) => {
              if (!isTesting && currentStep.isEnabled) {
                e.currentTarget.style.background = 'linear-gradient(135deg, rgba(0,255,65,0.3), rgba(102,0,255,0.3))';
                e.currentTarget.style.borderColor = 'rgba(0,255,65,0.6)';
              }
            }}
            onMouseLeave={(e) => {
              if (!isTesting) {
                e.currentTarget.style.background = 'linear-gradient(135deg, rgba(0,255,65,0.2), rgba(102,0,255,0.2))';
                e.currentTarget.style.borderColor = 'rgba(0,255,65,0.4)';
              }
            }}
          >
            {isTesting ? (
              <>
                <span style={{ 
                  display: 'inline-block', 
                  animation: 'spin 1s linear infinite',
                }}>⟳</span>
                Running...
              </>
            ) : (
              <>
                <span>▶</span>
                Run Test
              </>
            )}
          </button>
          
          {/* Close Button */}
          <button
            onClick={handleClose}
            title="Close"
            style={{
              background: 'rgba(255,255,255,0.08)',
              border: '1px solid rgba(255,255,255,0.2)',
              color: '#f2f2ff',
              padding: '0.5rem 1rem',
              borderRadius: '8px',
              fontSize: '0.9rem',
              fontWeight: 600,
              cursor: 'pointer',
              transition: '0.2s ease',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              whiteSpace: 'nowrap',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(255,255,255,0.12)';
              e.currentTarget.style.borderColor = 'rgba(255,255,255,0.3)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
              e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)';
            }}
          >
            ✕
          </button>
        </div>
      </div>
      
      {/* Keyframes for spinner */}
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>

      {/* Tabs */}
      <div
        style={{
          display: 'flex',
          gap: 0,
          borderBottom: '1px solid rgba(255,255,255,0.06)',
          padding: '0 1.25rem',
          background: 'rgba(0,0,0,0.3)',
        }}
      >
        {(['code', 'apis', 'logs', ...(showOutputTab ? ['output'] : [])] as Tab[]).map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              background: 'none',
              border: 'none',
              color: activeTab === tab ? '#00ff41' : '#9a9ab5',
              padding: '0.875rem 1.25rem',
              fontSize: '0.875rem',
              fontWeight: 600,
              cursor: 'pointer',
              position: 'relative',
              transition: 'color 0.2s ease',
              textTransform: 'capitalize',
              borderBottom: activeTab === tab ? '2px solid #00ff41' : '2px solid transparent',
            }}
            onMouseEnter={(e) => {
              if (activeTab !== tab) {
                e.currentTarget.style.color = '#f2f2ff';
              }
            }}
            onMouseLeave={(e) => {
              if (activeTab !== tab) {
                e.currentTarget.style.color = '#9a9ab5';
              }
            }}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          minWidth: 0,
          overflow: 'hidden',
        }}
      >
        {activeTab === 'code' && (
          <div
            style={{
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              flex: 1,
              minHeight: 0,
              minWidth: 0,
              overflow: 'hidden',
            }}
          >
            {/* Test Input Panel - only show if step actually needs input */}
            {(() => {
              const stepIndex = steps.findIndex(s => s.id === currentStep?.id);
              const isFirstStep = stepIndex === 0;
              const code = currentStep?.code || '';
              const needsInput = doesStepNeedTestInput(code, stepIndex);
              
              // Don't show test input panel if step doesn't need it
              if (!needsInput && !testInputValue.trim()) {
                return null;
              }
              
              return (
                <div
                  style={{
                    padding: '0.75rem 1.25rem',
                    borderBottom: '1px solid rgba(255,255,255,0.06)',
                    background: 'rgba(0,0,0,0.2)',
                    flexShrink: 0,
                  }}
                >
                  {/* Header */}
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '0.75rem',
                    }}
                  >
                    <button
                      onClick={() => setIsTestInputExpanded(!isTestInputExpanded)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        background: 'none',
                        border: 'none',
                        color: '#f2f2ff',
                        fontSize: '0.85rem',
                        fontWeight: 600,
                        cursor: 'pointer',
                        padding: 0,
                      }}
                    >
                      <span style={{ 
                        transform: isTestInputExpanded ? 'rotate(90deg)' : 'rotate(0deg)',
                        transition: 'transform 0.2s ease',
                        fontSize: '0.75rem',
                      }}>
                        ▶
                      </span>
                      Test Input
                      {(() => {
                        if (testInputValue.trim()) {
                          return (
                            <span style={{
                              background: 'rgba(0,255,65,0.15)',
                              color: '#00ff41',
                              fontSize: '0.7rem',
                              padding: '0.15rem 0.4rem',
                              borderRadius: '4px',
                            }}>
                              configured
                            </span>
                          );
                        } else if (isFirstStep) {
                          // Check if first step actually uses input
                          const usesInput = /\b(input|trigger|event|data)\b/.test(code) || 
                                          /getStepData\s*\(/.test(code) ||
                                          /\bprpht\.(input|trigger|data)\b/.test(code);
                          if (usesInput) {
                            // First step that uses input - show required
                            return (
                              <span style={{
                                background: 'rgba(255,193,7,0.15)',
                                color: '#FFC107',
                                fontSize: '0.7rem',
                                padding: '0.15rem 0.4rem',
                                borderRadius: '4px',
                              }}>
                                ⚠️ required
                              </span>
                            );
                          } else {
                            // First step but doesn't use input - show optional
                            return (
                              <span style={{
                                background: 'rgba(100,100,100,0.15)',
                                color: '#888',
                                fontSize: '0.7rem',
                                padding: '0.15rem 0.4rem',
                                borderRadius: '4px',
                              }}>
                                optional
                              </span>
                            );
                          }
                        } else if (needsInput) {
                          // Subsequent step that uses previous step data
                          return (
                            <span style={{
                              background: 'rgba(100,181,246,0.15)',
                              color: '#64b5f6',
                              fontSize: '0.7rem',
                              padding: '0.15rem 0.4rem',
                              borderRadius: '4px',
                            }}>
                              uses previous step
                            </span>
                          );
                        }
                        return null;
                      })()}
                    </button>
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                    }}>
                      <button
                        onClick={handleGenerateTestInput}
                        disabled={isGeneratingInput}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.4rem',
                          background: 'rgba(102,0,255,0.15)',
                          border: '1px solid rgba(102,0,255,0.3)',
                          color: '#b388ff',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          padding: '0.35rem 0.75rem',
                          borderRadius: '6px',
                          cursor: isGeneratingInput ? 'wait' : 'pointer',
                          transition: 'all 0.2s ease',
                          opacity: isGeneratingInput ? 0.7 : 1,
                        }}
                        onMouseEnter={(e) => {
                          if (!isGeneratingInput) {
                            e.currentTarget.style.background = 'rgba(102,0,255,0.25)';
                            e.currentTarget.style.borderColor = 'rgba(102,0,255,0.5)';
                          }
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'rgba(102,0,255,0.15)';
                          e.currentTarget.style.borderColor = 'rgba(102,0,255,0.3)';
                        }}
                      >
                        {isGeneratingInput ? (
                          <>
                            <span style={{ animation: 'spin 1s linear infinite' }}>⟳</span>
                            Generating...
                          </>
                        ) : (
                          <>
                            <span>✨</span>
                            Auto-generate
                          </>
                        )}
                      </button>
                      {testInputValue.trim() && (
                        <button
                          onClick={handleClearTestInput}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            background: 'rgba(255,68,68,0.15)',
                            border: '1px solid rgba(255,68,68,0.3)',
                            color: '#ff6b6b',
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            padding: '0.35rem 0.75rem',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            transition: 'all 0.2s ease',
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'rgba(255,68,68,0.25)';
                            e.currentTarget.style.borderColor = 'rgba(255,68,68,0.5)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'rgba(255,68,68,0.15)';
                            e.currentTarget.style.borderColor = 'rgba(255,68,68,0.3)';
                          }}
                        >
                          <span>🗑️</span>
                          Clear
                        </button>
                      )}
                    </div>
                  </div>
                  
                  {/* Expandable content */}
                  {isTestInputExpanded && (
                    <div style={{ marginTop: '0.75rem' }}>
                      <p style={{ 
                        fontSize: '0.75rem', 
                        color: '#9a9ab5', 
                        marginBottom: '0.5rem',
                      }}>
                        {isFirstStep 
                          ? 'Sample webhook/trigger payload to simulate incoming data (JSON):'
                          : 'Sample data to simulate input from previous step (JSON):'}
                      </p>
                      <textarea
                        value={testInputValue}
                        onChange={(e) => handleTestInputChange(e.target.value)}
                        placeholder='{"customerId": "cus_123", "amount": 4999}'
                    style={{
                      width: '100%',
                      minHeight: '80px',
                      maxHeight: '150px',
                      background: '#05050a',
                      border: testInputError 
                        ? '1px solid rgba(255,68,68,0.5)' 
                        : '1px solid rgba(255,255,255,0.08)',
                      borderRadius: '8px',
                      padding: '0.75rem',
                      fontFamily: "'JetBrains Mono','IBM Plex Mono',monospace",
                      fontSize: '0.8rem',
                      lineHeight: 1.4,
                      color: '#f2f2ff',
                      resize: 'vertical',
                      outline: 'none',
                    }}
                    onFocus={(e) => {
                      if (!testInputError) {
                        e.currentTarget.style.borderColor = 'rgba(102,0,255,0.4)';
                      }
                    }}
                    onBlur={(e) => {
                      if (!testInputError) {
                        e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)';
                      }
                    }}
                    spellCheck={false}
                  />
                  {testInputError && (
                    <p style={{ 
                      fontSize: '0.75rem', 
                      color: '#ff6b6b', 
                      marginTop: '0.35rem',
                    }}>
                      {testInputError}
                    </p>
                  )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Variables Panel */}
            <VariablesPanel
              steps={steps}
              currentStepId={currentStep?.id}
              integrations={integrations}
              onInsertCode={insertCodeSnippet}
            />

            {/* Code Editor */}
            <div
              style={{
                flex: 1,
                padding: '1.25rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
                minHeight: 0,
                overflow: 'hidden',
              }}
            >
              <p
                style={{
                  fontSize: '0.85rem',
                  color: '#9a9ab5',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  flexShrink: 0,
                }}
              >
                {currentStep.language === 'computer-use' ? (
                  'Instruction:'
                ) : (
                  <>Language: <span>{currentStep.language === 'javascript' ? 'JavaScript' : currentStep.language}</span></>
                )}
              </p>
              <textarea
                value={codeValue}
                onChange={(e) => handleCodeChange(e.target.value)}
                style={{
                  background: '#05050a',
                  border: '1px solid rgba(255,255,255,0.08)',
                  borderRadius: '12px',
                  padding: '1rem',
                  fontFamily: currentStep.language === 'computer-use' 
                    ? "'Inter','SF Pro Display',system-ui,-apple-system,sans-serif"
                    : "'JetBrains Mono','IBM Plex Mono',monospace",
                  fontSize: '0.85rem',
                  lineHeight: 1.5,
                  minHeight: '200px',
                  width: '100%',
                  color: '#f2f2ff',
                  resize: 'vertical',
                  flex: 1,
                  outline: 'none',
                }}
                onFocus={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(0,255,65,0.4)';
                  e.currentTarget.style.boxShadow = '0 0 0 2px rgba(0,255,65,0.1)';
                }}
                onBlur={(e) => {
                  e.currentTarget.style.borderColor = 'rgba(255,255,255,0.08)';
                  e.currentTarget.style.boxShadow = 'none';
                }}
                placeholder={currentStep.language === 'computer-use' 
                  ? "Enter instructions for the AI-powered browser automation (e.g., 'Navigate to the contact page, fill in the email field with {{email}}, and click submit')..."
                  : "// Enter your code here..."}
                spellCheck={currentStep.language === 'computer-use'}
              />
              <div
                style={{
                  display: 'flex',
                  gap: '0.5rem',
                  marginTop: '0.5rem',
                  minWidth: 0,
                }}
              >
                {currentStep.language !== 'computer-use' && (
                <button
                  onClick={handleFormatCode}
                  disabled={isFormatting}
                  title={`Format ${currentStep.language === 'javascript' ? 'JavaScript' : currentStep.language} code`}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '0.65rem',
                    borderRadius: '10px',
                    border: formatError 
                      ? '1px solid rgba(255,77,109,0.4)' 
                      : '1px solid rgba(255,255,255,0.2)',
                    background: formatError 
                      ? 'rgba(255,77,109,0.1)' 
                      : 'rgba(255,255,255,0.02)',
                    color: formatError ? '#ff6b6b' : '#f2f2ff',
                    cursor: isFormatting ? 'wait' : 'pointer',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    fontSize: '0.85rem',
                    transition: 'all 0.2s ease',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem',
                    opacity: isFormatting ? 0.7 : 1,
                  }}
                  onMouseEnter={(e) => {
                    if (!isFormatting && !formatError) {
                      e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
                      e.currentTarget.style.borderColor = 'rgba(255,255,255,0.3)';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (!formatError) {
                      e.currentTarget.style.background = 'rgba(255,255,255,0.02)';
                      e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)';
                    }
                  }}
                >
                  {isFormatting ? (
                    <>
                      <span style={{ animation: 'spin 1s linear infinite' }}>⟳</span>
                      Formatting...
                    </>
                  ) : formatError ? (
                    <>
                      <span>⚠️</span>
                      {formatError.length > 20 ? 'Format Error' : formatError}
                    </>
                  ) : (
                    <>
                      <span>✨</span>
                      Format
                    </>
                  )}
                </button>
                )}
                <button
                  onClick={() => {
                    // Set context with current step info
                    const prophecyTitle = useBuilderStore.getState().prophecyTitle;
                    setContextChips([
                      {
                        type: 'step',
                        label: currentStep?.title || 'Current Step',
                        addedAt: new Date(),
                        data: {
                          prophecyId: prophecyId || undefined,
                          prophecyName: prophecyTitle || 'Current Prophecy',
                          stepId: currentStep?.id,
                          stepName: currentStep?.title,
                          stepCode: codeValue,
                        },
                      },
                    ]);
                    // Open agent panel (let user type their request)
                    setMode('agent');
                    setCurrentView('agent');
                  }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    padding: '0.65rem',
                    borderRadius: '10px',
                    border: '1px solid rgba(139, 92, 246, 0.3)',
                    background: 'rgba(139, 92, 246, 0.1)',
                    color: '#a78bfa',
                    cursor: 'pointer',
                    fontWeight: 600,
                    whiteSpace: 'nowrap',
                    fontSize: '0.85rem',
                    transition: 'all 0.2s ease',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(139, 92, 246, 0.2)';
                    e.currentTarget.style.borderColor = 'rgba(139, 92, 246, 0.5)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'rgba(139, 92, 246, 0.1)';
                    e.currentTarget.style.borderColor = 'rgba(139, 92, 246, 0.3)';
                  }}
                >
                  <span style={{ fontSize: '1rem' }}>✨</span>
                  Ask AI to Edit
                </button>
                {isCodeDirty && (
                  <span style={{ fontSize: '0.8rem', color: '#FFC107', display: 'flex', alignItems: 'center' }}>
                    Unsaved changes...
                  </span>
                )}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'apis' && (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              flex: 1,
              minHeight: 0,
              minWidth: 0,
              overflowY: 'auto',
              overflowX: 'hidden',
              padding: '1.25rem',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '1.5rem',
              }}
            >
              {/* API Selector Section */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                }}
              >
                <div
                  style={{
                    fontSize: '0.75rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.1em',
                    color: '#9a9ab5',
                    fontWeight: 700,
                  }}
                >
                  Browse API
                </div>

                {/* Loading State */}
                {integrationsLoading && (
                  <div
                    style={{
                      padding: '2rem',
                      textAlign: 'center',
                      color: '#9a9ab5',
                    }}
                  >
                    <div style={{ marginBottom: '0.5rem' }}>⟳</div>
                    Loading integrations...
                  </div>
                )}
                
                {/* Error State */}
                {integrationsError && (
                  <div
                    style={{
                      padding: '1rem',
                      background: 'rgba(255,77,109,0.1)',
                      border: '1px solid rgba(255,77,109,0.3)',
                      borderRadius: '8px',
                      color: '#ff4d6d',
                      fontSize: '0.85rem',
                    }}
                  >
                    {integrationsError}
                  </div>
                )}
                
                {/* Empty State */}
                {!integrationsLoading && !integrationsError && integrations.length === 0 && (
                  <div
                    style={{
                      padding: '2rem',
                      textAlign: 'center',
                      background: 'rgba(0,0,0,0.3)',
                      border: '1px dashed rgba(255,255,255,0.15)',
                      borderRadius: '10px',
                    }}
                  >
                    <div style={{ fontSize: '2rem', marginBottom: '0.75rem' }}>🔌</div>
                    <p style={{ color: '#f2f2ff', marginBottom: '0.5rem', fontWeight: 500 }}>
                      No integrations connected
                    </p>
                    <p style={{ color: '#9a9ab5', fontSize: '0.85rem', marginBottom: '1rem' }}>
                      Ask the AI to help you connect an API
                    </p>
                  </div>
                )}

                {/* Integration Dropdown Selector */}
                {!integrationsLoading && integrations.length > 0 && (
                  <>
                    <div style={{ position: 'relative' }}>
                      <select
                        value={selectedIntegrationId || ''}
                        onChange={(e) => setSelectedIntegrationId(e.target.value)}
                        style={{
                          width: '100%',
                          appearance: 'none',
                          background: 'rgba(0,0,0,0.4)',
                          border: '1px solid rgba(255,255,255,0.15)',
                          borderRadius: '10px',
                          padding: '0.85rem 2.5rem 0.85rem 3rem',
                          color: '#f2f2ff',
                          fontSize: '0.95rem',
                          fontWeight: 500,
                          cursor: 'pointer',
                          transition: 'all 0.2s ease',
                        }}
                        onFocus={(e) => {
                          e.currentTarget.style.borderColor = 'rgba(0,255,65,0.4)';
                          e.currentTarget.style.boxShadow = '0 0 0 2px rgba(0,255,65,0.1)';
                        }}
                        onBlur={(e) => {
                          e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)';
                          e.currentTarget.style.boxShadow = 'none';
                        }}
                      >
                        {integrations.map((integration) => (
                          <option 
                            key={integration.id} 
                            value={integration.id}
                            style={{ background: '#0a0a0f', color: '#f2f2ff' }}
                          >
                            {integration.name}
                          </option>
                        ))}
                      </select>
                      {/* Icon */}
                      <span
                        style={{
                          position: 'absolute',
                          left: '1rem',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          fontSize: '1.1rem',
                          pointerEvents: 'none',
                        }}
                      >
                        {selectedIntegration?.icon || '🔌'}
                      </span>
                      {/* Dropdown arrow */}
                      <span
                        style={{
                          position: 'absolute',
                          right: '1rem',
                          top: '50%',
                          transform: 'translateY(-50%)',
                          color: '#9a9ab5',
                          fontSize: '0.7rem',
                          pointerEvents: 'none',
                        }}
                      >
                        ▼
                      </span>
                    </div>
                    
                    {/* Selected Integration Details */}
                    {selectedIntegration && (
                      <IntegrationBrowser
                        integration={selectedIntegration}
                        onInsertCode={insertCodeSnippet}
                      />
                    )}
                  </>
                )}
              </div>

              {/* Available Data from Previous Steps */}
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.75rem',
                }}
              >
                <div
                  style={{
                    fontSize: '0.75rem',
                    textTransform: 'uppercase',
                    letterSpacing: '0.1em',
                    color: '#9a9ab5',
                    fontWeight: 700,
                    marginBottom: '0.25rem',
                  }}
                >
                  Data from Previous Steps
                </div>

                {getPreviousStepsData().length === 0 ? (
                  <div
                    style={{
                      padding: '1rem',
                      background: 'rgba(0,0,0,0.3)',
                      border: '1px solid rgba(255,255,255,0.08)',
                      borderRadius: '8px',
                      color: '#9a9ab5',
                      fontSize: '0.85rem',
                      textAlign: 'center',
                    }}
                  >
                    This is the first step — no previous data available
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem',
                    }}
                  >
                    {getPreviousStepsData().map((stepData) => (
                      <div
                        key={stepData.stepLabel}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.75rem',
                          padding: '0.65rem 0.875rem',
                          background: 'rgba(0,0,0,0.4)',
                          border: '1px solid rgba(255,255,255,0.08)',
                          borderRadius: '8px',
                        }}
                      >
                        <div style={{ fontSize: '1rem' }}>
                          {stepData.hasOutput ? '📦' : '📭'}
                        </div>
                        <div style={{ flex: 1 }}>
                          <div
                            style={{
                              fontFamily: "'JetBrains Mono', monospace",
                              fontSize: '0.85rem',
                              color: stepData.hasOutput ? '#00ff41' : '#9a9ab5',
                              marginBottom: '0.2rem',
                            }}
                          >
                            getStepData(&apos;{stepData.title}&apos;)
                          </div>
                          <div
                            style={{
                              fontSize: '0.75rem',
                              color: '#9a9ab5',
                            }}
                          >
                            Step {stepData.stepLabel}: {stepData.title}
                            {!stepData.hasOutput && ' (not yet run)'}
                          </div>
                        </div>
                        <button
                          onClick={() => insertCodeSnippet(`const data = getStepData('${stepData.title}');`)}
                          style={{
                            background: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.15)',
                            borderRadius: '6px',
                            padding: '0.35rem 0.6rem',
                            color: '#f2f2ff',
                            fontSize: '0.7rem',
                            cursor: 'pointer',
                            transition: 'all 0.2s ease',
                          }}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'rgba(0,255,65,0.15)';
                            e.currentTarget.style.borderColor = 'rgba(0,255,65,0.4)';
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
                            e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)';
                          }}
                        >
                          Insert
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Ask AI Button */}
                <button
                  onClick={handleAskAI}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.5rem',
                    color: '#00ff41',
                    fontSize: '0.85rem',
                    fontWeight: 600,
                    padding: '0.75rem 1rem',
                    background: 'rgba(0,255,65,0.08)',
                    border: '1px solid rgba(0,255,65,0.3)',
                    borderRadius: '10px',
                    cursor: 'pointer',
                    transition: 'all 0.2s ease',
                    textDecoration: 'none',
                    marginTop: '0.5rem',
                    fontFamily: 'inherit',
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.background = 'rgba(0,255,65,0.15)';
                    e.currentTarget.style.borderColor = 'rgba(0,255,65,0.5)';
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.background = 'rgba(0,255,65,0.08)';
                    e.currentTarget.style.borderColor = 'rgba(0,255,65,0.3)';
                  }}
                >
                  <span>🤖</span>
                  <span>Ask AI to connect an API</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'logs' && (
          <div
            style={{
              height: '100%',
              padding: '1.25rem',
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.75rem',
              flex: 1,
              minHeight: 0,
              minWidth: 0,
            }}
          >
            {/* Header with status */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <h3 style={{ fontSize: '1rem', fontWeight: 600, color: '#f2f2ff' }}>
                  Execution Logs
                </h3>
                {executionResult && (
                  <span style={{
                    padding: '0.2rem 0.5rem',
                    borderRadius: '4px',
                    fontSize: '0.7rem',
                    fontWeight: 500,
                    background: executionResult.runType === 'batch' 
                      ? 'rgba(0,191,255,0.15)' 
                      : 'rgba(255,255,255,0.08)',
                    color: executionResult.runType === 'batch' ? '#00bfff' : '#9a9ab5',
                    border: `1px solid ${executionResult.runType === 'batch' ? 'rgba(0,191,255,0.3)' : 'rgba(255,255,255,0.15)'}`,
                  }}>
                    {executionResult.runType === 'batch' ? '⚡ Part of Test All' : '▶ Individual Run'}
                  </span>
                )}
              </div>
              {executionResult && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <span style={{ 
                    fontSize: '0.75rem', 
                    color: '#9a9ab5',
                    fontFamily: 'monospace',
                  }}>
                    {(executionResult.durationMs / 1000).toFixed(2)}s
                  </span>
                  <span style={{
                    padding: '0.25rem 0.5rem',
                    borderRadius: '4px',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    background: executionResult.status === 'success' 
                      ? 'rgba(0,247,160,0.15)' 
                      : 'rgba(255,77,109,0.15)',
                    color: executionResult.status === 'success' ? '#00f7a0' : '#ff4d6d',
                    border: `1px solid ${executionResult.status === 'success' ? 'rgba(0,247,160,0.3)' : 'rgba(255,77,109,0.3)'}`,
                  }}>
                    {executionResult.status === 'success' ? '✓ Passed' : '✕ Failed'}
                  </span>
                </div>
              )}
            </div>

            {/* Logs content */}
            {executionResult ? (
              <>
              <div
                style={{
                  flex: 1,
                  background: '#0a0a0f',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '8px',
                  padding: '0.75rem',
                  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace',
                  fontSize: '0.8rem',
                  overflowY: 'auto',
                  minHeight: 0,
                }}
              >
                {executionResult.logs.map((log, index) => (
                  <div
                    key={index}
                    style={{
                      padding: log.type === 'system' ? '0.5rem 0' : '0.35rem 0',
                      borderBottom: index < executionResult.logs.length - 1 ? '1px solid rgba(255,255,255,0.05)' : 'none',
                      display: 'flex',
                      gap: '0.75rem',
                      alignItems: 'flex-start',
                      background: log.type === 'system' ? 'rgba(0,255,65,0.05)' : 'transparent',
                      marginLeft: log.type === 'system' ? '-0.75rem' : 0,
                      marginRight: log.type === 'system' ? '-0.75rem' : 0,
                      paddingLeft: log.type === 'system' ? '0.75rem' : 0,
                      paddingRight: log.type === 'system' ? '0.75rem' : 0,
                    }}
                  >
                    <span style={{
                      color: log.type === 'error' ? '#ff4d6d' 
                        : log.type === 'warn' ? '#ffba0a'
                        : log.type === 'result' ? '#00ff41'
                        : log.type === 'info' ? '#00bfff'
                        : log.type === 'system' ? '#00ff41'
                        : '#9a9ab5',
                      fontWeight: log.type === 'result' || log.type === 'system' ? 600 : 400,
                      minWidth: '50px',
                      fontSize: '0.7rem',
                      textTransform: 'uppercase',
                    }}>
                      {log.type === 'result' ? '→' : log.type === 'system' ? '⚙' : log.type}
                    </span>
                    <span style={{
                      color: log.type === 'error' ? '#ff4d6d' 
                        : log.type === 'result' ? '#f2f2ff'
                        : log.type === 'system' ? '#00ff41'
                        : '#c8c8d0',
                      whiteSpace: 'pre-wrap',
                      wordBreak: 'break-word',
                      flex: 1,
                      fontWeight: log.type === 'system' ? 500 : 400,
                    }}>
                      {log.message}
                    </span>
                  </div>
                ))}
                
                {executionResult.logs.length === 0 && (
                  <div style={{ color: '#9a9ab5', padding: '1rem', textAlign: 'center' }}>
                    No output from this step
                  </div>
                )}
              </div>
              
              {/* Action buttons - show when there are errors or warnings */}
              {(() => {
                const issues = getExecutionIssues();
                if (!issues.hasErrors && !issues.hasWarnings) return null;
                
                // Build copy text from logs
                const copyErrorDetails = () => {
                  const lines = [
                    `Step: ${currentStep?.title || 'Unknown'}`,
                    `Status: ${executionResult?.status || 'Unknown'}`,
                    `Duration: ${executionResult?.durationMs ? `${(executionResult.durationMs / 1000).toFixed(2)}s` : '-'}`,
                    '',
                    '--- Logs ---',
                    ...executionResult?.logs.map(log => `[${log.type.toUpperCase()}] ${log.message}`) || [],
                  ];
                  if (executionResult?.error) {
                    lines.push('', '--- Error ---', executionResult.error);
                  }
                  navigator.clipboard.writeText(lines.join('\n'));
                };
                
                return (
                  <div style={{ display: 'flex', gap: '0.5rem', marginTop: '0.5rem', flexShrink: 0 }}>
                    {/* Copy Error Details Button */}
                    <CopyErrorButton onClick={copyErrorDetails} />
                    
                    {/* Get AI Help Button */}
                    <button
                      onClick={handleGetAIHelpForExecution}
                      style={{
                        flex: 1,
                        padding: '0.875rem 1rem',
                        background: issues.hasErrors 
                          ? 'linear-gradient(135deg, rgba(255,68,68,0.15), rgba(255,120,68,0.15))'
                          : 'linear-gradient(135deg, rgba(255,186,10,0.15), rgba(255,220,100,0.15))',
                        border: issues.hasErrors 
                          ? '1px solid rgba(255,68,68,0.35)'
                          : '1px solid rgba(255,186,10,0.35)',
                        borderRadius: '10px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '0.75rem',
                        transition: 'all 0.2s ease',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.transform = 'translateY(-1px)';
                        e.currentTarget.style.boxShadow = issues.hasErrors
                          ? '0 4px 16px rgba(255,68,68,0.25)'
                          : '0 4px 16px rgba(255,186,10,0.25)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.transform = 'translateY(0)';
                        e.currentTarget.style.boxShadow = 'none';
                      }}
                    >
                      <span style={{ fontSize: '1.1rem' }}>🤖</span>
                      <span style={{ 
                        color: issues.hasErrors ? '#ff6b6b' : '#ffba0a', 
                        fontWeight: 600,
                        fontSize: '0.9rem',
                      }}>
                        Get AI Help
                      </span>
                      <span style={{ 
                        color: issues.hasErrors ? 'rgba(255,107,107,0.7)' : 'rgba(255,186,10,0.7)',
                        fontSize: '0.8rem',
                      }}>
                        {issues.hasErrors ? 'Fix this error' : 'Review warnings'}
                      </span>
                      <span style={{ 
                        color: issues.hasErrors ? '#ff6b6b' : '#ffba0a',
                        marginLeft: 'auto',
                      }}>→</span>
                    </button>
                  </div>
                );
              })()}
              </>
            ) : currentStep.lastTestedAt ? (
              <div style={{ 
                flex: 1, 
                display: 'flex', 
                flexDirection: 'column',
                alignItems: 'center', 
                justifyContent: 'center',
                color: '#9a9ab5',
                gap: '0.5rem',
              }}>
                <p>Last tested: {new Date(currentStep.lastTestedAt).toLocaleString()}</p>
                <p style={{ fontSize: '0.85rem' }}>Run test again to see detailed logs</p>
              </div>
            ) : (
              <div style={{ 
                flex: 1, 
                display: 'flex', 
                flexDirection: 'column',
                alignItems: 'center', 
                justifyContent: 'center',
                color: '#9a9ab5',
                gap: '0.5rem',
              }}>
                <div style={{ fontSize: '2rem' }}>📋</div>
                <p>No execution logs yet</p>
                <p style={{ fontSize: '0.85rem' }}>Run a test to see logs here</p>
              </div>
            )}
          </div>
        )}

        {activeTab === 'output' && showOutputTab && (
          <div
            style={{
              height: '100%',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
            }}
          >
            {/* Output Sub-tabs */}
            <div
              style={{
                display: 'flex',
                gap: 0,
                borderBottom: '1px solid rgba(255,255,255,0.06)',
                padding: '0 1.25rem',
                background: 'rgba(0,0,0,0.3)',
              }}
            >
              {(['config', 'preview'] as OutputSubTab[]).map((subTab) => (
                <button
                  key={subTab}
                  onClick={() => setActiveOutputSubTab(subTab)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: activeOutputSubTab === subTab ? '#00ff41' : '#9a9ab5',
                    padding: '0.875rem 1.25rem',
                    fontSize: '0.875rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    position: 'relative',
                    transition: 'color 0.2s ease',
                    textTransform: 'capitalize',
                    borderBottom: activeOutputSubTab === subTab ? '2px solid #00ff41' : '2px solid transparent',
                  }}
                  onMouseEnter={(e) => {
                    if (activeOutputSubTab !== subTab) {
                      e.currentTarget.style.color = '#f2f2ff';
                    }
                  }}
                  onMouseLeave={(e) => {
                    if (activeOutputSubTab !== subTab) {
                      e.currentTarget.style.color = '#9a9ab5';
                    }
                  }}
                >
                  {subTab === 'config' ? 'Output Config' : 'Output Preview'}
                </button>
              ))}
            </div>

            {/* Output Config Sub-tab */}
            {activeOutputSubTab === 'config' && (
              <div
                style={{
                  height: '100%',
                  padding: '1.25rem',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '1.5rem',
                }}
              >
                {!isLastStep ? (
                  <div
                    style={{
                      padding: '2rem',
                      background: 'rgba(255,186,10,0.1)',
                      border: '1px solid rgba(255,186,10,0.3)',
                      borderRadius: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: '1rem',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '2.5rem' }}>ℹ️</div>
                    <div>
                      <h3
                        style={{
                          fontSize: '1rem',
                          fontWeight: 600,
                          color: '#ffba0a',
                          marginBottom: '0.5rem',
                        }}
                      >
                        Output Configuration
                      </h3>
                      <p
                        style={{
                          fontSize: '0.9rem',
                          color: '#9a9ab5',
                          lineHeight: 1.6,
                        }}
                      >
                        Output style and field mapping configuration applies to the final step output.
                        <br />
                        <br />
                        Switch to the last step ({steps.length > 0 ? `Step ${steps.length}` : 'final step'}) to configure how results are displayed in the mobile app.
                      </p>
                    </div>
                  </div>
                ) : prophecyId ? (
                  <OutputStyleMapper
                    prophecyId={prophecyId}
                    currentOutputStyle={(outputStyle as OutputStyle) || 'text'}
                    currentMapping={outputMapping}
                    onStyleChange={async (newStyle: OutputStyle) => {
                      try {
                        await propheciesApi.updateProphecy(prophecyId, { outputStyle: newStyle });
                        setOutputStyle(newStyle);
                        // Trigger event for OutputPreview
                        window.dispatchEvent(new CustomEvent('prophecyOutputStyleChanged', {
                          detail: { prophecyId, outputStyle: newStyle }
                        }));
                      } catch (error) {
                        console.error('Failed to update output style:', error);
                        throw error;
                      }
                    }}
                    onMappingChange={async (mapping: OutputMapping) => {
                      try {
                        // Save via desktop API endpoint (prophecy update)
                        await propheciesApi.updateProphecy(prophecyId, { 
                          outputMapping: mapping as any // Type assertion needed for now
                        });
                        setOutputMapping(mapping);
                      } catch (error) {
                        console.error('Failed to save output mapping:', error);
                        throw error;
                      }
                    }}
                  />
                ) : null}
              </div>
            )}

            {/* Output Preview Sub-tab */}
            {activeOutputSubTab === 'preview' && (
              <div
                style={{
                  height: '100%',
                  padding: '1.25rem',
                  overflowY: 'auto',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {executionResult && executionResult.output !== undefined ? (
                  <OutputPreview output={executionResult.output} prophecyId={prophecyId} outputMapping={outputMapping} />
                ) : (
                  <div style={{ 
                    flex: 1, 
                    display: 'flex', 
                    flexDirection: 'column',
                    alignItems: 'center', 
                    justifyContent: 'center',
                    color: '#9a9ab5',
                    gap: '0.5rem',
                    padding: '2rem 0',
                  }}>
                    {currentStep?.lastTestedAt ? (
                      <>
                        <div style={{ fontSize: '2rem' }}>📱</div>
                        <p>Last tested: {new Date(currentStep.lastTestedAt).toLocaleString()}</p>
                        <p style={{ fontSize: '0.85rem' }}>Run test again to see the output preview</p>
                      </>
                    ) : (
                      <>
                        <div style={{ fontSize: '2rem' }}>📱</div>
                        <p>No output yet</p>
                        <p style={{ fontSize: '0.85rem' }}>Run a test to see the output preview</p>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

// Output Preview Component - Shows step output in mobile-like format
interface OutputPreviewProps {
  output: unknown;
  prophecyId: string | null;
  outputMapping?: OutputMapping | null;
}

const OutputPreview = ({ output, prophecyId, outputMapping }: OutputPreviewProps) => {
  // Fetch output style from prophecy
  const [outputStyle, setOutputStyle] = useState<string>('text');
  // Carousel state for multiple items
  const [carouselIndex, setCarouselIndex] = useState(0);
  // Summary expand state
  const [summaryExpanded, setSummaryExpanded] = useState(false);
  
  useEffect(() => {
    if (!prophecyId) return;
    
    const fetchOutputStyle = async () => {
      try {
        const response = await fetch(`/api/prophecies/${prophecyId}/builder`);
        if (response.ok) {
          const data = await response.json();
          setOutputStyle(data.prophecy?.outputStyle || 'text');
        }
      } catch (error) {
        console.error('Failed to fetch output style:', error);
      }
    };
    
    fetchOutputStyle();
    
    // Listen for custom event when output style is updated
    const handleOutputStyleChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ prophecyId: string; outputStyle: string }>;
      if (customEvent.detail?.prophecyId === prophecyId) {
        // Update immediately from event detail
        setOutputStyle(customEvent.detail.outputStyle);
        // Also refetch to ensure we have the latest
        fetchOutputStyle();
      }
    };
    
    window.addEventListener('prophecyOutputStyleChanged', handleOutputStyleChange);
    
    return () => {
      window.removeEventListener('prophecyOutputStyleChanged', handleOutputStyleChange);
    };
  }, [prophecyId]);
  // Use the same parser as mobile to ensure consistency
  const parsed = extractRunContent(
    output && typeof output === 'object' ? output as Record<string, any> : null,
    null // No steps array needed for single step preview
  );
  
  // Reset carousel index when items change
  useEffect(() => {
    if (parsed.items && parsed.items.length > 0) {
      setCarouselIndex(0);
    }
  }, [parsed.items?.length]);

  // Check if output is empty
  const isEmpty = !parsed || (
    parsed.headline === 'Run completed' &&
    !parsed.preview &&
    !parsed.fullContent &&
    !parsed.items?.length &&
    !parsed.images?.length
  );

  if (isEmpty) {
    return (
      <div style={{
        flex: 1,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#9a9ab5',
        gap: '0.5rem',
        padding: '2rem',
      }}>
        <div style={{ fontSize: '2rem' }}>📭</div>
        <p style={{ fontSize: '1rem', fontWeight: 500 }}>No output from this step</p>
        <p style={{ fontSize: '0.85rem', textAlign: 'center', maxWidth: '400px' }}>
          This step executed successfully but didn't return any data. Some steps (like notification steps) may not return output.
        </p>
      </div>
    );
  }

  // Use parsed content (same as mobile) - this ensures desktop preview matches mobile exactly
  // Also preserve original output fields for rendering
  const originalDisplay = (output && typeof output === 'object' && '_display' in output) 
    ? (output as any)._display 
    : null;
  
  // Extract stats from original display if available (for stats output style)
  const stats = originalDisplay?.stats || originalDisplay?.statistics || undefined;
  
  // Extract images from mapped field if output mapping is configured
  let mappedImages: string[] | null = null;
  if (outputMapping?.slots?.images && output && typeof output === 'object') {
    const imagesMapping = outputMapping.slots.images;
    const outputObj = output as Record<string, any>;
    
    // Helper to get nested value from object using dot notation path
    const getNestedValue = (data: any, path: string): any => {
      if (!data || !path) return null;
      const parts = path.split('.');
      let current = data;
      for (const part of parts) {
        if (current === null || current === undefined) return null;
        if (part.includes('[')) {
          const [key, indexStr] = part.split('[');
          const index = parseInt(indexStr.replace(']', ''), 10);
          if (key) current = current[key];
          if (current && Array.isArray(current) && !isNaN(index)) {
            current = current[index];
          }
        } else {
          current = current[part];
        }
      }
      return current;
    };
    
    // Try to extract from mapped field path (legacy format)
    // Field paths in mappings are relative to the step output
    if (imagesMapping.fieldPath) {
      const fieldPath = imagesMapping.fieldPath;
      const mappedValue = getNestedValue(outputObj, fieldPath);
      
      if (Array.isArray(mappedValue)) {
        // Array of image URLs or objects with url/image properties
        mappedImages = mappedValue
          .map((item: any) => {
            if (typeof item === 'string') return item.trim();
            if (item && typeof item === 'object') {
              // Try common image URL properties
              return item.url || item.image || item.imageUrl || item.src || null;
            }
            return null;
          })
          .filter((img: string | null): img is string => typeof img === 'string' && img.trim().length > 0);
      } else if (typeof mappedValue === 'string' && mappedValue.trim()) {
        mappedImages = [mappedValue.trim()];
      } else if (mappedValue && typeof mappedValue === 'object') {
        // Single image object - try to extract URL
        const url = mappedValue.url || mappedValue.image || mappedValue.imageUrl || mappedValue.src;
        if (typeof url === 'string' && url.trim()) {
          mappedImages = [url.trim()];
        }
      }
    }
    
    // Also try segments format (new concatenated format)
    if (!mappedImages && imagesMapping.segments) {
      // For images, we typically want the field value, not concatenated text
      const imageSegment = imagesMapping.segments.find(s => s.type === 'field' && s.field);
      if (imageSegment?.field?.fieldPath) {
        const mappedValue = getNestedValue(outputObj, imageSegment.field.fieldPath);
        
        if (Array.isArray(mappedValue)) {
          mappedImages = mappedValue
            .map((item: any) => {
              if (typeof item === 'string') return item.trim();
              if (item && typeof item === 'object') {
                return item.url || item.image || item.imageUrl || item.src || null;
              }
              return null;
            })
            .filter((img: string | null): img is string => typeof img === 'string' && img.trim().length > 0);
        } else if (typeof mappedValue === 'string' && mappedValue.trim()) {
          mappedImages = [mappedValue.trim()];
        } else if (mappedValue && typeof mappedValue === 'object') {
          const url = mappedValue.url || mappedValue.image || mappedValue.imageUrl || mappedValue.src;
          if (typeof url === 'string' && url.trim()) {
            mappedImages = [url.trim()];
          }
        }
      }
    }
    
    console.log('[OutputPreview] Image mapping check:', {
      hasMapping: !!outputMapping?.slots?.images,
      fieldPath: imagesMapping.fieldPath,
      stepId: imagesMapping.stepId,
      stepName: imagesMapping.stepName,
      hasSegments: !!imagesMapping.segments,
      mappedImages: mappedImages?.length || 0,
      parsedImages: parsed.images?.length || 0,
    });
  }
  
  // Use mapped images if available, otherwise fall back to parsed images
  const finalImages = mappedImages || parsed.images;
  
  const display = {
    type: parsed.resultType,
    headline: parsed.headline,
    preview: parsed.preview,
    content: parsed.fullContent,
    items: parsed.items,
    images: finalImages,
    stats: stats, // Stats for stats output style
    deliveredTo: parsed.deliveredTo,
    deliveryNote: originalDisplay?.deliveryNote || undefined, // Delivery note from _display
    // Preserve original _display fields that might not be in parsed content
    data: originalDisplay?.type === 'data' ? originalDisplay.data : undefined,
    text: originalDisplay?.text || undefined,
    sections: originalDisplay?.sections || undefined, // Sections array from _display
  };

  // Render _display format (mobile preview)
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      gap: '1rem',
    }}>
      {/* Mobile Preview Card */}
      <div style={{
        background: 'rgba(0,0,0,0.4)',
        borderRadius: '12px',
        padding: '1.5rem',
        border: '1px solid rgba(255,255,255,0.1)',
        maxWidth: '400px',
        margin: '0 auto',
        width: '100%',
      }}>
        <div style={{
          fontSize: '0.75rem',
          color: '#9a9ab5',
          marginBottom: '0.5rem',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
        }}>
          Mobile Preview
        </div>

        {/* Headline */}
        {display.headline && (
          <h3 style={{
            fontSize: '1.1rem',
            fontWeight: 600,
            color: '#f2f2ff',
            marginBottom: '0.5rem',
            lineHeight: 1.3,
          }}>
            {display.headline}
          </h3>
        )}

        {/* Images (for images type OR text style) - position based on imagePosition setting (matching iOS) */}
        {/* For text style: show at top if imagePosition is 'top' (default), at bottom if 'bottom' */}
        {/* For other styles: always show at top */}
        {((display.type === 'images' || outputStyle === 'text') && display.images && Array.isArray(display.images) && display.images.length > 0) && 
         (outputStyle !== 'text' || !outputMapping?.imagePosition || outputMapping.imagePosition === 'top') && (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            marginTop: '0.5rem',
          }}>
            {(() => {
              const validImages = display.images.filter((imageUrl: string) => {
                // Validate image URL - reject emojis and invalid URLs
                if (!imageUrl || typeof imageUrl !== 'string') return false;
                if (imageUrl.length <= 2) return false; // Reject very short strings (emojis)
                if (!imageUrl.startsWith('http://') && !imageUrl.startsWith('https://')) return false;
                try {
                  new URL(imageUrl);
                  return true;
                } catch {
                  return false;
                }
              });
              
              if (validImages.length === 1) {
                // Single image - full width, respect aspect ratio (matching iOS)
                return (
                  <img
                    key={0}
                    src={validImages[0]}
                    alt={`Generated image`}
                    style={{
                      width: '100%',
                      maxWidth: '100%',
                      maxHeight: '400px',
                      borderRadius: '16px',
                      border: '1px solid rgba(255,255,255,0.1)',
                      objectFit: 'contain',
                    }}
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = 'none';
                    }}
                  />
                );
              } else if (validImages.length > 1) {
                // Multiple images - horizontal scroll (matching iOS)
                return (
                  <div style={{
                    display: 'flex',
                    gap: '12px',
                    overflowX: 'auto',
                    paddingBottom: '0.5rem',
                  }}>
                    {validImages.map((imageUrl: string, index: number) => (
                      <img
                        key={index}
                        src={imageUrl}
                        alt={`Generated image ${index + 1}`}
                        style={{
                          width: '280px',
                          maxHeight: '300px',
                          borderRadius: '12px',
                          border: '1px solid rgba(255,255,255,0.1)',
                          objectFit: 'contain',
                          flexShrink: 0,
                        }}
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ))}
                  </div>
                );
              }
              return null;
            })()}
          </div>
        )}

        {/* Preview/Summary - show AFTER images for image results, render as markdown matching iOS */}
        {/* For carousel: only show preview when items are empty (matching iOS) */}
        {display.preview && !(outputStyle === 'carousel' && display.items && display.items.length > 0) && (
          <div style={{
            fontSize: '0.95rem',
            color: '#9a9ab5',
            marginTop: display.type === 'images' ? '0.75rem' : '0',
            marginBottom: '0.75rem',
            lineHeight: 1.6,
          }}>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                p: ({ children }) => (
                  <p style={{ marginBottom: '0.5rem', whiteSpace: 'normal' }}>
                    {children}
                  </p>
                ),
                ul: ({ children }) => (
                  <ul style={{ marginLeft: '1.5rem', marginBottom: '0.5rem' }}>
                    {children}
                  </ul>
                ),
                ol: ({ children }) => (
                  <ol style={{ marginLeft: '1.5rem', marginBottom: '0.5rem' }}>
                    {children}
                  </ol>
                ),
                li: ({ children }) => (
                  <li style={{ marginBottom: '0.25rem' }}>
                    {children}
                  </li>
                ),
              }}
            >
              {display.preview.replace(/(?<!\n)\n(?!\n)/g, '\n\n')}
            </ReactMarkdown>
          </div>
        )}

        {/* Full content (for text output style) - render as markdown matching iOS */}
        {outputStyle === 'text' && display.content && display.content !== display.preview && (
          <div style={{
            fontSize: '0.95rem',
            color: '#f2f2ff',
            marginTop: display.preview ? '0.75rem' : '0',
            lineHeight: 1.6,
          }}>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                p: ({ children }) => (
                  <p style={{ marginBottom: '0.5rem', whiteSpace: 'normal' }}>
                    {children}
                  </p>
                ),
                ul: ({ children }) => (
                  <ul style={{ marginLeft: '1.5rem', marginBottom: '0.5rem' }}>
                    {children}
                  </ul>
                ),
                ol: ({ children }) => (
                  <ol style={{ marginLeft: '1.5rem', marginBottom: '0.5rem' }}>
                    {children}
                  </ol>
                ),
                li: ({ children }) => (
                  <li style={{ marginBottom: '0.25rem' }}>
                    {children}
                  </li>
                ),
              }}
            >
              {display.content.replace(/(?<!\n)\n(?!\n)/g, '\n\n')}
            </ReactMarkdown>
          </div>
        )}

        {/* Images at bottom (for text style when imagePosition is 'bottom') - matching iOS */}
        {outputStyle === 'text' && outputMapping?.imagePosition === 'bottom' && display.images && Array.isArray(display.images) && display.images.length > 0 && (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
            marginTop: '0.75rem',
          }}>
            {(() => {
              const validImages = display.images.filter((imageUrl: string) => {
                // Validate image URL - reject emojis and invalid URLs
                if (!imageUrl || typeof imageUrl !== 'string') return false;
                if (imageUrl.length <= 2) return false; // Reject very short strings (emojis)
                if (!imageUrl.startsWith('http://') && !imageUrl.startsWith('https://')) return false;
                try {
                  new URL(imageUrl);
                  return true;
                } catch {
                  return false;
                }
              });
              
              if (validImages.length === 1) {
                // Single image - full width, respect aspect ratio (matching iOS)
                return (
                  <img
                    key={0}
                    src={validImages[0]}
                    alt={`Generated image`}
                    style={{
                      width: '100%',
                      maxWidth: '100%',
                      maxHeight: '400px',
                      borderRadius: '16px',
                      border: '1px solid rgba(255,255,255,0.1)',
                      objectFit: 'contain',
                    }}
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = 'none';
                    }}
                  />
                );
              } else if (validImages.length > 1) {
                // Multiple images - horizontal scroll (matching iOS)
                return (
                  <div style={{
                    display: 'flex',
                    gap: '12px',
                    overflowX: 'auto',
                    paddingBottom: '0.5rem',
                  }}>
                    {validImages.map((imageUrl: string, index: number) => (
                      <img
                        key={index}
                        src={imageUrl}
                        alt={`Generated image ${index + 1}`}
                        style={{
                          width: '280px',
                          maxHeight: '300px',
                          borderRadius: '12px',
                          border: '1px solid rgba(255,255,255,0.1)',
                          objectFit: 'contain',
                          flexShrink: 0,
                        }}
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ))}
                  </div>
                );
              }
              return null;
            })()}
          </div>
        )}

        {/* Stats - render for stats output style (matching iOS StatsOutputView) */}
        {outputStyle === 'stats' && display.stats && Array.isArray(display.stats) && display.stats.length > 0 && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 1fr)',
            gap: '12px',
            marginTop: '0.5rem',
          }}>
            {display.stats.map((stat: any, index: number) => (
              <div
                key={index}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '1rem',
                  background: 'rgba(255,255,255,0.05)',
                  borderRadius: '16px',
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                {/* Emoji */}
                {stat.emoji && (
                  <div style={{ fontSize: '24px' }}>
                    {stat.emoji}
                  </div>
                )}
                
                {/* Big value with trend */}
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px',
                }}>
                  <div style={{
                    fontSize: '32px',
                    fontWeight: 'bold',
                    color: '#f2f2ff',
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                  }}>
                    {stat.value || '--'}
                  </div>
                  {stat.trend && (
                    <span style={{
                      fontSize: '14px',
                      fontWeight: 'bold',
                      color: stat.trend === 'up' ? '#00ff41' : stat.trend === 'down' ? '#ff6464' : '#9a9ab5',
                    }}>
                      {stat.trend === 'up' ? '↑' : stat.trend === 'down' ? '↓' : '−'}
                    </span>
                  )}
                </div>
                
                {/* Label */}
                <div style={{
                  fontSize: '0.8rem',
                  color: '#9a9ab5',
                  textAlign: 'center',
                }}>
                  {stat.label || 'Stat'}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* Fallback: If stats output style but no stats, show items as stats */}
        {outputStyle === 'stats' && (!display.stats || !Array.isArray(display.stats) || display.stats.length === 0) && display.items && Array.isArray(display.items) && display.items.length > 0 && (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, 1fr)',
            gap: '12px',
            marginTop: '0.5rem',
          }}>
            {display.items.map((item: any, index: number) => (
              <div
                key={index}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '1rem',
                  background: 'rgba(255,255,255,0.05)',
                  borderRadius: '16px',
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                {/* Emoji/Icon */}
                {item.emoji ? (
                  <div style={{ fontSize: '24px' }}>
                    {item.emoji}
                  </div>
                ) : (
                  <div style={{
                    width: '40px',
                    height: '40px',
                    borderRadius: '50%',
                    background: 'rgba(0,255,65,0.15)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}>
                    <span style={{ fontSize: '20px' }}>📋</span>
                  </div>
                )}
                
                {/* Value (from label) */}
                <div style={{
                  fontSize: '32px',
                  fontWeight: 'bold',
                  color: '#f2f2ff',
                  fontFamily: 'system-ui, -apple-system, sans-serif',
                }}>
                  {item.label || '--'}
                </div>
                
                {/* Label (from sublabel) */}
                {item.sublabel && (
                  <div style={{
                    fontSize: '0.8rem',
                    color: '#9a9ab5',
                    textAlign: 'center',
                  }}>
                    {item.sublabel}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        {/* Items - render based on output style */}
        {display.type === 'items' && display.items && Array.isArray(display.items) && (() => {
          // Carousel: Show hero card for single item, carousel for multiple
          if (outputStyle === 'carousel' && display.items.length > 0) {
            // Single item - show hero card layout with description (matching iOS exactly)
            if (display.items.length === 1) {
              const item = display.items[0];
              const description = display.preview || display.content;
              // Preprocess description: convert single \n to double \n\n for markdown paragraph breaks
              const processedDescription = description ? description.replace(/(?<!\n)\n(?!\n)/g, '\n\n') : null;
              
              return (
                <div style={{ marginTop: '0.5rem' }}>
                  {/* Hero image - maxHeight 400px matching iOS */}
                  {item.image && (() => {
                    // Validate image URL - reject emojis and invalid URLs
                    const isValidImage = typeof item.image === 'string' &&
                      item.image.length > 2 &&
                      (item.image.startsWith('http://') || item.image.startsWith('https://')) &&
                      (() => {
                        try {
                          new URL(item.image);
                          return true;
                        } catch {
                          return false;
                        }
                      })();
                    
                    return isValidImage ? (
                      <img
                        src={item.image}
                        alt={item.label}
                        style={{
                          width: '100%',
                          maxHeight: '400px',
                          borderRadius: '16px',
                          marginBottom: '1rem',
                          border: '1px solid rgba(255,255,255,0.1)',
                          objectFit: 'cover',
                        }}
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      // Not a valid URL - treat as emoji/text and display directly (matching iOS)
                      <div style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '100%',
                        height: '200px',
                        fontSize: '80px',
                        marginBottom: '1rem',
                      }}>
                        {item.image}
                      </div>
                    );
                  })()}
                  
                  {/* Title - headline font */}
                  <div style={{
                    fontSize: '1.25rem',
                    fontWeight: 600,
                    color: '#f2f2ff',
                    marginBottom: '0.5rem',
                    lineHeight: 1.3,
                  }}>
                    {item.label || 'Item'}
                  </div>
                  
                  {/* Subtitle - subheadline font */}
                  {item.sublabel && (
                    <div style={{
                      fontSize: '1rem',
                      color: '#9a9ab5',
                      marginBottom: '1rem',
                      lineHeight: 1.4,
                    }}>
                      {item.sublabel}
                    </div>
                  )}
                  
                  {/* Description (from preview or fullContent) - render as markdown matching iOS */}
                  {processedDescription && (
                    <div style={{
                      fontSize: '0.95rem',
                      color: '#f2f2ff',
                      lineHeight: 1.6,
                    }}>
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          p: ({ children }) => (
                            <p style={{ marginBottom: '0.5rem', whiteSpace: 'normal' }}>
                              {children}
                            </p>
                          ),
                          ul: ({ children }) => (
                            <ul style={{ marginLeft: '1.5rem', marginBottom: '0.5rem' }}>
                              {children}
                            </ul>
                          ),
                          ol: ({ children }) => (
                            <ol style={{ marginLeft: '1.5rem', marginBottom: '0.5rem' }}>
                              {children}
                            </ol>
                          ),
                          li: ({ children }) => (
                            <li style={{ marginBottom: '0.25rem' }}>
                              {children}
                            </li>
                          ),
                        }}
                      >
                        {processedDescription}
                      </ReactMarkdown>
                    </div>
                  )}
                </div>
              );
            }
            
            // Multiple items - show carousel (matching iOS TabView)
            const currentItem = display.items[carouselIndex] || display.items[0];
            return (
              <div style={{ marginTop: '0.5rem' }}>
                {/* Current card with image */}
                {currentItem.image && (() => {
                  // Validate image URL - reject emojis and invalid URLs
                  const isValidImage = typeof currentItem.image === 'string' &&
                    currentItem.image.length > 2 &&
                    (currentItem.image.startsWith('http://') || currentItem.image.startsWith('https://')) &&
                    (() => {
                      try {
                        new URL(currentItem.image);
                        return true;
                      } catch {
                        return false;
                      }
                    })();
                  
                  return isValidImage ? (
                    <img
                      src={currentItem.image}
                      alt={currentItem.label}
                      style={{
                        width: '100%',
                        aspectRatio: '1',
                        borderRadius: '12px',
                        marginBottom: '0.75rem',
                        border: '1px solid rgba(255,255,255,0.1)',
                        objectFit: 'cover',
                      }}
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                      }}
                    />
                  ) : (
                    // Not a valid URL - treat as emoji/text and display directly (matching iOS)
                    <div style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      width: '100%',
                      aspectRatio: '1',
                      background: 'rgba(255,255,255,0.05)',
                      borderRadius: '12px',
                      marginBottom: '0.75rem',
                      fontSize: '3rem',
                    }}>
                      {currentItem.image}
                    </div>
                  );
                })()}
                {!currentItem.image && (
                  <div style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '100%',
                    aspectRatio: '1',
                    background: 'rgba(255,255,255,0.05)',
                    borderRadius: '12px',
                    marginBottom: '0.75rem',
                    fontSize: currentItem.emoji ? '3rem' : '2rem',
                  }}>
                    {currentItem.emoji || '📋'}
                  </div>
                )}
                
                {/* Title and subtitle */}
                <div style={{
                  fontSize: '1.1rem',
                  fontWeight: 600,
                  color: '#f2f2ff',
                  marginBottom: '0.25rem',
                }}>
                  {currentItem.label || 'Item'}
                </div>
                {currentItem.sublabel && (
                  <div style={{
                    fontSize: '0.9rem',
                    color: '#9a9ab5',
                  }}>
                    {currentItem.sublabel}
                  </div>
                )}
                
                {/* Pagination indicator with click handlers */}
                <div style={{
                  display: 'flex',
                  gap: '6px',
                  marginTop: '0.75rem',
                  justifyContent: 'center',
                  alignItems: 'center',
                }}>
                  {display.items.map((_, index) => (
                    <button
                      key={index}
                      onClick={() => setCarouselIndex(index)}
                      style={{
                        width: '8px',
                        height: '8px',
                        borderRadius: '50%',
                        background: index === carouselIndex ? '#00ff41' : 'rgba(255,255,255,0.3)',
                        border: 'none',
                        cursor: 'pointer',
                        padding: 0,
                        transition: 'background 0.2s ease',
                      }}
                      aria-label={`Go to item ${index + 1}`}
                    />
                  ))}
                </div>
              </div>
            );
          }
          
          // Grid: Horizontal cards (2-3 per row, matching iOS GridOutputView exactly)
          if (outputStyle === 'grid') {
            const hasLongText = display.items.some((item: any) => 
              (item.label?.length > 15) || (item.sublabel?.length > 20)
            );
            const columnCount = hasLongText ? 2 : 3;
            
            return (
              <div style={{
                display: 'grid',
                gridTemplateColumns: `repeat(${columnCount}, 1fr)`,
                gap: '12px',
                marginTop: '0.5rem',
              }}>
                {display.items.map((item: any, index: number) => (
                  <div
                    key={index}
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                      padding: '1rem',
                      background: 'rgba(255,255,255,0.05)',
                      borderRadius: '12px',
                      border: '1px solid rgba(255,255,255,0.1)',
                      alignItems: 'flex-start',
                    }}
                  >
                    {/* Image/Emoji/Icon at top - matching iOS */}
                    {item.image && (() => {
                      const isValidImage = typeof item.image === 'string' &&
                        item.image.length > 2 &&
                        (item.image.startsWith('http://') || item.image.startsWith('https://')) &&
                        (() => {
                          try {
                            new URL(item.image);
                            return true;
                          } catch {
                            return false;
                          }
                        })();
                      
                      return isValidImage ? (
                        <img
                          src={item.image}
                          alt={item.label}
                          style={{
                            width: '40px',
                            height: '40px',
                            borderRadius: '8px',
                            objectFit: 'cover',
                          }}
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        <div style={{ fontSize: '32px', lineHeight: 1 }}>{item.image}</div>
                      );
                    })()}
                    {!item.image && item.emoji ? (
                      <div style={{ fontSize: '32px', lineHeight: 1 }}>
                        {item.emoji}
                      </div>
                    ) : !item.image ? (
                      <div style={{
                        width: '40px',
                        height: '40px',
                        borderRadius: '50%',
                        background: 'rgba(0,255,65,0.15)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}>
                        <span style={{ fontSize: '20px' }}>📋</span>
                      </div>
                    ) : null}
                    {/* Label - bodyBold font matching iOS */}
                    <div style={{
                      fontSize: '0.95rem',
                      fontWeight: 600,
                      color: '#f2f2ff',
                      lineHeight: 1.3,
                      display: '-webkit-box',
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: 'vertical',
                      overflow: 'hidden',
                    }}>
                      {item.label || 'Item'}
                    </div>
                    {/* Sublabel - caption font matching iOS */}
                    {item.sublabel && (
                      <div style={{
                        fontSize: '0.8rem',
                        color: '#9a9ab5',
                        lineHeight: 1.3,
                        display: '-webkit-box',
                        WebkitLineClamp: 2,
                        WebkitBoxOrient: 'vertical',
                        overflow: 'hidden',
                      }}>
                        {item.sublabel}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            );
          }
          
          // Cards: Vertical stacked cards (matching iOS CardsOutputView exactly)
          if (outputStyle === 'cards') {
            return (
              <div style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '12px',
                marginTop: '0.5rem',
              }}>
                {display.items.map((item: any, index: number) => (
                  <div
                    key={index}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '16px',
                      padding: '1rem',
                      background: 'rgba(255,255,255,0.05)',
                      borderRadius: '16px',
                      border: '1px solid rgba(255,255,255,0.1)',
                    }}
                  >
                    {/* Image/Large emoji/icon - 36px matching iOS */}
                    {item.image && (() => {
                      const isValidImage = typeof item.image === 'string' &&
                        item.image.length > 2 &&
                        (item.image.startsWith('http://') || item.image.startsWith('https://')) &&
                        (() => {
                          try {
                            new URL(item.image);
                            return true;
                          } catch {
                            return false;
                          }
                        })();
                      
                      return isValidImage ? (
                        <img
                          src={item.image}
                          alt={item.label}
                          style={{
                            width: '60px',
                            height: '60px',
                            borderRadius: '12px',
                            objectFit: 'cover',
                            flexShrink: 0,
                          }}
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        <div style={{
                          fontSize: '36px',
                          lineHeight: 1,
                          flexShrink: 0,
                        }}>
                          {item.image}
                        </div>
                      );
                    })()}
                    {!item.image && item.emoji ? (
                      <div style={{
                        fontSize: '36px',
                        lineHeight: 1,
                        flexShrink: 0,
                      }}>
                        {item.emoji}
                      </div>
                    ) : !item.image ? (
                      <div style={{
                        width: '50px',
                        height: '50px',
                        borderRadius: '50%',
                        background: 'rgba(0,255,65,0.15)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}>
                        <span style={{ fontSize: '22px' }}>📋</span>
                      </div>
                    ) : null}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      {/* Label - headline font matching iOS */}
                      <div style={{
                        fontSize: '1.25rem',
                        fontWeight: 600,
                        color: '#f2f2ff',
                        marginBottom: item.sublabel ? '4px' : 0,
                        lineHeight: 1.3,
                      }}>
                        {item.label || 'Item'}
                      </div>
                      {/* Sublabel - body font matching iOS */}
                      {item.sublabel && (
                        <div style={{
                          fontSize: '0.95rem',
                          color: '#9a9ab5',
                          lineHeight: 1.4,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                        }}>
                          {item.sublabel}
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            );
          }
          
          // Summary: Expandable list with key points (matching iOS SummaryOutputView)
          if (outputStyle === 'summary') {
            return (
              <div style={{
                display: 'flex',
                flexDirection: 'column',
                gap: '0.5rem',
                marginTop: '0.5rem',
              }}>
                {display.items.slice(0, summaryExpanded ? display.items.length : 3).map((item: any, index: number) => (
                  <div
                    key={index}
                    style={{
                      display: 'flex',
                      alignItems: 'flex-start',
                      gap: '8px',
                    }}
                  >
                    {/* Image/Emoji/Icon */}
                    {item.image && (() => {
                      const isValidImage = typeof item.image === 'string' &&
                        item.image.length > 2 &&
                        (item.image.startsWith('http://') || item.image.startsWith('https://')) &&
                        (() => {
                          try {
                            new URL(item.image);
                            return true;
                          } catch {
                            return false;
                          }
                        })();
                      
                      return isValidImage ? (
                        <img
                          src={item.image}
                          alt={item.label}
                          style={{
                            width: '20px',
                            height: '20px',
                            borderRadius: '4px',
                            objectFit: 'cover',
                          }}
                          onError={(e) => {
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      ) : (
                        <span style={{ fontSize: '14px' }}>{item.image}</span>
                      );
                    })()}
                    {!item.image && item.emoji && (
                      <span style={{ fontSize: '14px' }}>{item.emoji}</span>
                    )}
                    {!item.image && !item.emoji && (
                      <span style={{ fontSize: '14px', color: '#00ff41' }}>•</span>
                    )}
                    
                    {/* Label */}
                    <div style={{
                      fontSize: '0.95rem',
                      color: '#f2f2ff',
                      flex: 1,
                    }}>
                      {item.label || 'Item'}
                    </div>
                  </div>
                ))}
                
                {display.items.length > 3 && (
                  <button
                    onClick={() => setSummaryExpanded(!summaryExpanded)}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#00ff41',
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      padding: '0.5rem 0',
                      textAlign: 'left',
                      marginTop: '0.5rem',
                    }}
                  >
                    {summaryExpanded ? 'Show less' : `Show ${display.items.length - 3} more`}
                  </button>
                )}
                
                {/* Full content expandable - render with line breaks preserved (matching iOS) */}
                {display.content && (
                  <details style={{
                    marginTop: '0.5rem',
                  }}>
                    <summary style={{
                      cursor: 'pointer',
                      color: '#00ff41',
                      fontSize: '0.95rem',
                      userSelect: 'none',
                    }}>
                      Read more
                    </summary>
                    <div style={{
                      marginTop: '0.5rem',
                      fontSize: '0.95rem',
                      color: '#f2f2ff',
                      lineHeight: 1.6,
                    }}>
                      <ReactMarkdown
                        remarkPlugins={[remarkGfm]}
                        components={{
                          p: ({ children }) => (
                            <p style={{ marginBottom: '0.5rem', whiteSpace: 'normal' }}>
                              {children}
                            </p>
                          ),
                          ul: ({ children }) => (
                            <ul style={{ marginLeft: '1.5rem', marginBottom: '0.5rem' }}>
                              {children}
                            </ul>
                          ),
                          ol: ({ children }) => (
                            <ol style={{ marginLeft: '1.5rem', marginBottom: '0.5rem' }}>
                              {children}
                            </ol>
                          ),
                          li: ({ children }) => (
                            <li style={{ marginBottom: '0.25rem' }}>
                              {children}
                            </li>
                          ),
                        }}
                      >
                        {display.content.replace(/(?<!\n)\n(?!\n)/g, '\n\n')}
                      </ReactMarkdown>
                    </div>
                  </details>
                )}
              </div>
            );
          }
          
          // Default: List (for list, text, or unknown styles)
          return (
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
              marginTop: '0.5rem',
            }}>
              {display.items.map((item: any, index: number) => (
                <div
                  key={index}
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '0.75rem',
                    padding: '0.75rem',
                    background: 'rgba(255,255,255,0.05)',
                    borderRadius: '8px',
                    border: '1px solid rgba(255,255,255,0.08)',
                  }}
                >
                  {/* Image/Emoji/Icon */}
                  {item.image && (() => {
                    const isValidImage = typeof item.image === 'string' &&
                      item.image.length > 2 &&
                      (item.image.startsWith('http://') || item.image.startsWith('https://')) &&
                      (() => {
                        try {
                          new URL(item.image);
                          return true;
                        } catch {
                          return false;
                        }
                      })();
                    
                    return isValidImage ? (
                      <img
                        src={item.image}
                        alt={item.label}
                        style={{
                          width: '40px',
                          height: '40px',
                          borderRadius: '8px',
                          objectFit: 'cover',
                          flexShrink: 0,
                        }}
                        onError={(e) => {
                          (e.target as HTMLImageElement).style.display = 'none';
                        }}
                      />
                    ) : (
                      <div style={{
                        fontSize: '1.5rem',
                        lineHeight: 1,
                        flexShrink: 0,
                      }}>
                        {item.image}
                      </div>
                    );
                  })()}
                  {!item.image && (
                    <div style={{
                      fontSize: '1.5rem',
                      lineHeight: 1,
                      flexShrink: 0,
                    }}>
                      {item.emoji || (item.icon ? '📋' : '•')}
                    </div>
                  )}
                  
                  {/* Label and Sublabel */}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{
                      fontSize: '0.95rem',
                      fontWeight: 500,
                      color: '#f2f2ff',
                      marginBottom: item.sublabel ? '0.25rem' : 0,
                    }}>
                      {item.label || 'Item'}
                    </div>
                    {item.sublabel && (
                      <div style={{
                        fontSize: '0.85rem',
                        color: '#9a9ab5',
                      }}>
                        {item.sublabel}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          );
        })()}

        {/* Sections (from _display.sections) - render after preview */}
        {display.sections && Array.isArray(display.sections) && display.sections.length > 0 && (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            marginTop: '0.5rem',
          }}>
            {display.sections.map((section: any, index: number) => {
              // Image section
              if (section.type === 'image' && section.url) {
                // Validate image URL - reject emojis and invalid URLs
                const isValidImage = typeof section.url === 'string' &&
                  section.url.length > 2 &&
                  (section.url.startsWith('http://') || section.url.startsWith('https://')) &&
                  (() => {
                    try {
                      new URL(section.url);
                      return true;
                    } catch {
                      return false;
                    }
                  })();
                
                if (!isValidImage) return null;
                
                return (
                  <img
                    key={index}
                    src={section.url}
                    alt={section.alt || `Image ${index + 1}`}
                    style={{
                      width: '100%',
                      borderRadius: '8px',
                      border: '1px solid rgba(255,255,255,0.1)',
                    }}
                    onError={(e) => {
                      (e.target as HTMLImageElement).style.display = 'none';
                    }}
                  />
                );
              }
              
              // Text section
              if (section.type === 'text' && section.content) {
                return (
                  <div
                    key={index}
                    style={{
                      fontSize: '0.9rem',
                      color: '#9a9ab5',
                      lineHeight: 1.6,
                    }}
                  >
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm]}
                      components={{
                        h1: ({ children }) => <h1 style={{ fontSize: '1.5rem', fontWeight: 600, color: '#f2f2ff', marginTop: '1rem', marginBottom: '0.5rem' }}>{children}</h1>,
                        h2: ({ children }) => <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#f2f2ff', marginTop: '0.75rem', marginBottom: '0.5rem' }}>{children}</h2>,
                        h3: ({ children }) => <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#f2f2ff', marginTop: '0.5rem', marginBottom: '0.25rem' }}>{children}</h3>,
                        p: ({ children }) => <p style={{ marginTop: '0.5rem', marginBottom: '0.5rem', margin: 0 }}>{children}</p>,
                        strong: ({ children }) => <strong style={{ fontWeight: 600, color: '#f2f2ff' }}>{children}</strong>,
                        em: ({ children }) => <em style={{ fontStyle: 'italic' }}>{children}</em>,
                        ul: ({ children }) => <ul style={{ marginTop: '0.5rem', marginBottom: '0.5rem', paddingLeft: '1.5rem' }}>{children}</ul>,
                        ol: ({ children }) => <ol style={{ marginTop: '0.5rem', marginBottom: '0.5rem', paddingLeft: '1.5rem' }}>{children}</ol>,
                        li: ({ children }) => <li style={{ marginTop: '0.25rem' }}>{children}</li>,
                        hr: () => <hr style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.1)', marginTop: '1rem', marginBottom: '1rem' }} />,
                        code: ({ children, className }) => (
                          <code style={{
                            background: 'rgba(0,0,0,0.3)',
                            padding: '0.125rem 0.25rem',
                            borderRadius: '4px',
                            fontSize: '0.85em',
                            fontFamily: 'monospace',
                          }}>
                            {children}
                          </code>
                        ),
                      }}
                    >
                      {section.content}
                    </ReactMarkdown>
                  </div>
                );
              }
              
              return null;
            })}
          </div>
        )}

        {/* Data (for data type - key/value pairs) */}
        {display.type === 'data' && display.data && typeof display.data === 'object' && (
          <div style={{
            display: 'flex',
            flexDirection: 'column',
            gap: '0.25rem',
            marginTop: '0.5rem',
            background: 'rgba(255,255,255,0.03)',
            borderRadius: '8px',
            padding: '0.75rem',
          }}>
            {Object.entries(display.data).map(([key, value], index) => (
              <div
                key={index}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '0.5rem 0',
                  borderBottom: index < Object.entries(display.data).length - 1 ? '1px solid rgba(255,255,255,0.08)' : 'none',
                }}
              >
                <span style={{ color: '#9a9ab5', fontSize: '0.9rem' }}>{key}</span>
                <span style={{ color: '#f2f2ff', fontSize: '0.9rem', fontWeight: 500 }}>{String(value)}</span>
              </div>
            ))}
          </div>
        )}

        {/* Content (for text type) */}
        {display.type === 'text' && display.content && (() => {
          // Preprocess content: ensure line breaks are preserved for markdown
          // Markdown requires double line breaks (\n\n) for paragraphs
          // Convert single line breaks to double line breaks, but preserve existing double breaks
          const contentStr = String(display.content);
          // Replace single \n (not followed by another \n) with \n\n
          const processedContent = contentStr.replace(/(?<!\n)\n(?!\n)/g, '\n\n');
          
          return (
            <div style={{
              fontSize: '0.875rem',
              color: '#f2f2ff',
              lineHeight: 1.6,
              wordBreak: 'break-word',
              padding: '0.75rem',
              background: 'rgba(255,255,255,0.03)',
              borderRadius: '8px',
              marginTop: '0.5rem',
            }}>
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  h1: ({ children }) => <h1 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#f2f2ff', marginTop: '0.75rem', marginBottom: '0.5rem' }}>{children}</h1>,
                  h2: ({ children }) => <h2 style={{ fontSize: '1rem', fontWeight: 600, color: '#f2f2ff', marginTop: '0.75rem', marginBottom: '0.5rem' }}>{children}</h2>,
                  h3: ({ children }) => <h3 style={{ fontSize: '0.95rem', fontWeight: 600, color: '#f2f2ff', marginTop: '0.5rem', marginBottom: '0.375rem' }}>{children}</h3>,
                  p: ({ children }) => <p style={{ fontSize: '0.875rem', marginTop: '0.5rem', marginBottom: '0.5rem', lineHeight: 1.6 }}>{children}</p>,
                  strong: ({ children }) => <strong style={{ fontWeight: 600, color: '#f2f2ff' }}>{children}</strong>,
                  em: ({ children }) => <em style={{ fontStyle: 'italic' }}>{children}</em>,
                  ul: ({ children }) => <ul style={{ fontSize: '0.875rem', marginTop: '0.5rem', marginBottom: '0.5rem', paddingLeft: '1.5rem', lineHeight: 1.6 }}>{children}</ul>,
                  ol: ({ children }) => <ol style={{ fontSize: '0.875rem', marginTop: '0.5rem', marginBottom: '0.5rem', paddingLeft: '1.5rem', lineHeight: 1.6 }}>{children}</ol>,
                  li: ({ children }) => <li style={{ fontSize: '0.875rem', marginTop: '0.25rem', marginBottom: '0.125rem', lineHeight: 1.6 }}>{children}</li>,
                  hr: () => <hr style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.1)', marginTop: '1rem', marginBottom: '1rem' }} />,
                  code: ({ children, className }) => (
                    <code style={{
                      background: 'rgba(0,0,0,0.3)',
                      padding: '0.125rem 0.25rem',
                      borderRadius: '4px',
                      fontSize: '0.8em',
                      fontFamily: 'monospace',
                      whiteSpace: 'pre-wrap',
                    }}>
                      {children}
                    </code>
                  ),
                }}
              >
                {processedContent}
              </ReactMarkdown>
            </div>
          );
        })()}

        {/* Also show text if present and type is not 'text' (some outputs use 'text' field directly) */}
        {display.type !== 'text' && display.text && (
          <div style={{
            fontSize: '0.9rem',
            color: '#f2f2ff',
            lineHeight: 1.6,
            wordBreak: 'break-word',
            padding: '0.75rem',
            background: 'rgba(255,255,255,0.03)',
            borderRadius: '8px',
            marginTop: '0.5rem',
          }}>
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                h1: ({ children }) => <h1 style={{ fontSize: '1.5rem', fontWeight: 600, color: '#f2f2ff', marginTop: '1rem', marginBottom: '0.5rem' }}>{children}</h1>,
                h2: ({ children }) => <h2 style={{ fontSize: '1.25rem', fontWeight: 600, color: '#f2f2ff', marginTop: '0.75rem', marginBottom: '0.5rem' }}>{children}</h2>,
                h3: ({ children }) => <h3 style={{ fontSize: '1.1rem', fontWeight: 600, color: '#f2f2ff', marginTop: '0.5rem', marginBottom: '0.25rem' }}>{children}</h3>,
                p: ({ children }) => <p style={{ marginTop: '0.5rem', marginBottom: '0.5rem' }}>{children}</p>,
                strong: ({ children }) => <strong style={{ fontWeight: 600, color: '#f2f2ff' }}>{children}</strong>,
                em: ({ children }) => <em style={{ fontStyle: 'italic' }}>{children}</em>,
                ul: ({ children }) => <ul style={{ marginTop: '0.5rem', marginBottom: '0.5rem', paddingLeft: '1.5rem' }}>{children}</ul>,
                ol: ({ children }) => <ol style={{ marginTop: '0.5rem', marginBottom: '0.5rem', paddingLeft: '1.5rem' }}>{children}</ol>,
                li: ({ children }) => <li style={{ marginTop: '0.25rem' }}>{children}</li>,
                hr: () => <hr style={{ border: 'none', borderTop: '1px solid rgba(255,255,255,0.1)', marginTop: '1rem', marginBottom: '1rem' }} />,
                code: ({ children, className }) => (
                  <code style={{
                    background: 'rgba(0,0,0,0.3)',
                    padding: '0.125rem 0.25rem',
                    borderRadius: '4px',
                    fontSize: '0.85em',
                    fontFamily: 'monospace',
                  }}>
                    {children}
                  </code>
                ),
              }}
            >
              {display.text}
            </ReactMarkdown>
          </div>
        )}

        {/* Delivered To */}
        {display.deliveredTo && (
          <div style={{
            marginTop: '0.75rem',
            paddingTop: '0.75rem',
            borderTop: '1px solid rgba(255,255,255,0.1)',
            fontSize: '0.8rem',
            color: '#9a9ab5',
          }}>
            Delivered to: {display.deliveredTo}
          </div>
        )}
      </div>

      {/* Raw Output Toggle */}
      <details style={{
        background: 'rgba(0,0,0,0.3)',
        borderRadius: '8px',
        padding: '0.75rem',
        border: '1px solid rgba(255,255,255,0.1)',
      }}>
        <summary style={{
          cursor: 'pointer',
          color: '#9a9ab5',
          fontSize: '0.85rem',
          fontWeight: 500,
          userSelect: 'none',
        }}>
          View Raw Output
        </summary>
        <pre style={{
          marginTop: '0.75rem',
          padding: '0.75rem',
          background: 'rgba(0,0,0,0.3)',
          borderRadius: '6px',
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: '0.8rem',
          color: '#f2f2ff',
          overflow: 'auto',
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-word',
        }}>
          {JSON.stringify(output, null, 2)}
        </pre>
      </details>
    </div>
  );
};

// Integration Browser Component (shown when an API is selected from dropdown)
interface IntegrationBrowserProps {
  integration: BuilderIntegration;
  onInsertCode: (snippet: string) => void;
}

const IntegrationBrowser = ({ integration, onInsertCode }: IntegrationBrowserProps) => {
  const statusColors = {
    connected: { bg: 'rgba(0,247,160,0.15)', color: '#00f7a0', label: 'Connected' },
    expired: { bg: 'rgba(255,186,10,0.15)', color: '#ffba0a', label: 'Expired' },
    not_configured: { bg: 'rgba(255,255,255,0.08)', color: '#9a9ab5', label: 'Not Configured' },
    error: { bg: 'rgba(255,77,109,0.15)', color: '#ff4d6d', label: 'Error' },
  };
  
  const statusStyle = statusColors[integration.status] || statusColors.not_configured;
  const endpoints = integration.metadata?.endpoints || [];
  const capabilities = integration.metadata?.capabilities || [];
  const hasEndpoints = endpoints.length > 0;
  const hasCapabilities = capabilities.length > 0;
  const hasMetadata = hasEndpoints || hasCapabilities || integration.metadata?.baseUrl;
  
  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: '1rem',
      }}
    >
      {/* Status & Info Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.75rem',
          background: 'rgba(0,0,0,0.3)',
          borderRadius: '8px',
          border: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <span
            style={{
              padding: '0.25rem 0.5rem',
              borderRadius: '4px',
              fontSize: '0.7rem',
              fontWeight: 600,
              background: statusStyle.bg,
              color: statusStyle.color,
            }}
          >
            {statusStyle.label}
          </span>
          {integration.metadata?.apiVersion && (
            <span style={{ fontSize: '0.8rem', color: '#9a9ab5' }}>
              v{integration.metadata.apiVersion}
            </span>
          )}
        </div>
        {integration.metadata?.docsUrl && (
          <a
            href={integration.metadata.docsUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              fontSize: '0.75rem',
              color: '#00bfff',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.3rem',
            }}
          >
            Docs ↗
          </a>
        )}
      </div>
      
      {/* Capabilities */}
      {hasCapabilities && (
        <div>
          <div
            style={{
              fontSize: '0.7rem',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: '#9a9ab5',
              marginBottom: '0.5rem',
            }}
          >
            Capabilities
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem' }}>
            {capabilities.map((cap, i) => (
              <span
                key={i}
                style={{
                  padding: '0.3rem 0.6rem',
                  background: 'rgba(255,255,255,0.05)',
                  borderRadius: '6px',
                  fontSize: '0.75rem',
                  color: '#c8c8d0',
                }}
              >
                {cap}
              </span>
            ))}
          </div>
        </div>
      )}
      
      {/* Endpoints */}
      {hasEndpoints && (
        <div>
          <div
            style={{
              fontSize: '0.7rem',
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
              color: '#9a9ab5',
              marginBottom: '0.5rem',
            }}
          >
            Endpoints ({endpoints.length})
          </div>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.5rem',
            }}
          >
            {endpoints.map((endpoint) => (
              <EndpointRow
                key={endpoint.id}
                endpoint={endpoint}
                providerName={integration.name}
                onInsertCode={onInsertCode}
              />
            ))}
          </div>
        </div>
      )}
      
      {/* No metadata yet */}
      {!hasMetadata && (
        <div
          style={{
            padding: '1.5rem',
            textAlign: 'center',
            background: 'rgba(0,0,0,0.3)',
            border: '1px dashed rgba(255,255,255,0.15)',
            borderRadius: '8px',
          }}
        >
          <div style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>🔍</div>
          <p style={{ color: '#f2f2ff', marginBottom: '0.25rem', fontSize: '0.9rem' }}>
            No endpoints discovered yet
          </p>
          <p style={{ color: '#9a9ab5', fontSize: '0.8rem' }}>
            Ask the AI to explore this API&apos;s capabilities
          </p>
        </div>
      )}
    </div>
  );
};

// Endpoint Row Component
interface EndpointRowProps {
  endpoint: IntegrationEndpoint;
  providerName: string;
  onInsertCode: (snippet: string) => void;
}

const EndpointRow = ({ endpoint, providerName, onInsertCode }: EndpointRowProps) => {
  const methodColors: Record<string, { bg: string; color: string }> = {
    GET: { bg: 'rgba(0,247,160,0.15)', color: '#00f7a0' },
    POST: { bg: 'rgba(0,191,255,0.15)', color: '#00bfff' },
    PUT: { bg: 'rgba(255,186,10,0.15)', color: '#ffba0a' },
    PATCH: { bg: 'rgba(102,0,255,0.15)', color: '#9966ff' },
    DELETE: { bg: 'rgba(255,77,109,0.15)', color: '#ff4d6d' },
  };
  
  const methodStyle = methodColors[endpoint.method] || methodColors.GET;
  
  // Generate a code snippet for this endpoint
  const generateSnippet = () => {
    const sanitizedProvider = providerName.toLowerCase().replace(/[^a-z0-9]/g, '_');
    if (endpoint.method === 'GET') {
      return `// ${endpoint.name || endpoint.path}
const response = await fetch('${endpoint.path}', {
  headers: { 'Authorization': 'Bearer ' + getCredential('${sanitizedProvider}') }
});
const data = await response.json();
console.log(data);`;
    } else {
      return `// ${endpoint.name || endpoint.path}
const response = await fetch('${endpoint.path}', {
  method: '${endpoint.method}',
  headers: {
    'Authorization': 'Bearer ' + getCredential('${sanitizedProvider}'),
    'Content-Type': 'application/json'
  },
  body: JSON.stringify({
    // Add your request body here
  })
});
const data = await response.json();
console.log(data);`;
    }
  };
  
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        padding: '0.5rem 0.75rem',
        background: 'rgba(255,255,255,0.03)',
        borderRadius: '8px',
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: '0.8rem',
      }}
    >
      {/* Method badge */}
      <span
        style={{
          fontWeight: 700,
          fontSize: '0.65rem',
          padding: '0.2rem 0.4rem',
          borderRadius: '4px',
          minWidth: '44px',
          textAlign: 'center',
          background: methodStyle.bg,
          color: methodStyle.color,
          flexShrink: 0,
        }}
      >
        {endpoint.method}
      </span>
      
      {/* Path */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div
          style={{
            color: '#f2f2ff',
            opacity: 0.9,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {endpoint.path}
        </div>
        {endpoint.description && (
          <div
            style={{
              fontSize: '0.7rem',
              color: '#9a9ab5',
              marginTop: '0.15rem',
              fontFamily: 'inherit',
            }}
          >
            {endpoint.description}
          </div>
        )}
      </div>
      
      {/* Insert button */}
      <button
        onClick={() => onInsertCode(generateSnippet())}
        style={{
          background: 'rgba(255,255,255,0.08)',
          border: '1px solid rgba(255,255,255,0.15)',
          borderRadius: '6px',
          padding: '0.3rem 0.5rem',
          color: '#f2f2ff',
          fontSize: '0.65rem',
          cursor: 'pointer',
          transition: 'all 0.2s ease',
          flexShrink: 0,
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.background = 'rgba(0,255,65,0.15)';
          e.currentTarget.style.borderColor = 'rgba(0,255,65,0.4)';
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.background = 'rgba(255,255,255,0.08)';
          e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)';
        }}
        title="Insert code snippet"
      >
        + Insert
      </button>
    </div>
  );
};

// Variable item component - defined outside VariablesPanel to avoid recreation on render
interface VariableItemProps {
  code: string;
  description?: string;
  itemId: string;
  icon?: string;
  copiedItem: string | null;
  onCopy: (code: string, itemId: string) => void;
}

const VariableItem = ({
  code,
  description,
  itemId,
  icon = '📋',
  copiedItem,
  onCopy,
}: VariableItemProps) => (
  <div
    style={{
      display: 'flex',
      alignItems: 'center',
      gap: '0.5rem',
      padding: '0.5rem 0.75rem',
      background: 'rgba(0,0,0,0.3)',
      borderRadius: '6px',
      fontSize: '0.8rem',
      cursor: 'pointer',
      transition: 'all 0.15s ease',
      border: '1px solid transparent',
    }}
    onClick={() => onCopy(code, itemId)}
    onMouseEnter={(e) => {
      e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
      e.currentTarget.style.borderColor = 'rgba(0,255,65,0.3)';
    }}
    onMouseLeave={(e) => {
      e.currentTarget.style.background = 'rgba(0,0,0,0.3)';
      e.currentTarget.style.borderColor = 'transparent';
    }}
    title={`Click to copy: ${code}`}
  >
    <span style={{ fontSize: '0.9rem' }}>{icon}</span>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div style={{
        fontFamily: "'JetBrains Mono', monospace",
        color: '#00ff41',
        fontSize: '0.75rem',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
        whiteSpace: 'nowrap',
      }}>
        {code}
      </div>
      {description && (
        <div style={{
          color: '#9a9ab5',
          fontSize: '0.7rem',
          marginTop: '0.1rem',
        }}>
          {description}
        </div>
      )}
    </div>
    <span style={{
      fontSize: '0.65rem',
      color: copiedItem === itemId ? '#00ff41' : '#9a9ab5',
      fontWeight: copiedItem === itemId ? 600 : 400,
      transition: 'all 0.15s ease',
    }}>
      {copiedItem === itemId ? '✓ Copied' : 'Copy'}
    </span>
  </div>
);

// Variables Panel Component - shows all available references with copy-to-clipboard
interface VariablesPanelProps {
  steps: Array<{ id: string; stepLabel: string; title: string }>;
  currentStepId: string | undefined;
  integrations: BuilderIntegration[];
  onInsertCode: (snippet: string) => void;
}

const VariablesPanel = ({ steps, currentStepId, integrations, onInsertCode }: VariablesPanelProps) => {
  const [isExpanded, setIsExpanded] = useState(false);
  const [copiedItem, setCopiedItem] = useState<string | null>(null);

  // Get previous steps (steps before the current one)
  const currentIndex = steps.findIndex(s => s.id === currentStepId);
  const previousSteps = currentIndex > 0 ? steps.slice(0, currentIndex) : [];

  // Copy to clipboard with feedback
  const copyToClipboard = (text: string, itemId: string) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedItem(itemId);
      setTimeout(() => setCopiedItem(null), 1500);
    });
  };

  return (
    <div
      style={{
        borderBottom: '1px solid rgba(255,255,255,0.06)',
        background: 'rgba(0,0,0,0.2)',
        flexShrink: 0,
      }}
    >
      {/* Header */}
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          padding: '0.75rem 1.25rem',
          background: 'none',
          border: 'none',
          color: '#f2f2ff',
          fontSize: '0.85rem',
          fontWeight: 600,
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <span style={{ 
          transform: isExpanded ? 'rotate(90deg)' : 'rotate(0deg)',
          transition: 'transform 0.2s ease',
          fontSize: '0.75rem',
        }}>
          ▶
        </span>
        <span>📋</span>
        Available Variables
        <span style={{
          marginLeft: 'auto',
          fontSize: '0.7rem',
          color: '#9a9ab5',
          fontWeight: 400,
        }}>
          Click to copy
        </span>
      </button>

      {/* Expandable content */}
      {isExpanded && (
        <div style={{ 
          padding: '0 1.25rem 1rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '1rem',
        }}>
          {/* Previous Step Outputs */}
          {previousSteps.length > 0 && (
            <div>
              <div style={{ 
                fontSize: '0.7rem', 
                color: '#9a9ab5', 
                marginBottom: '0.5rem',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}>
                Step Outputs
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                {previousSteps.map((step) => (
                  <VariableItem
                    copiedItem={copiedItem}
                    onCopy={copyToClipboard}
                    key={step.id}
                    itemId={`step-${step.id}`}
                    icon="📦"
                    code={`getStepData('${step.title}')`}
                    description={`Step ${step.stepLabel}: ${step.title}`}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Trigger/Input Data */}
          <div>
            <div style={{ 
              fontSize: '0.7rem', 
              color: '#9a9ab5', 
              marginBottom: '0.5rem',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}>
              Input Data
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="input-trigger"
                icon="🎯"
                code="trigger"
                description="Webhook/trigger payload (direct access)"
              />
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="input-input"
                icon="📥"
                code="input"
                description="Same as trigger (alias)"
              />
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="input-data"
                icon="📦"
                code="data"
                description="Same as trigger (alias)"
              />
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="input-event"
                icon="⚡"
                code="event"
                description="Same as trigger (alias)"
              />
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="input-prpht"
                icon="🔮"
                code="prpht.input"
                description="Namespace access (prpht.trigger, prpht.data)"
              />
            </div>
          </div>

          {/* Environment Variables */}
          <div>
            <div style={{ 
              fontSize: '0.7rem', 
              color: '#9a9ab5', 
              marginBottom: '0.5rem',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}>
              Environment Variables
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="env-access"
                icon="🌍"
                code="env.VARIABLE_NAME"
                description="Access environment variables"
              />
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="env-isTestRun"
                icon="🧪"
                code="isTestRun"
                description="Whether this is a test run (boolean)"
              />
            </div>
          </div>

          {/* Integration Helpers */}
          {integrations.length > 0 && (
            <div>
              <div style={{ 
                fontSize: '0.7rem', 
                color: '#9a9ab5', 
                marginBottom: '0.5rem',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
              }}>
                Integrations
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                {integrations.map((int) => (
                  <VariableItem
                    copiedItem={copiedItem}
                    onCopy={copyToClipboard}
                    key={int.id}
                    itemId={`int-${int.id}`}
                    icon="🔑"
                    code={`await getToken('${int.name.toLowerCase()}')`}
                    description={`${int.name} auth token`}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Built-in Functions */}
          <div>
            <div style={{ 
              fontSize: '0.7rem', 
              color: '#9a9ab5', 
              marginBottom: '0.5rem',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}>
              Built-in Functions
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="fn-getstepdata"
                icon="📊"
                code="getStepData('Step Name')"
                description="Get output from previous step"
              />
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="fn-email"
                icon="📧"
                code="await sendEmail({ to, subject, html })"
                description="Send email via Resend"
              />
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="fn-ai"
                icon="🤖"
                code="await callAI({ prompt, webSearch: true })"
                description="Call AI/LLM with optional web search"
              />
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="fn-image"
                icon="🎨"
                code="await generateImage({ prompt })"
                description="Generate image via AI"
              />
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="fn-notify"
                icon="🔔"
                code="await notifyUser({ title, body })"
                description="Send push notification to user"
              />
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="fn-fetch"
                icon="🌐"
                code="await fetch(url, options)"
                description="HTTP requests"
              />
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="fn-log"
                icon="📝"
                code="console.log(data)"
                description="Log output (also: console.info/warn/error/debug)"
              />
            </div>
          </div>

          {/* Loop Control */}
          <div>
            <div style={{ 
              fontSize: '0.7rem', 
              color: '#9a9ab5', 
              marginBottom: '0.5rem',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}>
              Loop Control
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <VariableItem
                copiedItem={copiedItem}
                onCopy={copyToClipboard}
                itemId="loop-iteration"
                icon="🔄"
                code="currentIteration"
                description="Current loop iteration (starts at 1)"
              />
              {previousSteps.length > 0 && (
                <VariableItem
                  copiedItem={copiedItem}
                  onCopy={copyToClipboard}
                  itemId="loop-jumpto"
                  icon="⏪"
                  code={`jumpTo('${previousSteps[0]?.title || 'Step Name'}')`}
                  description="Jump back to a previous step"
                />
              )}
            </div>
          </div>

          {/* Quick Insert Buttons */}
          <div style={{ 
            display: 'flex', 
            gap: '0.5rem', 
            flexWrap: 'wrap',
            paddingTop: '0.5rem',
            borderTop: '1px solid rgba(255,255,255,0.06)',
          }}>
            <button
              onClick={() => onInsertCode(`// Get data from previous step
const data = getStepData('Previous Step');
console.log(data);`)}
              style={{
                padding: '0.4rem 0.75rem',
                background: 'rgba(0,255,65,0.1)',
                border: '1px solid rgba(0,255,65,0.3)',
                borderRadius: '6px',
                color: '#00ff41',
                fontSize: '0.7rem',
                fontWeight: 500,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(0,255,65,0.2)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(0,255,65,0.1)';
              }}
            >
              + Get Step Data
            </button>
            <button
              onClick={() => onInsertCode(`// Send email
const result = await sendEmail({
  to: 'user@example.com',
  subject: 'Subject',
  html: '<p>Hello!</p>',
});
return result;`)}
              style={{
                padding: '0.4rem 0.75rem',
                background: 'rgba(102,0,255,0.1)',
                border: '1px solid rgba(102,0,255,0.3)',
                borderRadius: '6px',
                color: '#b388ff',
                fontSize: '0.7rem',
                fontWeight: 500,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(102,0,255,0.2)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(102,0,255,0.1)';
              }}
            >
              + Send Email
            </button>
            <button
              onClick={() => onInsertCode(`// Retry logic
if (!response.ok && currentIteration < 3) {
  console.log(\`Attempt \${currentIteration} failed, retrying...\`);
  jumpTo('${previousSteps[0]?.title || 'Step Name'}');
}`)}
              style={{
                padding: '0.4rem 0.75rem',
                background: 'rgba(255,186,10,0.1)',
                border: '1px solid rgba(255,186,10,0.3)',
                borderRadius: '6px',
                color: '#ffba0a',
                fontSize: '0.7rem',
                fontWeight: 500,
                cursor: 'pointer',
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.background = 'rgba(255,186,10,0.2)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.background = 'rgba(255,186,10,0.1)';
              }}
            >
              + Retry Logic
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// Copy Error Button Component - reusable button that shows "Copied!" feedback
const CopyErrorButton = ({ onClick }: { onClick: () => void }) => {
  const [copied, setCopied] = useState(false);
  
  const handleClick = () => {
    onClick();
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  
  return (
    <button
      onClick={handleClick}
      style={{
        padding: '0.875rem 1rem',
        background: 'rgba(255,255,255,0.05)',
        border: '1px solid rgba(255,255,255,0.2)',
        borderRadius: '10px',
        cursor: 'pointer',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        gap: '0.5rem',
        transition: 'all 0.2s ease',
        color: copied ? '#00ff41' : '#f2f2ff',
      }}
      onMouseEnter={(e) => {
        if (!copied) {
          e.currentTarget.style.background = 'rgba(255,255,255,0.1)';
          e.currentTarget.style.borderColor = 'rgba(255,255,255,0.3)';
        }
      }}
      onMouseLeave={(e) => {
        if (!copied) {
          e.currentTarget.style.background = 'rgba(255,255,255,0.05)';
          e.currentTarget.style.borderColor = 'rgba(255,255,255,0.2)';
        }
      }}
      title="Copy error details to clipboard"
    >
      <span style={{ fontSize: '1rem' }}>{copied ? '✓' : '📋'}</span>
      <span style={{ fontWeight: 600, fontSize: '0.85rem' }}>
        {copied ? 'Copied!' : 'Copy'}
      </span>
    </button>
  );
};

