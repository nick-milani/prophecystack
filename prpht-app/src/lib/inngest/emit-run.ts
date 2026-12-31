import { inngest } from './client';

export interface ProphecyRunRequestedPayload {
  runId?: string;
  prophecyId: string;
  workspaceId: string;
  environmentId?: string;
  userId?: string;
  triggerType: 'manual' | 'schedule' | 'webhook' | 'test';
  isTestRun?: boolean;
  stepIds?: string[];
  testInput?: Record<string, unknown>;
  triggerMetadata?: Record<string, unknown>;
}

export async function emitProphecyRunRequested(payload: ProphecyRunRequestedPayload): Promise<void> {
  await inngest.send({
    name: 'prophecy/run.requested',
    data: payload,
  });
}
