import { create } from 'zustand';
import * as propheciesApi from '@/lib/api/prophecies';
import * as integrationsApi from '@/lib/api/integrations';
import { BuilderIntegration } from '@/lib/types/integration';
import type { OutputStyle, OutputMapping } from '@/lib/types/output-mapping';

export interface ProphecyStep {
  id: string;
  title: string;
  description?: string;
  language: 'javascript' | 'typescript' | 'python' | 'computer-use';
  code: string;
  isEnabled: boolean;
  validationStatus: 'untested' | 'validated' | 'failed';
  parallelGroupId?: string;
  stepLabel: string; // '1', '2a', '2b', etc.
  lastTestedAt?: Date;
  testInput?: Record<string, unknown> | null; // Sample input data for individual step testing (null = cleared)
  metadata?: {
    suppressTestNotifications?: boolean; // Suppress notifications (email, SMS, etc.) during test runs
    [key: string]: unknown;
  };
}

export interface ProphecyVersion {
  version: string;
  createdAt: Date;
  steps: ProphecyStep[];
}

export interface DeployedVersions {
  dev?: string;
  test?: string;
  prod?: string;
}

export interface LogEntry {
  type: 'log' | 'warn' | 'error' | 'info' | 'result' | 'system';
  message: string;
  timestamp: Date;
}

export interface StepExecutionResult {
  stepId: string;
  status: 'success' | 'error' | 'running';
  logs: LogEntry[];
  output?: unknown;
  error?: string;
  durationMs: number;
  startedAt?: Date; // When the step started running
  timestamp: Date;
  runType: 'individual' | 'batch'; // Was this step run alone or as part of "Test All"
}

interface BuilderState {
  // Prophecy metadata
  prophecyId: string | null;
  prophecyTitle: string;
  prophecyStatus: 'draft' | 'active' | 'paused' | 'error' | null;
  isFromTemplate: boolean;
  templateId: string | null;
  workspaceId: string | null;
  workspaceName: string | null;
  outputStyle: OutputStyle | null;
  outputMapping: OutputMapping | null;
  
  // Steps
  steps: ProphecyStep[];
  stepsLoading: boolean; // True while fetching steps from API
  currentOpenStepId: string | null;
  openStepWithLogsTab: boolean; // When true, CodePanel should open to logs tab
  
  // Editing state
  isCodeDirty: boolean;
  hasUnsavedChanges: boolean;
  lastSavedAt: Date | null; // Timestamp of last successful DB save
  lastAutoSaveAt: number | null; // Timestamp of last auto-save version creation (for throttling)
  
  // Versioning
  currentVersion: string;
  lastTestedVersion: string | null;
  hasChangesSinceLastTest: boolean;
  deployedVersions: DeployedVersions;
  
  // Testing
  isTestingAll: boolean;
  testingStepId: string | null;
  testRunId: number; // Increments each time a new test run starts
  
  // Execution results (keyed by stepId)
  executionResults: Record<string, StepExecutionResult>;
  
  // Edit history
  editHistory: {
    id: string;
    timestamp: Date;
    description: string;
    version?: string;
  }[];
  
  // Integrations (for API tab)
  integrations: BuilderIntegration[];
  integrationsLoading: boolean;
  integrationsError: string | null;
  
  // Actions
  setProphecyId: (id: string) => void;
  setProphecyTitle: (title: string, fromLoad?: boolean) => void;
  setProphecyStatus: (status: 'draft' | 'active' | 'paused' | 'error') => void;
  setOutputStyle: (style: OutputStyle) => void;
  setOutputMapping: (mapping: OutputMapping | null) => void;
  setWorkspace: (id: string, name: string) => void;
  setSteps: (steps: ProphecyStep[]) => void;
  setStepsLoading: (loading: boolean) => void;
  addStep: (step: Omit<ProphecyStep, 'id' | 'stepLabel'>) => void;
  updateStep: (id: string, updates: Partial<ProphecyStep>) => void;
  removeStep: (id: string) => void;
  reorderSteps: (stepIds: string[]) => void;
  
  setCurrentOpenStepId: (id: string | null, openLogsTab?: boolean) => void;
  setCodeDirty: (dirty: boolean) => void;
  markUnsavedChanges: () => void;
  markSaved: () => void; // Called after successful DB save
  saveChanges: () => void;
  resetChangeTracking: () => void;
  
