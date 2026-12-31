'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { useBuilderStore, useAgentStore, useNavigationStore, LogEntry } from '@/lib/store';
import { toast } from 'react-hot-toast';
import { apiRequest } from '@/lib/api/client';
import * as propheciesApi from '@/lib/api/prophecies';
import type { ExecutionResult } from '@/lib/api/prophecies';

interface DeploymentInfo {
  version: string;
  versionId: string;
  deployedAt: Date;
  deployedBy: string;
}

interface EnvironmentOption {
  id: string;
  name: string;
  slug: string;
  isProduction: boolean;
  workspaceSlug?: string;
}

export const BuilderHeader = () => {
  const router = useRouter();
  const {
    prophecyId,
    prophecyTitle,
    prophecyStatus,
    isFromTemplate,
    workspaceId,
    currentVersion,
    lastTestedVersion,
    hasChangesSinceLastTest,
    deployedVersions,
    steps,
    isTestingAll,
    setProphecyTitle,
    setProphecyStatus,
    incrementVersion,
    setTestingAll,
    updateStep,
    setDeployedVersion,
    getEnabledSteps,
    setExecutionResult,
    clearAllExecutionResults,
    setCurrentOpenStepId,
  } = useBuilderStore();
  
  const { setMode, setContextChips, setPendingMessage } = useAgentStore();
  const { setCurrentView } = useNavigationStore();

  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [inputWidth, setInputWidth] = useState(200);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const [isPublishMenuOpen, setIsPublishMenuOpen] = useState(false);
  const [isRunMenuOpen, setIsRunMenuOpen] = useState(false);
  const [isPipelineExpanded, setIsPipelineExpanded] = useState(false);
  const [deploymentDetails, setDeploymentDetails] = useState<Record<string, DeploymentInfo>>({});
  const [environments, setEnvironments] = useState<EnvironmentOption[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [runningEnvId, setRunningEnvId] = useState<string | null>(null);
  const [isTestMode, setIsTestMode] = useState(false);
  const measureRef = useRef<HTMLSpanElement>(null);

  // Fetch deployment details
  const fetchDeploymentDetails = useCallback(async () => {
    if (!prophecyId) return;
    try {
      const result = await apiRequest<{
        prophecyId: string;
        deployments: Record<string, DeploymentInfo>;
      }>(`/api/prophecies/${prophecyId}/publish`);
      setDeploymentDetails(result.deployments || {});
    } catch (error) {
      console.error('Failed to fetch deployment details:', error);
    }
  }, [prophecyId]);

  // Fetch environments for run dropdown (filtered by current workspace)
  const fetchEnvironments = useCallback(async () => {
    if (!workspaceId) {
      setEnvironments([]);
      return;
    }
    try {
      // Filter environments to only this prophecy's workspace
      const result = await apiRequest<EnvironmentOption[]>(`/api/environments?workspaceId=${workspaceId}`);
      setEnvironments(result);
    } catch (error) {
      console.error('Failed to fetch environments:', error);
    }
  }, [workspaceId]);

  useEffect(() => {
    fetchDeploymentDetails();
    fetchEnvironments();
  }, [fetchDeploymentDetails, fetchEnvironments, workspaceId]);

  // Helper to show clickable failure toast that navigates to the failed step
  const showFailureToast = (
    stepId: string,
    stepTitle: string,
    errorMessage: string,
    toastIdToReplace?: string
  ) => {
    const options = toastIdToReplace ? { id: toastIdToReplace, duration: 8000 } : { duration: 8000 };
    
    toast.error(
      (t) => (
        <div
          onClick={() => {
            setCurrentOpenStepId(stepId);
            toast.dismiss(t.id);
          }}
          style={{ cursor: 'pointer' }}
        >
          <div style={{ fontWeight: 600, marginBottom: '0.25rem' }}>
            ❌ {stepTitle} failed
          </div>
          <div style={{ fontSize: '0.85rem', opacity: 0.9, marginBottom: '0.5rem' }}>
            {errorMessage.length > 80 ? errorMessage.slice(0, 80) + '...' : errorMessage}
          </div>
          <div style={{ fontSize: '0.75rem', opacity: 0.7, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
            <span>👆</span> Click to view logs
          </div>
        </div>
      ),
      options
    );
  };

  // Handle running a prophecy in an environment
  const handleRun = async (environmentId: string, environmentName: string) => {
    if (!prophecyId || isRunning) return;
    
    setIsRunning(true);
    setRunningEnvId(environmentId);
    setIsRunMenuOpen(false);
    
    const toastId = toast.loading(
      `${isTestMode ? '🧪 Test running' : '▶ Running'} in ${environmentName}...`
    );

    try {
      const result = await propheciesApi.executeProphecy(prophecyId, {
        environmentId,
        isTestRun: isTestMode,
      });

      let run = result;
      if (result.status === 'pending' && result.runId) {
        toast.loading(`⏳ Run queued. Polling for result...`, { id: toastId });
        const pollMs = 2000;
        const deadline = Date.now() + 5 * 60 * 1000;
        while (Date.now() < deadline) {
          await new Promise((r) => setTimeout(r, pollMs));
          const details = await propheciesApi.getRun(result.runId);
          if (details.status === 'success' || details.status === 'failed') {
            run = {
              runId: details.id,
              status: details.status as 'success' | 'failed',
              totalDurationMs: details.durationMs ?? 0,
              stepResults: details.steps.map((s) => ({
                stepId: s.stepId ?? s.id,
                stepName: s.name,
                status: s.status as 'success' | 'failed' | 'skipped',
                durationMs: s.durationMs ?? 0,
                error: s.error ?? undefined,
                output: s.outputData,
                logs: s.logs?.map((l) => ({
                  level: (l.level || 'info') as 'info' | 'warn' | 'error' | 'debug',
                  message: l.message,
                  timestamp: l.timestamp ? new Date(l.timestamp) : new Date(),
                })),
              })),
              error: details.error ?? undefined,
            };
            break;
          }
        }
        if (run.status === 'pending') {
          toast.error(`Run still pending after 5 min. Check monitoring.`, { id: toastId });
          return;
        }
      }

      if (run.status === 'success') {
        toast.success(
          `✅ Completed in ${environmentName} (${((run.totalDurationMs ?? 0) / 1000).toFixed(1)}s)`,
          { id: toastId, duration: 5000 }
        );
      } else if (run.status === 'partial' || run.status === 'failed') {
        const stepResults = run.stepResults ?? [];
        const failedStep = stepResults.find((s) => s.status === 'failed');
        const failedCount = stepResults.filter((s) => s.status === 'failed').length;

        toast.dismiss(toastId);

        if (failedStep) {
          toast.error(
            (t) => (
              <div
                onClick={() => {
                  setCurrentOpenStepId(failedStep.stepId);
                  toast.dismiss(t.id);
                }}
                style={{ cursor: 'pointer' }}
              >
                <div style={{ fontWeight: 600, marginBottom: '0.25rem' }}>
                  {run.status === 'partial'
                    ? `⚠️ ${failedCount} step(s) failed in ${environmentName}`
                    : `❌ Failed in ${environmentName}`}
                </div>
                <div style={{ fontSize: '0.85rem', opacity: 0.9, marginBottom: '0.5rem' }}>
                  {failedStep.stepName}: {(failedStep.error || 'Unknown error').slice(0, 60)}
                  {(failedStep.error || '').length > 60 ? '...' : ''}
                </div>
                <div style={{ fontSize: '0.75rem', opacity: 0.7, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                  <span>👆</span> Click to view logs
                </div>
              </div>
            ),
            { duration: 8000 }
          );
        } else {
          toast.error(
            `❌ Failed in ${environmentName}: ${run.error || 'Unknown error'}`,
            { duration: 5000 }
          );
        }
      }

      const stepResults = run.stepResults ?? [];
      stepResults.forEach((stepResult) => {
        const logs: LogEntry[] =
          stepResult.logs?.map((log) => ({
            type: (log.level === 'error' ? 'error' : log.level === 'warn' ? 'warn' : 'info') as LogEntry['type'],
            message: log.message,
            timestamp: log.timestamp instanceof Date ? log.timestamp : new Date(log.timestamp),
          })) ?? [];

        setExecutionResult(stepResult.stepId, {
          stepId: stepResult.stepId,
          status: stepResult.status === 'success' ? 'success' : 'error',
          durationMs: stepResult.durationMs,
          error: stepResult.error,
          output: stepResult.output,
          logs,
          runType: 'batch',
          timestamp: new Date(),
        });
      });
    } catch (error: any) {
      toast.error(`❌ Run failed: ${error.message || 'Unknown error'}`, { id: toastId });
    } finally {
      setIsRunning(false);
      setRunningEnvId(null);
    }
  };


  const handleTitleEdit = () => {
    setIsEditingTitle(true);
    // Focus the input after render
    setTimeout(() => {
      if (titleInputRef.current) {
        titleInputRef.current.focus();
        titleInputRef.current.select();
      }
    }, 0);
  };

  const handleTitleSave = () => {
    const newTitle = titleInputRef.current?.value?.trim();
    if (newTitle) {
      setProphecyTitle(newTitle);
    }
    setIsEditingTitle(false);
  };

  const handleTitleCancel = () => {
    setIsEditingTitle(false);
  };

  // Helper to execute a single step (used by handleTestAllSteps)
  const executeTestStep = async (
    step: ReturnType<typeof getEnabledSteps>[0],
    prophecyId: string | null,
    stepIndex: number,
    totalSteps: number,
    previousOutputs: Record<string, unknown>,
    failedStepNames: Set<string>,
    environmentId?: string
  ): Promise<{ success: boolean; output: unknown }> => {
    const startTime = Date.now();
    const startedAt = new Date();
    const logs: LogEntry[] = [];
    
    // Add system message showing batch context
    logs.push({ 
      type: 'system', 
      message: `⚡ Test All Steps (${stepIndex + 1}/${totalSteps})`, 
      timestamp: new Date() 
    });
    
    // Set "running" status immediately so the toast can track timing
    setExecutionResult(step.id, {
      stepId: step.id,
      status: 'running',
      logs: [...logs],
      durationMs: 0,
      startedAt,
      timestamp: startedAt,
      runType: 'batch',
    });
    
    try {
      // Check if local step
      const isLocalStep = step.id.match(/^step-\d+-\d/);
      
      if (isLocalStep || !prophecyId) {
        // Run local test
        logs.push({ type: 'info', message: 'Running local test (step not yet saved)...', timestamp: new Date() });
        
        // Build sandbox with log capture using collected outputs
        const previousSteps: Record<string, { output: unknown }> = {};
        for (const [name, output] of Object.entries(previousOutputs)) {
          previousSteps[name] = { output };
        }
        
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
          getStepData: (stepName: string) => {
            if (failedStepNames.has(stepName)) {
              throw new Error(`Cannot access data from step "${stepName}" - that step failed`);
            }
            return previousSteps[stepName]?.output ?? null;
          },
          steps: previousSteps,
          JSON, Date, Math, String, Number, Array, Object, Boolean, Promise, setTimeout,
          fetch: typeof fetch !== 'undefined' ? fetch : undefined,
        };
        
        try {
          const wrappedCode = `
            return (async function(context) {
              with(context) {
                ${step.code}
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
          
          setExecutionResult(step.id, {
            stepId: step.id,
            status: 'success',
            logs,
            output: result,
            durationMs,
            timestamp: new Date(),
            runType: 'batch',
          });
          
          updateStep(step.id, {
            validationStatus: 'validated',
            lastTestedAt: new Date(),
          });
          
          return { success: true, output: result };
        } catch (execError: any) {
          const durationMs = Date.now() - startTime;
          const errorMsg = execError.message || String(execError);
          logs.push({ type: 'error', message: errorMsg, timestamp: new Date() });
          
          setExecutionResult(step.id, {
            stepId: step.id,
            status: 'error',
            logs,
            error: errorMsg,
            durationMs,
            timestamp: new Date(),
            runType: 'batch',
          });
          
          updateStep(step.id, {
            validationStatus: 'failed',
            lastTestedAt: new Date(),
          });
          
          return { success: false, output: null };
        }
      } else {
        // Real API call
        logs.push({ type: 'info', message: `Executing via server${environmentId ? ' (using env credentials)' : ''}...`, timestamp: new Date() });
        
        // Get the step's test input (from the store, which may have been set via UI or generated)
        const stepTestInput = step.testInput as Record<string, unknown> | undefined;
        console.log('[Test All] Step:', step.title, 'testInput:', stepTestInput ? JSON.stringify(stepTestInput).substring(0, 100) : 'NONE');
        
        if (stepTestInput) {
          logs.push({ type: 'info', message: `Using test input: ${JSON.stringify(stepTestInput).substring(0, 100)}...`, timestamp: new Date() });
        }
        
        const result = await propheciesApi.testProphecyStep(prophecyId, step.id, stepTestInput, environmentId);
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
        
        setExecutionResult(step.id, {
          stepId: step.id,
          status: result.status === 'success' ? 'success' : 'error',
          logs,
          output: result.output,
          error: result.error,
          durationMs: result.durationMs || durationMs,
          timestamp: new Date(),
          runType: 'batch',
        });
        
        updateStep(step.id, {
          validationStatus: result.status === 'success' ? 'validated' : 'failed',
          lastTestedAt: new Date(),
        });
        
        return { success: result.status === 'success', output: result.output };
      }
    } catch (error: any) {
      const durationMs = Date.now() - startTime;
      const errorMsg = error.message || 'Test failed';
      logs.push({ type: 'error', message: errorMsg, timestamp: new Date() });
      
      setExecutionResult(step.id, {
        stepId: step.id,
        status: 'error',
        logs,
        error: errorMsg,
        durationMs,
        timestamp: new Date(),
        runType: 'batch',
      });
      
      updateStep(step.id, {
        validationStatus: 'failed',
        lastTestedAt: new Date(),
      });
      
      return { success: false, output: null };
    }
  };

  const handleTestAllSteps = async () => {
    const enabledSteps = getEnabledSteps();
    if (enabledSteps.length === 0) return;

    const { prophecyId } = useBuilderStore.getState();
    
    // Check if first step needs and has test input
    const firstStep = enabledSteps[0];
    const hasTestInput = firstStep?.testInput && Object.keys(firstStep.testInput).length > 0;
    
    // Check if the step's code actually uses input - if not, don't require test input
    const stepCode = firstStep?.code || '';
    const usesInput = /\binput\b/.test(stepCode) || /\btrigger\b/.test(stepCode);
    
    console.log('[Test All] First step:', firstStep?.title, 'hasTestInput:', hasTestInput, 'usesInput:', usesInput);
    
    if (!hasTestInput && usesInput) {
      // Only require test input if the code actually uses it
      setCurrentOpenStepId(firstStep.id);
      toast.error(
        <div>
          <strong>Test input required for Step 1</strong>
          <p style={{ fontSize: '0.85rem', marginTop: '0.25rem', opacity: 0.9 }}>
            Click &quot;✨ Auto-generate&quot; in the Test Input panel to create sample webhook data
          </p>
        </div>,
        { duration: 6000 }
      );
      return;
    }
    
    // Clear previous execution results
    clearAllExecutionResults();
    setTestingAll(true);

    // Group steps by parallelGroupId for parallel execution
    type StepGroup = { isParallel: boolean; steps: typeof enabledSteps };
    const stepGroups: StepGroup[] = [];
    let currentGroup: typeof enabledSteps = [];
    let currentGroupId: string | null = null;

    for (const step of enabledSteps) {
      if (step.parallelGroupId) {
        if (step.parallelGroupId === currentGroupId) {
          currentGroup.push(step);
        } else {
          if (currentGroup.length > 0) {
            stepGroups.push({
              isParallel: currentGroup.length > 1 || currentGroup[0]?.parallelGroupId === currentGroupId,
              steps: currentGroup,
            });
          }
          currentGroup = [step];
          currentGroupId = step.parallelGroupId;
        }
      } else {
        if (currentGroup.length > 0) {
          stepGroups.push({
            isParallel: currentGroup.length > 1,
            steps: currentGroup,
          });
          currentGroup = [];
          currentGroupId = null;
        }
        stepGroups.push({ isParallel: false, steps: [step] });
      }
    }
    if (currentGroup.length > 0) {
      stepGroups.push({
        isParallel: currentGroup.length > 1,
        steps: currentGroup,
      });
    }

    // Track outputs from successful steps and names of failed steps
    const previousOutputs: Record<string, unknown> = {};
    const failedStepNames = new Set<string>();
    let stepCounter = 0;
    
    // Use dev environment for testing by default
    const devEnv = environments.find(e => e.slug === 'dev' || e.slug === 'development');
    const testEnvironmentId = devEnv?.id;

    // Execute each group
    for (const group of stepGroups) {
      if (group.isParallel) {
        // Set testing indicator for first step in parallel group
        useBuilderStore.getState().setTestingStepId(group.steps[0].id);
        
        // Execute all parallel steps concurrently - don't stop if one fails
        const results = await Promise.all(
          group.steps.map(async (step, idx) => {
            // Update testing indicator to show this step
            if (idx === 0) {
              useBuilderStore.getState().setTestingStepId(step.id);
            }
            const result = await executeTestStep(
              step,
              prophecyId,
              stepCounter + idx,
              enabledSteps.length,
              previousOutputs,
              failedStepNames,
              testEnvironmentId
            );
            return { step, ...result };
          })
        );
        
        // Collect outputs from successful steps, track failed ones
        for (const { step, success, output } of results) {
          if (success) {
            previousOutputs[step.title] = output;
          } else {
            failedStepNames.add(step.title);
          }
        }
        
        stepCounter += group.steps.length;
      } else {
        // Execute sequential step
        const step = group.steps[0];
        useBuilderStore.getState().setTestingStepId(step.id);
        
        const result = await executeTestStep(
          step,
          prophecyId,
          stepCounter,
          enabledSteps.length,
          previousOutputs,
          failedStepNames,
          testEnvironmentId
        );
        
        if (result.success) {
          previousOutputs[step.title] = result.output;
        } else {
          // Stop on sequential step failure - no point continuing
          failedStepNames.add(step.title);
          useBuilderStore.getState().setTestingStepId(null);
          setTestingAll(false);
          return; // Exit early
        }
        
        stepCounter++;
      }
    }

    useBuilderStore.getState().setTestingStepId(null);
    setTestingAll(false);

    // Get fresh step data to check if all passed (enabledSteps is stale from start of test)
    const freshEnabledSteps = useBuilderStore.getState().getEnabledSteps();
    const allPassed = freshEnabledSteps.every((step) => step.validationStatus === 'validated');
    if (allPassed) {
      incrementVersion();
      const newVersion = useBuilderStore.getState().currentVersion;
      // Don't auto-deploy to dev - user should explicitly publish
      // setDeployedVersion('dev', newVersion);
    }
  };

  const handlePublish = async (env: 'dev' | 'test' | 'prod') => {
    if (!lastTestedVersion || !prophecyId) return;
    setIsPublishMenuOpen(false);
    
    const toastId = toast.loading(`Publishing to ${env.toUpperCase()}...`);
    
    try {
      const result = await apiRequest<{
        success: boolean;
        deployment: {
          version: string;
          environment: string;
          deployedAt: string;
        };
      }>(`/api/prophecies/${prophecyId}/publish`, {
        method: 'POST',
        body: JSON.stringify({
          environment: env,
          version: lastTestedVersion,
        }),
      });

      if (result.success) {
        setDeployedVersion(env, lastTestedVersion);
        toast.success(`Published v${lastTestedVersion} to ${env.toUpperCase()}`, { id: toastId });
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to publish', { id: toastId });
    }
  };

  const handlePublishAll = async () => {
    if (!lastTestedVersion || !prophecyId) return;
    setIsPublishMenuOpen(false);
    
    const toastId = toast.loading('Publishing to all environments...');
    const failedEnvs: string[] = [];
    
    for (const env of ['dev', 'test', 'prod'] as const) {
      try {
        const result = await apiRequest<{
          success: boolean;
          deployment: {
            version: string;
            environment: string;
          };
        }>(`/api/prophecies/${prophecyId}/publish`, {
          method: 'POST',
          body: JSON.stringify({
            environment: env,
            version: lastTestedVersion,
          }),
        });

        if (result.success) {
          setDeployedVersion(env, lastTestedVersion);
        }
      } catch (error) {
        failedEnvs.push(env.toUpperCase());
      }
    }
    
    if (failedEnvs.length === 0) {
      toast.success(`Published v${lastTestedVersion} to all environments`, { id: toastId });
    } else if (failedEnvs.length === 3) {
      toast.error('Failed to publish to any environment', { id: toastId });
    } else {
      toast.error(`Failed to publish to: ${failedEnvs.join(', ')}`, { id: toastId });
    }
  };

  // Promote an existing version from one environment to another
  const handlePromote = async (fromEnv: string, toEnv: string) => {
    if (!prophecyId) return;
    
    const sourceVersion = deploymentDetails[fromEnv]?.version;
    if (!sourceVersion) {
      toast.error(`No version deployed to ${fromEnv.toUpperCase()}`);
      return;
    }
    
    setIsPublishMenuOpen(false);
    const toastId = toast.loading(`Promoting v${sourceVersion} from ${fromEnv.toUpperCase()} → ${toEnv.toUpperCase()}...`);
    
    try {
      const result = await apiRequest<{
        success: boolean;
        deployment: {
          version: string;
          environment: string;
          deployedAt: string;
        };
      }>(`/api/prophecies/${prophecyId}/publish`, {
        method: 'POST',
        body: JSON.stringify({
          environment: toEnv,
          version: sourceVersion,
        }),
      });

      if (result.success) {
        setDeployedVersion(toEnv as 'dev' | 'test' | 'prod', sourceVersion);
        await fetchDeploymentDetails();
        toast.success(`Promoted v${sourceVersion} to ${toEnv.toUpperCase()}`, { id: toastId });
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to promote', { id: toastId });
    }
  };

  const handleUnpublish = async (env: 'dev' | 'test' | 'prod') => {
    if (!prophecyId) return;
    
    setIsPublishMenuOpen(false);
    const toastId = toast.loading(`Removing from ${env.toUpperCase()}...`);
    
    try {
      const result = await apiRequest<{
        success: boolean;
        message: string;
      }>(`/api/prophecies/${prophecyId}/publish?environment=${env}`, {
        method: 'DELETE',
      });

      if (result.success) {
        // Clear the deployed version for this environment by setting it to empty string
        // The store will handle this properly
        const currentVersions = useBuilderStore.getState().deployedVersions;
        useBuilderStore.setState({
          deployedVersions: { ...currentVersions, [env]: undefined },
        });
        await fetchDeploymentDetails();
        toast.success(`Removed from ${env.toUpperCase()}`, { id: toastId });
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to remove', { id: toastId });
    }
  };

  // Handle pause/resume
  const handleTogglePause = async () => {
    if (!prophecyId || !prophecyStatus) return;
    
    const newStatus = prophecyStatus === 'paused' ? 'active' : 'paused';
    const toastId = toast.loading(newStatus === 'paused' ? 'Pausing prophecy...' : 'Resuming prophecy...');
    
    try {
      const result = await apiRequest<{
        success: boolean;
        prophecy: { status: string };
      }>(`/api/prophecies/${prophecyId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      });

      if (result.success) {
        setProphecyStatus(newStatus as 'active' | 'paused');
        toast.success(
          newStatus === 'paused' 
            ? '⏸ Prophecy paused - triggers will be ignored' 
            : '▶ Prophecy resumed - triggers are active',
          { id: toastId, duration: 4000 }
        );
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to update status', { id: toastId });
    }
  };


  const enabledSteps = getEnabledSteps();
  const allStepsValidated = enabledSteps.length > 0 && enabledSteps.every((s) => s.validationStatus === 'validated');
  const canPublish = allStepsValidated && lastTestedVersion && !hasChangesSinceLastTest;
  // Always allow testing if there are enabled steps
  const canTestAll = enabledSteps.length > 0;

  // Compute reason why publish is disabled
  const getPublishDisabledReason = (): string | null => {
    if (enabledSteps.length === 0) return 'No enabled steps to publish';
    const failedSteps = enabledSteps.filter(s => s.validationStatus === 'failed');
    if (failedSteps.length > 0) return `${failedSteps.length} step(s) failed testing`;
    const untestedSteps = enabledSteps.filter(s => s.validationStatus === 'untested');
    if (untestedSteps.length > 0) return `${untestedSteps.length} step(s) not tested yet`;
    if (hasChangesSinceLastTest) return 'Changes made since last test - run tests again';
    if (!lastTestedVersion) return 'Run "Test All Steps" first';
    return null;
  };
  const publishDisabledReason = getPublishDisabledReason();

  const versionDisplay = hasChangesSinceLastTest ? '(draft)' : `v${currentVersion}`;

  return (
    <div
      style={{
        padding: '0.6rem 1.75rem',
        borderBottom: '1px solid rgba(0,255,65,0.25)',
        background: 'rgba(10,10,16,0.95)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
      }}
    >
      <h2 style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        {/* Hidden span to measure text width */}
        <span
          ref={measureRef}
          style={{
            position: 'absolute',
            visibility: 'hidden',
            whiteSpace: 'pre',
            fontSize: '0.95rem',
            textTransform: 'uppercase',
            letterSpacing: '0.08em',
            fontWeight: 'inherit',
            fontFamily: 'inherit',
            padding: '0.25rem 0.5rem',
          }}
        >
          {prophecyTitle}
        </span>
        {isEditingTitle ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <input
              ref={titleInputRef}
              type="text"
              defaultValue={prophecyTitle}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleTitleSave();
                if (e.key === 'Escape') handleTitleCancel();
              }}
              style={{
                background: 'transparent',
                border: '1px solid rgba(0,255,65,0.4)',
                borderRadius: '6px',
                padding: '0.25rem 0.5rem',
                color: '#f2f2ff',
                fontSize: '0.95rem',
                textTransform: 'uppercase',
                letterSpacing: '0.08em',
                fontWeight: 'inherit',
                fontFamily: 'inherit',
                minWidth: '200px',
                width: '300px',
                outline: 'none',
              }}
            />
            <button
              onClick={handleTitleSave}
              style={{
                background: 'rgba(0,255,65,0.2)',
                border: '1px solid rgba(0,255,65,0.4)',
                borderRadius: '4px',
                padding: '0.2rem 0.5rem',
                color: '#00ff41',
                fontSize: '0.75rem',
                cursor: 'pointer',
              }}
            >
              ✓
            </button>
            <button
              onClick={handleTitleCancel}
              style={{
                background: 'rgba(255,100,100,0.1)',
                border: '1px solid rgba(255,100,100,0.3)',
                borderRadius: '4px',
                padding: '0.2rem 0.5rem',
                color: '#ff6464',
                fontSize: '0.75rem',
                cursor: 'pointer',
              }}
            >
              ✕
            </button>
          </div>
        ) : (
          <>
            <span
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
                userSelect: 'none',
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
            </span>
            <span
              style={{
                fontSize: '0.75rem',
                color: versionDisplay === '(draft)' ? '#9a9ab5' : '#00f7a0',
                fontWeight: 400,
                verticalAlign: 'middle',
              }}
            >
              {versionDisplay}
            </span>
            <span
              style={{
                fontSize: '0.7rem',
                color: '#9a9ab5',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                marginLeft: '0.5rem',
                verticalAlign: 'middle',
              }}
            >
              <span
                style={{
                  width: '6px',
                  height: '6px',
                  borderRadius: '50%',
                  background: '#00f7a0',
                }}
              />
              Saved
            </span>
          </>
        )}
      </h2>

      {/* Visual Deployment Pipeline - COMMENTED OUT FOR NOW
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          padding: '0.25rem 0.75rem',
          background: 'rgba(0,0,0,0.3)',
          borderRadius: '8px',
          border: '1px solid rgba(255,255,255,0.1)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <span style={{ fontSize: '0.7rem', color: '#9a9ab5' }}>📝</span>
          <span style={{ fontSize: '0.7rem', color: hasChangesSinceLastTest ? '#FFC107' : '#9a9ab5', fontWeight: 500 }}>
            {hasChangesSinceLastTest ? 'draft' : `v${currentVersion}`}
          </span>
        </div>
        
        <span style={{ color: '#444', fontSize: '0.7rem' }}>→</span>
        
        <div 
          className="pipeline-badge"
          style={{ 
            display: 'flex', 
            alignItems: 'center', 
            gap: '0.35rem',
            padding: '0.15rem 0.4rem',
            borderRadius: '4px',
            background: deployedVersions.dev ? 'rgba(0,247,160,0.1)' : 'transparent',
            cursor: deployedVersions.dev ? 'pointer' : 'default',
            position: 'relative',
          }}
          title={deployedVersions.dev ? `v${deployedVersions.dev} deployed to Dev - Click to run` : 'Not deployed to Dev'}
          onClick={() => {
            if (!deployedVersions.dev) return;
            const devEnv = environments.find(e => e.slug === 'dev' || e.slug === 'development');
            if (devEnv) handleRun(devEnv.id, devEnv.name);
          }}
        >
          <span style={{ 
            width: '6px', 
            height: '6px', 
            borderRadius: '50%', 
            background: deployedVersions.dev ? '#00f7a0' : 'rgba(255,255,255,0.2)',
          }} />
          <span style={{ fontSize: '0.7rem', color: deployedVersions.dev ? '#00f7a0' : '#666', fontWeight: 500 }}>
            {runningEnvId && environments.find(e => e.id === runningEnvId)?.slug === 'dev' ? '⏳' : (deployedVersions.dev ? `v${deployedVersions.dev}` : '—')}
          </span>
        </div>
        
        <span style={{ color: '#444', fontSize: '0.7rem' }}>→</span>
        
        <div 
          className="pipeline-badge"
          style={{ 
            display: 'flex', 
            alignItems: 'center', 
            gap: '0.35rem',
            padding: '0.15rem 0.4rem',
            borderRadius: '4px',
            background: deployedVersions.test ? 'rgba(0,191,255,0.1)' : 'transparent',
            cursor: deployedVersions.test ? 'pointer' : 'default',
            position: 'relative',
          }}
          title={deployedVersions.test ? `v${deployedVersions.test} deployed to Test - Click to run` : 'Not deployed to Test'}
          onClick={() => {
            if (!deployedVersions.test) return;
            const testEnv = environments.find(e => e.slug === 'test' || e.slug === 'staging');
            if (testEnv) handleRun(testEnv.id, testEnv.name);
          }}
        >
          <span style={{ 
            width: '6px', 
            height: '6px', 
            borderRadius: '50%', 
            background: deployedVersions.test ? '#00bfff' : 'rgba(255,255,255,0.2)',
          }} />
          <span style={{ fontSize: '0.7rem', color: deployedVersions.test ? '#00bfff' : '#666', fontWeight: 500 }}>
            {runningEnvId && environments.find(e => e.id === runningEnvId)?.slug?.match(/test|staging/) ? '⏳' : (deployedVersions.test ? `v${deployedVersions.test}` : '—')}
          </span>
        </div>
        
        <span style={{ color: '#444', fontSize: '0.7rem' }}>→</span>
        
        <div 
          className="pipeline-badge"
          style={{ 
            display: 'flex', 
            alignItems: 'center', 
            gap: '0.35rem',
            padding: '0.15rem 0.4rem',
            borderRadius: '4px',
            background: deployedVersions.prod ? 'rgba(255,100,100,0.1)' : 'transparent',
            cursor: deployedVersions.prod ? 'pointer' : 'default',
            position: 'relative',
          }}
          title={deployedVersions.prod ? `v${deployedVersions.prod} deployed to Prod - Click to run` : 'Not deployed to Prod'}
          onClick={() => {
            if (!deployedVersions.prod) return;
            const prodEnv = environments.find(e => e.slug === 'prod' || e.slug === 'production' || e.isProduction);
            if (prodEnv) handleRun(prodEnv.id, prodEnv.name);
          }}
        >
          <span style={{ 
            width: '6px', 
            height: '6px', 
            borderRadius: '50%', 
            background: deployedVersions.prod ? '#ff6464' : 'rgba(255,255,255,0.2)',
          }} />
          <span style={{ fontSize: '0.7rem', color: deployedVersions.prod ? '#ff6464' : '#666', fontWeight: 500 }}>
            {runningEnvId && environments.find(e => e.id === runningEnvId)?.isProduction ? '⏳' : (deployedVersions.prod ? `v${deployedVersions.prod}` : '—')}
          </span>
        </div>
      </div>
      */}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '1rem',
        }}
      >
        <button
          onClick={() => router.push(`/prophecies/${prophecyId}/triggers`)}
          style={{
            background: 'rgba(255,193,7,0.1)',
            border: '1px solid rgba(255,193,7,0.3)',
            color: '#FFC107',
            padding: '0.4rem 0.85rem',
            borderRadius: '8px',
            fontSize: '0.85rem',
            cursor: 'pointer',
            transition: '0.2s ease',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(255,193,7,0.2)';
            e.currentTarget.style.borderColor = '#FFC107';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(255,193,7,0.1)';
            e.currentTarget.style.borderColor = 'rgba(255,193,7,0.3)';
          }}
        >
          <span>🔔</span> Triggers
        </button>

        <button
          onClick={() => router.push(`/prophecies/${prophecyId}/variables`)}
          style={{
            background: 'rgba(139,92,246,0.1)',
            border: '1px solid rgba(139,92,246,0.3)',
            color: '#a78bfa',
            padding: '0.4rem 0.85rem',
            borderRadius: '8px',
            fontSize: '0.85rem',
            cursor: 'pointer',
            transition: '0.2s ease',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(139,92,246,0.2)';
            e.currentTarget.style.borderColor = '#a78bfa';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(139,92,246,0.1)';
            e.currentTarget.style.borderColor = 'rgba(139,92,246,0.3)';
          }}
        >
          <span>⚙️</span> Variables
        </button>

        {/* Convert to Template Button */}
        <button
          onClick={async () => {
            if (!prophecyId) return;
            
            if (!confirm('Convert this prophecy into a reusable template? Others will be able to use it to create their own prophecies.')) {
              return;
            }

            try {
              const response = await fetch(`/api/prophecies/${prophecyId}/convert-to-template`, {
                method: 'POST',
              });

              if (!response.ok) {
                const error = await response.json();
                throw new Error(error.error || 'Failed to convert to template');
              }

              const result = await response.json();
              
              if (result.alreadyExists) {
                toast.success('Template already exists for this prophecy');
              } else {
                toast.success('Prophecy converted to template! You can find it in the Templates page.');
              }
            } catch (error) {
              console.error('Failed to convert to template:', error);
              toast.error(error instanceof Error ? error.message : 'Failed to convert to template');
            }
          }}
          style={{
            background: 'rgba(139,92,246,0.1)',
            border: '1px solid rgba(139,92,246,0.3)',
            color: '#a78bfa',
            padding: '0.4rem 0.85rem',
            borderRadius: '8px',
            fontSize: '0.85rem',
            cursor: 'pointer',
            transition: '0.2s ease',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgba(139,92,246,0.2)';
            e.currentTarget.style.borderColor = '#a78bfa';
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'rgba(139,92,246,0.1)';
            e.currentTarget.style.borderColor = 'rgba(139,92,246,0.3)';
          }}
          title="Convert this prophecy into a reusable template"
        >
          <span>📋</span> Save as Template
        </button>

        {/* Pause/Resume Button */}
        {prophecyStatus && (prophecyStatus === 'active' || prophecyStatus === 'paused') && (
          <button
            onClick={handleTogglePause}
            style={{
              background: prophecyStatus === 'paused'
                ? 'rgba(255,193,7,0.15)'
                : 'rgba(255,100,100,0.15)',
              border: prophecyStatus === 'paused'
                ? '1px solid rgba(255,193,7,0.3)'
                : '1px solid rgba(255,100,100,0.3)',
              color: prophecyStatus === 'paused' ? '#FFC107' : '#ff6464',
              padding: '0.4rem 0.85rem',
              borderRadius: '8px',
              fontSize: '0.85rem',
              cursor: 'pointer',
              transition: '0.2s ease',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = prophecyStatus === 'paused'
                ? 'rgba(255,193,7,0.25)'
                : 'rgba(255,100,100,0.25)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = prophecyStatus === 'paused'
                ? 'rgba(255,193,7,0.15)'
                : 'rgba(255,100,100,0.15)';
            }}
            title={prophecyStatus === 'paused' ? 'Resume prophecy - enable triggers' : 'Pause prophecy - disable triggers'}
          >
            <span>{prophecyStatus === 'paused' ? '▶' : '⏸'}</span>
            {prophecyStatus === 'paused' ? 'Resume' : 'Pause'}
          </button>
        )}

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
            gap: '0.5rem',
            transition: 'all 0.2s ease',
            opacity: !canTestAll || isTestingAll ? 0.5 : 1,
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
            title={publishDisabledReason || 'Deploy to environments'}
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
              gap: '0.5rem',
              transition: 'all 0.2s ease',
              opacity: !canPublish ? 0.4 : 1,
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
                
                {/* Promote Section */}
                {(deployedVersions.dev || deployedVersions.test) && (
                  <div style={{ borderTop: '1px solid rgba(0,255,65,0.25)', padding: '0.5rem 0' }}>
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
                      Promote Existing
                    </div>
                    {deployedVersions.dev && (!deployedVersions.test || deployedVersions.dev !== deployedVersions.test) && (
                      <button
                        onClick={() => handlePromote('dev', 'test')}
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
                          color: '#00bfff',
                          fontSize: '0.85rem',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = 'rgba(0,191,255,0.1)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <span style={{ fontSize: '0.8rem' }}>⬆️</span>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>Dev → Test</div>
                          <div style={{ fontSize: '0.75rem', color: '#9a9ab5' }}>
                            Promote v{deployedVersions.dev} to Test
                          </div>
                        </div>
                      </button>
                    )}
                    {deployedVersions.test && (!deployedVersions.prod || deployedVersions.test !== deployedVersions.prod) && (
                      <button
                        onClick={() => handlePromote('test', 'prod')}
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
                          color: '#ff6464',
                          fontSize: '0.85rem',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = 'rgba(255,100,100,0.1)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <span style={{ fontSize: '0.8rem' }}>⬆️</span>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>Test → Prod</div>
                          <div style={{ fontSize: '0.75rem', color: '#9a9ab5' }}>
                            Promote v{deployedVersions.test} to Production
                          </div>
                        </div>
                      </button>
                    )}
                  </div>
                )}

                {/* Unpublish Section */}
                {(deployedVersions.dev || deployedVersions.test || deployedVersions.prod) && (
                  <div style={{ borderTop: '1px solid rgba(255,100,100,0.25)', padding: '0.5rem 0' }}>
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
                      Remove From
                    </div>
                    {deployedVersions.dev && (
                      <button
                        onClick={() => handleUnpublish('dev')}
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
                          color: '#ff6464',
                          fontSize: '0.85rem',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = 'rgba(255,100,100,0.1)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <span style={{ fontSize: '0.8rem' }}>🗑️</span>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>Remove from Dev</div>
                          <div style={{ fontSize: '0.75rem', color: '#9a9ab5' }}>
                            v{deployedVersions.dev} will be removed
                          </div>
                        </div>
                      </button>
                    )}
                    {deployedVersions.test && (
                      <button
                        onClick={() => handleUnpublish('test')}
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
                          color: '#ff6464',
                          fontSize: '0.85rem',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = 'rgba(255,100,100,0.1)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <span style={{ fontSize: '0.8rem' }}>🗑️</span>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>Remove from Test</div>
                          <div style={{ fontSize: '0.75rem', color: '#9a9ab5' }}>
                            v{deployedVersions.test} will be removed
                          </div>
                        </div>
                      </button>
                    )}
                    {deployedVersions.prod && (
                      <button
                        onClick={() => handleUnpublish('prod')}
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
                          color: '#ff6464',
                          fontSize: '0.85rem',
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.background = 'rgba(255,100,100,0.1)';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.background = 'transparent';
                        }}
                      >
                        <span style={{ fontSize: '0.8rem' }}>🗑️</span>
                        <div style={{ flex: 1 }}>
                          <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>Remove from Production</div>
                          <div style={{ fontSize: '0.75rem', color: '#9a9ab5' }}>
                            v{deployedVersions.prod} will be removed
                          </div>
                        </div>
                      </button>
                    )}
                  </div>
                )}
                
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
                        Deploy latest to Dev → Test → Prod
                      </div>
                    </div>
                    <span style={{ fontSize: '1.2rem' }}>🚀</span>
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* Run Dropdown */}
        <div style={{ position: 'relative' }}>
          <button
            onClick={() => setIsRunMenuOpen(!isRunMenuOpen)}
            disabled={isRunning || !prophecyId}
            style={{
              background: isRunning
                ? 'rgba(255,193,7,0.12)'
                : 'rgba(138,43,226,0.12)',
              border: isRunning
                ? '1px solid rgba(255,193,7,0.3)'
                : '1px solid rgba(138,43,226,0.3)',
              color: isRunning ? '#FFC107' : '#ba68c8',
              padding: '0.5rem 1rem',
              borderRadius: '8px',
              fontSize: '0.85rem',
              fontWeight: 600,
              cursor: isRunning || !prophecyId ? 'not-allowed' : 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              transition: 'all 0.2s ease',
              opacity: isRunning || !prophecyId ? 0.5 : 1,
            }}
            onMouseEnter={(e) => {
              if (!isRunning && prophecyId) {
                e.currentTarget.style.background = 'rgba(138,43,226,0.2)';
                e.currentTarget.style.borderColor = '#ba68c8';
                e.currentTarget.style.transform = 'translateY(-1px)';
              }
            }}
            onMouseLeave={(e) => {
              if (!isRunning && prophecyId) {
                e.currentTarget.style.background = 'rgba(138,43,226,0.12)';
                e.currentTarget.style.borderColor = 'rgba(138,43,226,0.3)';
                e.currentTarget.style.transform = 'translateY(0)';
              }
            }}
          >
            {isRunning ? (
              <>
                <span style={{ fontSize: '0.75rem' }}>⏳</span>
                <span>Running...</span>
              </>
            ) : (
              <>
                <span style={{ fontSize: '0.75rem' }}>▶</span>
                <span>Run</span>
                <span style={{ fontSize: '0.7rem', transition: 'transform 0.2s ease', transform: isRunMenuOpen ? 'rotate(180deg)' : 'rotate(0deg)' }}>▼</span>
              </>
            )}
          </button>

          {isRunMenuOpen && (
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
                onClick={() => setIsRunMenuOpen(false)}
              />
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 0.5rem)',
                  right: 0,
                  background: 'rgba(10,10,16,0.95)',
                  border: '1px solid rgba(138,43,226,0.25)',
                  borderRadius: '12px',
                  padding: '0.5rem',
                  minWidth: '220px',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
                  zIndex: 50,
                }}
              >
                {/* Environment Options */}
                <div style={{ padding: '0.25rem 0.5rem', marginBottom: '0.25rem' }}>
                  <div style={{ fontSize: '0.7rem', color: '#666', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Run in Environment
                  </div>
                </div>

                {environments.length === 0 ? (
                  <div style={{ padding: '0.75rem', color: '#666', fontSize: '0.8rem', textAlign: 'center' }}>
                    No environments available
                  </div>
                ) : (
                  environments
                    .sort((a, b) => {
                      const order = { dev: 0, development: 0, test: 1, staging: 1, prod: 2, production: 2 };
                      const aOrder = order[a.slug.toLowerCase() as keyof typeof order] ?? 1;
                      const bOrder = order[b.slug.toLowerCase() as keyof typeof order] ?? 1;
                      return aOrder - bOrder;
                    })
                    .map((env) => {
                      const icon = env.slug === 'dev' || env.slug === 'development' ? '🔧' :
                                   env.slug === 'test' || env.slug === 'staging' ? '🧪' :
                                   env.isProduction ? '🚀' : '📦';
                      const isCurrentlyRunning = runningEnvId === env.id;
                      
                      const envKey = env.slug === 'development' ? 'dev' : 
                                     env.slug === 'staging' ? 'test' : 
                                     env.slug === 'production' ? 'prod' : env.slug;
                      const isDeployed = !!deployedVersions[envKey as keyof typeof deployedVersions];
                      const canRun = isDeployed && !isRunning;
                      
                      return (
                        <button
                          key={env.id}
                          onClick={() => canRun && handleRun(env.id, env.name)}
                          disabled={!canRun}
                          style={{
                            width: '100%',
                            padding: '0.6rem 0.75rem',
                            background: isCurrentlyRunning ? 'rgba(138,43,226,0.15)' : 'transparent',
                            border: 'none',
                            borderRadius: '8px',
                            color: !isDeployed ? '#555' : env.isProduction ? '#ff6464' : '#e0e0e0',
                            fontSize: '0.85rem',
                            cursor: !canRun ? 'not-allowed' : 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.5rem',
                            transition: 'all 0.15s ease',
                            opacity: !isDeployed ? 0.4 : (isRunning && !isCurrentlyRunning ? 0.5 : 1),
                          }}
                          onMouseEnter={(e) => {
                            if (canRun) {
                              e.currentTarget.style.background = 'rgba(138,43,226,0.15)';
                            }
                          }}
                          onMouseLeave={(e) => {
                            if (!isCurrentlyRunning) {
                              e.currentTarget.style.background = 'transparent';
                            }
                          }}
                          title={!isDeployed ? `Not deployed to ${env.name} yet` : `Run in ${env.name}`}
                        >
                          <span style={{ opacity: isDeployed ? 1 : 0.5 }}>{icon}</span>
                          <span style={{ flex: 1, textAlign: 'left' }}>{env.name}</span>
                          {!isDeployed && (
                            <span style={{ fontSize: '0.65rem', background: 'rgba(255,255,255,0.1)', padding: '0.1rem 0.3rem', borderRadius: '4px', color: '#666' }}>
                              Not deployed
                            </span>
                          )}
                          {isDeployed && env.isProduction && (
                            <span style={{ fontSize: '0.65rem', background: 'rgba(255,100,100,0.2)', padding: '0.1rem 0.3rem', borderRadius: '4px', color: '#ff6464' }}>
                              PROD
                            </span>
                          )}
                          {isCurrentlyRunning && (
                            <span style={{ fontSize: '0.75rem' }}>⏳</span>
                          )}
                        </button>
                      );
                    })
                )}

                {/* Test Mode Toggle */}
                <div
                  style={{
                    borderTop: '1px solid rgba(255,255,255,0.1)',
                    marginTop: '0.5rem',
                    paddingTop: '0.5rem',
                  }}
                >
                  <button
                    onClick={() => setIsTestMode(!isTestMode)}
                    style={{
                      width: '100%',
                      padding: '0.6rem 0.75rem',
                      background: isTestMode ? 'rgba(0,191,255,0.1)' : 'transparent',
                      border: isTestMode ? '1px solid rgba(0,191,255,0.3)' : '1px solid transparent',
                      borderRadius: '8px',
                      color: isTestMode ? '#00bfff' : '#888',
                      fontSize: '0.8rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <span style={{ 
                      width: '16px', 
                      height: '16px', 
                      border: `2px solid ${isTestMode ? '#00bfff' : '#666'}`,
                      borderRadius: '4px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.7rem',
                      transition: 'all 0.15s ease',
                    }}>
                      {isTestMode && '✓'}
                    </span>
                    <span>Test Mode</span>
                    <span style={{ fontSize: '0.7rem', color: '#666' }}>(dry run)</span>
                  </button>
                </div>

                {/* Info Footer */}
                <div style={{ 
                  padding: '0.5rem 0.75rem', 
                  marginTop: '0.25rem',
                  fontSize: '0.7rem', 
                  color: '#666',
                  borderTop: '1px solid rgba(255,255,255,0.05)',
                  lineHeight: 1.4,
                }}>
                  {isTestMode 
                    ? '🧪 Test mode: No side effects, results logged only' 
                    : '⚡ Full execution with all integrations'}
                  <div style={{ marginTop: '0.25rem', opacity: 0.8 }}>
                    💡 Publish first to enable running in an environment
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        <button
          onClick={() => router.push(`/prophecies/${prophecyId}/history`)}
          style={{
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.1)',
            color: '#f2f2ff',
            padding: '0.4rem 0.85rem',
            borderRadius: '8px',
            fontSize: '0.85rem',
            cursor: 'pointer',
            transition: '0.2s ease',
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
          Edit History
        </button>
      </div>
    </div>
  );
};

