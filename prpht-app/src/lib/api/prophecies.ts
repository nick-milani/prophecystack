import { Prophecy, Workspace } from '../types/prophecy';
import { apiRequest } from './client';

export async function getProphecies(workspaceId?: string): Promise<Prophecy[]> {
  const endpoint = workspaceId
    ? `/api/prophecies?workspaceId=${workspaceId}`
    : '/api/prophecies';
  return apiRequest<Prophecy[]>(endpoint);
}

export async function getProphecy(id: string): Promise<Prophecy | null> {
  return apiRequest<Prophecy>(`/api/prophecies/${id}`);
}

export async function getProphecyBuilderData(id: string): Promise<{
  prophecy: Prophecy;
  workspace: Workspace;
  steps: any[];
  version: string;
  deployedVersions: Record<string, string>;
  editHistory: any[];
}> {
  return apiRequest(`/api/prophecies/${id}/builder`);
}

export async function getWorkspaces(): Promise<Workspace[]> {
  return apiRequest<Workspace[]>('/api/workspaces');
}

export async function createProphecy(data: Partial<Prophecy>): Promise<Prophecy> {
  return apiRequest<Prophecy>('/api/prophecies', {
    method: 'POST',
    body: JSON.stringify(data),
  });
}

export async function updateProphecy(id: string, data: Partial<Prophecy>): Promise<Prophecy> {
  return apiRequest<Prophecy>(`/api/prophecies/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(data),
  });
}

export async function deleteProphecy(id: string): Promise<void> {
  return apiRequest(`/api/prophecies/${id}`, {
    method: 'DELETE',
  });
}

// Execution APIs

export interface ExecutionResult {
  runId: string;
  status: 'success' | 'failed' | 'partial' | 'pending';
  totalDurationMs?: number;
  stepResults?: StepExecutionResult[];
  error?: string;
  message?: string;
}

export interface RunDetails {
  id: string;
  prophecyId: string;
  prophecyName: string;
  status: string;
  steps: Array<{
    id: string;
    stepId: string | null;
    name: string;
    order: number;
    status: string;
    durationMs: number | null;
    error: string | null;
    logs: Array<{ level: string; message: string; timestamp?: string }>;
    outputData?: unknown;
  }>;
  stepsCompleted: number;
  stepsTotal: number;
  durationMs: number | null;
  error: string | null;
}

export interface StepExecutionResult {
  stepId: string;
  stepName: string;
  status: 'success' | 'failed' | 'skipped';
  durationMs: number;
  error?: string;
  logsCount?: number;
  output?: unknown;
  logs?: Array<{
    level: string;
    message: string;
    timestamp: Date;
  }>;
}

export async function executeProphecy(
  id: string,
  options?: { environmentId?: string; isTestRun?: boolean }
): Promise<ExecutionResult> {
  return apiRequest<ExecutionResult>(`/api/prophecies/${id}/execute`, {
    method: 'POST',
    body: JSON.stringify(options || {}),
  });
}

export async function getRun(runId: string): Promise<RunDetails> {
  return apiRequest<RunDetails>(`/api/runs/${runId}`);
}

export async function testProphecyStep(
  prophecyId: string,
  stepId: string,
  testInput?: Record<string, unknown>,
  environmentId?: string
): Promise<StepExecutionResult> {
  type TestStepResponse = { runId?: string; stepId?: string; status?: string; message?: string } & Partial<StepExecutionResult>;
  const raw = await apiRequest<TestStepResponse>(
    `/api/prophecies/${prophecyId}/steps/${stepId}/test`,
    {
      method: 'POST',
      body: JSON.stringify({ testInput, environmentId }),
    }
  );

  if ((raw as { status?: string }).status === 'pending' && raw.runId) {
    const pollMs = 1500;
    const deadline = Date.now() + 3 * 60 * 1000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, pollMs));
      const run = await getRun(raw.runId!);
      if (run.status === 'success' || run.status === 'failed') {
        const s = run.steps.find((x) => (x.stepId ?? x.id) === stepId) ?? run.steps[0];
        if (!s) {
          return {
            stepId,
            stepName: '',
            status: 'failed',
            durationMs: 0,
            error: 'No step result in run',
            logs: [],
          };
        }
        const logs = (s.logs ?? []).map((l) => ({
          level: l.level || 'info',
          message: l.message,
          timestamp: l.timestamp ? new Date(l.timestamp) : new Date(),
        }));
        return {
          stepId: s.stepId ?? s.id,
          stepName: s.name,
          status: s.status as 'success' | 'failed' | 'skipped',
          durationMs: s.durationMs ?? 0,
          error: s.error ?? undefined,
          output: s.outputData,
          logs,
        };
      }
    }
    return {
      stepId,
      stepName: '',
      status: 'failed',
      durationMs: 0,
      error: 'Step test timed out. Check monitoring for run status.',
      logs: [],
    };
  }

  return raw as StepExecutionResult;
}

// Step CRUD APIs

export interface StepData {
  id: string;
  title: string;
  description?: string;
  language: 'javascript' | 'typescript' | 'python' | 'computer-use';
  code: string;
  isEnabled: boolean;
  validationStatus: 'untested' | 'validated' | 'failed';
  parallelGroupId?: string;
  stepOrder: number;
  lastTestedAt?: Date;
  testInput?: Record<string, unknown> | null;
}

export async function getSteps(prophecyId: string): Promise<StepData[]> {
  return apiRequest<StepData[]>(`/api/prophecies/${prophecyId}/steps`);
}

export async function createStep(
  prophecyId: string,
  step: Partial<StepData>
): Promise<StepData> {
  return apiRequest<StepData>(`/api/prophecies/${prophecyId}/steps`, {
    method: 'POST',
    body: JSON.stringify(step),
  });
}

export async function updateStep(
  prophecyId: string,
  stepId: string,
  updates: Partial<StepData>
): Promise<StepData> {
  return apiRequest<StepData>(`/api/prophecies/${prophecyId}/steps/${stepId}`, {
    method: 'PUT',
    body: JSON.stringify(updates),
  });
}

export async function deleteStep(
  prophecyId: string,
  stepId: string
): Promise<void> {
  return apiRequest(`/api/prophecies/${prophecyId}/steps/${stepId}`, {
    method: 'DELETE',
  });
}

export async function reorderSteps(
  prophecyId: string,
  stepIds: string[]
): Promise<void> {
  // Update step orders in sequence
  await Promise.all(
    stepIds.map((stepId, index) =>
      updateStep(prophecyId, stepId, { stepOrder: index })
    )
  );
}

/**
 * Generate sample input data for a step using AI
 */
export async function generateStepInput(
  prophecyId: string,
  stepId: string
): Promise<Record<string, unknown>> {
  const response = await apiRequest<{ sampleInput: Record<string, unknown> }>(
    `/api/prophecies/${prophecyId}/steps/${stepId}/generate-input`,
    { method: 'POST' }
  );
  return response.sampleInput;
}