  incrementVersion: () => void;
  setCurrentVersion: (version: string) => void;
  setLastTestedVersion: (version: string) => void;
  setDeployedVersion: (env: keyof DeployedVersions, version: string) => void;
  
  setTestingAll: (testing: boolean) => void;
  setTestingStepId: (id: string | null) => void;
  
  // Execution results
  setExecutionResult: (stepId: string, result: StepExecutionResult) => void;
  clearExecutionResult: (stepId: string) => void;
  clearAllExecutionResults: () => void;
  
  addEditHistoryEntry: (description: string, version?: string) => void;
  
  // Helpers
  getEnabledSteps: () => ProphecyStep[];
  getStepById: (id: string) => ProphecyStep | undefined;
  updateStepLabels: () => void;
  updateStepLabelsInternal: (steps: ProphecyStep[]) => ProphecyStep[];
  
  // Database sync actions
  addStepToDb: (step: Omit<ProphecyStep, 'id' | 'stepLabel'>) => Promise<ProphecyStep | null>;
  updateStepInDb: (stepId: string, updates: Partial<ProphecyStep>) => Promise<boolean>;
  deleteStepFromDb: (stepId: string) => Promise<boolean>;
  saveCodeToDb: (stepId: string, code: string) => Promise<boolean>;
  saveTestInputToDb: (stepId: string, testInput: Record<string, unknown> | null) => Promise<boolean>;
  refetchSteps: () => Promise<void>;
  
  // Integration actions
  fetchIntegrations: () => Promise<void>;
  clearIntegrations: () => void;
}

