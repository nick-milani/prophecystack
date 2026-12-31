import { inngest } from './inngest-client';
import { runProphecy } from '@/lib/execution';

export const prophecyRunRequested = inngest.createFunction(
  {
    id: 'prophecy-run-requested',
    name: 'Prophecy Run Requested',
    retries: 2,
    timeouts: { finish: '10m' }, // Computer-use steps can be slow
  },
  { event: 'prophecy/run.requested' },
  async ({ event, step, logger }) => {
    const {
      runId,
      prophecyId,
      workspaceId,
      environmentId,
      userId,
      triggerType,
      isTestRun,
      stepIds,
      testInput,
      triggerMetadata,
    } = event.data;

    logger.info('Executing prophecy', {
      runId,
      prophecyId,
      workspaceId,
      triggerType,
      isTestRun,
    });

    const result = await step.run('run-prophecy', async () => {
      return runProphecy({
        prophecyId,
        workspaceId,
        environmentId,
        userId,
        triggerType,
        isTestRun: isTestRun ?? false,
        runId,
        stepIds,
        testInput,
        triggerMetadata,
      });
    });

    return {
      runId: result.runId,
      status: result.status,
      totalDurationMs: result.totalDurationMs,
      error: result.error,
    };
  }
);