export const useBuilderStore = create<BuilderState>((set, get) => ({
  // Initial state
  prophecyId: null,
  prophecyTitle: 'Untitled Prophecy',
  prophecyStatus: null,
  isFromTemplate: false,
  templateId: null,
  workspaceId: null,
  workspaceName: null,
  outputStyle: null,
  outputMapping: null,
  steps: [],
  stepsLoading: true, // Start as loading until first fetch completes
  currentOpenStepId: null,
  openStepWithLogsTab: false,
  isCodeDirty: false,
  hasUnsavedChanges: false,
  lastSavedAt: null,
  lastAutoSaveAt: null,
  currentVersion: '0.0.0',
  lastTestedVersion: null,
  hasChangesSinceLastTest: false,
  deployedVersions: {},
  isTestingAll: false,
  testingStepId: null,
  testRunId: 0,
  executionResults: {},
  editHistory: [],
  integrations: [],
  integrationsLoading: false,
  integrationsError: null,

  // Actions
  setProphecyId: (id) => set({ prophecyId: id }),
  
  setProphecyTitle: (title, fromLoad = false) => {
    set({ prophecyTitle: title });
    // Don't mark as unsaved when loading from database
    if (!fromLoad) {
      get().markUnsavedChanges();
    }
  },
  
  setProphecyStatus: (status) => set({ prophecyStatus: status }),
  
  setOutputStyle: (style) => set({ outputStyle: style }),
  
  setOutputMapping: (mapping) => set({ outputMapping: mapping }),
  
  setWorkspace: (id, name) => set({ workspaceId: id, workspaceName: name }),
  
  setSteps: (steps) => {
    const labeledSteps = get().updateStepLabelsInternal(steps);
    set({ steps: labeledSteps });
  },
  
  setStepsLoading: (loading) => set({ stepsLoading: loading }),
  
  addStep: (step) => {
    const newStep: ProphecyStep = {
      ...step,
      id: `step-${Date.now()}-${Math.random()}`,
      stepLabel: '1',
    };
    set((state) => ({ steps: [...state.steps, newStep] }));
    get().updateStepLabels();
    get().markUnsavedChanges();
  },
  
  updateStep: (id, updates) => {
    set((state) => {
      // Update the step
      const updatedSteps = state.steps.map((step) =>
        step.id === id ? { ...step, ...updates } : step
      );
      
      // Update labels based on the updated steps (use the helper function directly)
      // We can't call get() inside set(), so we'll define the logic inline or use a helper
      let stepNumber = 1;
      const processedGroupIds = new Set<string>();
      const groupLabels: { [groupId: string]: { baseNumber: number; stepIndices: { [stepId: string]: number } } } = {};
      
      const labeledSteps = updatedSteps.map((step) => {
        if (step.parallelGroupId) {
          if (!processedGroupIds.has(step.parallelGroupId)) {
            const parallelSteps = updatedSteps.filter(
              (s) => s.parallelGroupId === step.parallelGroupId
            );
            
            if (parallelSteps.length === 1) {
              const label = `${stepNumber}`;
              stepNumber++;
              return { ...step, stepLabel: label };
            }
            
            const stepIndices: { [stepId: string]: number } = {};
            parallelSteps.forEach((parallelStep, index) => {
              stepIndices[parallelStep.id] = index;
            });
            
            groupLabels[step.parallelGroupId] = {
              baseNumber: stepNumber,
              stepIndices,
            };
            
            processedGroupIds.add(step.parallelGroupId);
            stepNumber++;
          }
          
          const letterIndex = groupLabels[step.parallelGroupId].stepIndices[step.id];
          return {
            ...step,
            stepLabel: `${groupLabels[step.parallelGroupId].baseNumber}${String.fromCharCode(97 + letterIndex)}`,
          };
        } else {
          const label = `${stepNumber}`;
          stepNumber++;
          return { ...step, stepLabel: label };
        }
      });
      
      return { steps: labeledSteps };
    });
    
    // Mark as dirty if code changed
    if (updates.code !== undefined) {
      get().setCodeDirty(true);
    }
    get().markUnsavedChanges();
  },
  
  removeStep: (id) => {
    set((state) => ({
      steps: state.steps.filter((step) => step.id !== id),
      currentOpenStepId: state.currentOpenStepId === id ? null : state.currentOpenStepId,
    }));
    get().updateStepLabels();
    get().markUnsavedChanges();
  },
  
  reorderSteps: (stepIds) => {
    const { steps } = get();
    const reordered = stepIds
      .map((id) => steps.find((s) => s.id === id))
      .filter((s): s is ProphecyStep => s !== undefined);
    set({ steps: reordered });
    get().updateStepLabels();
    get().markUnsavedChanges();
  },
  
  setCurrentOpenStepId: (id, openLogsTab = false) => set({ 
    currentOpenStepId: id, 
    openStepWithLogsTab: openLogsTab,
  }),
  
  setCodeDirty: (dirty) => set({ isCodeDirty: dirty }),
  
  markUnsavedChanges: () => {
    set({ hasUnsavedChanges: true, hasChangesSinceLastTest: true });
  },
  
  markSaved: () => {
    set({ lastSavedAt: new Date() });
  },
  
  saveChanges: () => {
    set({ hasUnsavedChanges: false, isCodeDirty: false });
    get().addEditHistoryEntry('Auto-save');
  },
  
  // Reset all change tracking flags (used after loading from DB)
  resetChangeTracking: () => {
    set({ hasUnsavedChanges: false, isCodeDirty: false, hasChangesSinceLastTest: false });
  },
  
  incrementVersion: () => {
    const { currentVersion } = get();
    const [major, minor, patch] = currentVersion.split('.').map(Number);
    const newVersion = `${major}.${minor}.${patch + 1}`;
    set({ currentVersion: newVersion, lastTestedVersion: newVersion, hasChangesSinceLastTest: false });
    get().addEditHistoryEntry('All tests passed', newVersion);
  },
  
  setCurrentVersion: (version) => set({ currentVersion: version }),
  
  setLastTestedVersion: (version) => set({ lastTestedVersion: version }),
  
  setDeployedVersion: (env, version) =>
    set((state) => ({
      deployedVersions: { ...state.deployedVersions, [env]: version },
    })),
  
  setTestingAll: (testing) => set((state) => ({ 
    isTestingAll: testing,
    // Increment testRunId when starting a new test to force toast to reinitialize
    testRunId: testing ? state.testRunId + 1 : state.testRunId,
  })),
  
  setTestingStepId: (id) => set({ testingStepId: id }),
  
  setExecutionResult: (stepId, result) =>
    set((state) => ({
      executionResults: { ...state.executionResults, [stepId]: result },
    })),
  
  clearExecutionResult: (stepId) =>
    set((state) => {
      const { [stepId]: _, ...rest } = state.executionResults;
      return { executionResults: rest };
    }),
  
  clearAllExecutionResults: () => set({ executionResults: {} }),
  
  addEditHistoryEntry: (description, version) =>
    set((state) => ({
      editHistory: [
        {
          id: `edit-${Date.now()}`,
          timestamp: new Date(),
          description,
          version,
        },
        ...state.editHistory,
      ],
    })),
  
  // Helpers
  getEnabledSteps: () => get().steps.filter((step) => step.isEnabled),
  
  getStepById: (id) => get().steps.find((step) => step.id === id),
  
  // Internal helper that takes steps as parameter (doesn't read from state)
  updateStepLabelsInternal: (steps: ProphecyStep[]) => {
    let stepNumber = 1;
    const processedGroupIds = new Set<string>();
    const groupLabels: { [groupId: string]: { baseNumber: number; stepIndices: { [stepId: string]: number } } } = {};
    
    return steps.map((step) => {
      // If step has a parallelGroupId
      if (step.parallelGroupId) {
        // If this is the first step in the group we're encountering
        if (!processedGroupIds.has(step.parallelGroupId)) {
          // Find all steps in this parallel group (in order)
          const parallelSteps = steps.filter(
            (s) => s.parallelGroupId === step.parallelGroupId
          );
          
          // If only one step in the group, treat it as a regular step for labeling purposes
          // but don't modify the parallelGroupId here (let handleToggleParallel handle cleanup)
          if (parallelSteps.length === 1) {
            const label = `${stepNumber}`;
            stepNumber++;
            return { ...step, stepLabel: label };
          }
          
          // Store the base number and step indices for all steps in this group
          const stepIndices: { [stepId: string]: number } = {};
          parallelSteps.forEach((parallelStep, index) => {
            stepIndices[parallelStep.id] = index;
          });
          
          groupLabels[step.parallelGroupId] = {
            baseNumber: stepNumber,
            stepIndices,
          };
          
          // Mark group as processed
          processedGroupIds.add(step.parallelGroupId);
          
          // Increment step number once for the entire group
          stepNumber++;
        }
        
        // Return label for this step (whether first or subsequent in group)
        const letterIndex = groupLabels[step.parallelGroupId].stepIndices[step.id];
        return {
          ...step,
          stepLabel: `${groupLabels[step.parallelGroupId].baseNumber}${String.fromCharCode(97 + letterIndex)}`,
        };
      } else {
        // Non-parallel step: assign sequential number
        const label = `${stepNumber}`;
        stepNumber++;
        return { ...step, stepLabel: label };
      }
    });
  },
  
  // Public method that updates labels based on current state
  updateStepLabels: () => {
    const { steps } = get();
    const updatedSteps = get().updateStepLabelsInternal(steps);
    set({ steps: updatedSteps });
  },
  
  // Database sync actions
  addStepToDb: async (step) => {
    const { prophecyId, steps } = get();
    if (!prophecyId) {
      console.warn('Cannot save step: no prophecyId');
      return null;
    }
    
    try {
      const savedStep = await propheciesApi.createStep(prophecyId, {
        title: step.title,
        description: step.description,
        language: step.language,
        code: step.code,
        isEnabled: step.isEnabled,
        stepOrder: steps.length,
      });
      
      // Update the local step with the real ID from the database
      const newStep: ProphecyStep = {
        ...step,
        id: savedStep.id,
        stepLabel: String(steps.length + 1),
      };
      
      set((state) => ({ steps: [...state.steps, newStep] }));
      get().updateStepLabels();
      
      return newStep;
    } catch (error) {
      console.error('Failed to save step:', error);
      return null;
    }
  },
  
  updateStepInDb: async (stepId, updates) => {
    const { prophecyId, markSaved } = get();
    if (!prophecyId) {
      console.warn('Cannot update step: no prophecyId');
      return false;
    }
    
    // Skip if this is a local-only step
    if (stepId.match(/^step-\d+-\d/)) {
      console.log('Skipping DB update for local step:', stepId);
      return true;
    }
    
    try {
      await propheciesApi.updateStep(prophecyId, stepId, updates);
      markSaved(); // Track successful save
      return true;
    } catch (error) {
      console.error('Failed to update step:', error);
      return false;
    }
  },
  
  deleteStepFromDb: async (stepId) => {
    const { prophecyId } = get();
    if (!prophecyId) {
      console.warn('Cannot delete step: no prophecyId');
      return false;
    }
    
    // Skip if this is a local-only step
    if (stepId.match(/^step-\d+-\d/)) {
      console.log('Skipping DB delete for local step:', stepId);
      return true;
    }
    
    try {
      await propheciesApi.deleteStep(prophecyId, stepId);
      return true;
    } catch (error) {
      console.error('Failed to delete step:', error);
      return false;
    }
  },
  
  saveCodeToDb: async (stepId, code) => {
    const { prophecyId, lastAutoSaveAt } = get();
    if (!prophecyId) return false;
    
    // Skip if this is a local-only step
    if (stepId.match(/^step-\d+-\d/)) {
      console.log('Skipping DB save for local step code:', stepId);
      return true;
    }
    
    try {
      // Save the step code immediately
      await propheciesApi.updateStep(prophecyId, stepId, { code });
      
      // Auto-save with versioning (throttled to max once per 30 seconds)
      const now = Date.now();
      const thirtySecondsAgo = now - 30 * 1000;
      
      if (!lastAutoSaveAt || lastAutoSaveAt < thirtySecondsAgo) {
        // Call auto-save endpoint to create edit snapshot and increment version
        try {
          const response = await fetch(`/api/prophecies/${prophecyId}/auto-save`, {
            method: 'POST',
            credentials: 'include',
          });
          
          if (response.ok) {
            const data = await response.json();
            set({ lastAutoSaveAt: now });
            
            // Update version if a new one was created
            if (data.version) {
              set({ currentVersion: data.version });
            }
          }
        } catch (autoSaveError) {
          // Don't fail the code save if auto-save fails
          console.warn('Auto-save versioning failed (non-critical):', autoSaveError);
        }
      }
      
      return true;
    } catch (error) {
      console.error('Failed to save code:', error);
      return false;
    }
  },
  
  saveTestInputToDb: async (stepId, testInput) => {
    const { prophecyId } = get();
    if (!prophecyId) return false;

    // Skip if this is a local-only step
    if (stepId.match(/^step-\d+-\d/)) {
      console.log('Skipping DB save for local step test input:', stepId);
      return true;
    }

    try {
      await propheciesApi.updateStep(prophecyId, stepId, { testInput });
      return true;
    } catch (error) {
      console.error('Failed to save test input:', error);
      return false;
    }
  },

  refetchSteps: async () => {
    const { prophecyId } = get();
    if (!prophecyId) return;

    try {
      // Use builder API which has better auth handling
      const builderData = await propheciesApi.getProphecyBuilderData(prophecyId);
      const steps = builderData.steps || [];
      
      // Update prophecy status if available
      if (builderData.prophecy?.status) {
        set({ prophecyStatus: builderData.prophecy.status as 'draft' | 'active' | 'paused' | 'error' });
      }
      
      // Update template info, output style, and output mapping if available
      if (builderData.prophecy) {
        set({ 
          isFromTemplate: builderData.prophecy.isFromTemplate || false,
          templateId: builderData.prophecy.templateId || null,
          outputStyle: (builderData.prophecy.outputStyle as OutputStyle) || 'text',
          outputMapping: (builderData.prophecy.outputMapping as OutputMapping) || null,
        });
      }
      
      // Map database steps to ProphecyStep format
      const mappedSteps: ProphecyStep[] = steps.map((step: any, index: number) => ({
        id: step.id,
        stepLabel: String(index + 1),
        title: step.stepName || step.step_name || step.title || `Step ${index + 1}`,
        description: step.description || '',
        language: step.language || 'javascript',
        code: step.code || '',
        isEnabled: step.isEnabled ?? step.is_enabled ?? true,
        validationStatus: step.validationStatus || step.validation_status || 'untested',
        parallelGroupId: step.parallelGroupId || step.parallel_group_id,
        lastTestedAt: step.lastTestedAt || step.last_tested_at,
        testInput: step.testInput || step.test_input,
      }));
      set({ steps: mappedSteps });
      console.log('[refetchSteps] Refreshed steps from database:', mappedSteps.length, 'steps');
    } catch (error) {
      console.error('Failed to refetch steps:', error);
    }
  },

  // Integration actions
  fetchIntegrations: async () => {
    const { workspaceId } = get();
    if (!workspaceId) {
      set({ integrations: [], integrationsLoading: false, integrationsError: null });
      return;
    }
    
    set({ integrationsLoading: true, integrationsError: null });
    
    try {
      const integrations = await integrationsApi.getWorkspaceIntegrations(workspaceId);
      set({ integrations, integrationsLoading: false });
    } catch (error) {
      console.error('Failed to fetch integrations:', error);
      set({ 
        integrationsLoading: false, 
        integrationsError: error instanceof Error ? error.message : 'Failed to load integrations',
      });
    }
  },
  
  clearIntegrations: () => {
    set({ integrations: [], integrationsLoading: false, integrationsError: null });
  },
}));

