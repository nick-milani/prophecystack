import { Inngest } from 'inngest';

/** Separate app so worker has its own serve URL. Main app (prpht) emits; this app handles prophecy/run.requested. */
export const inngest = new Inngest({
  id: 'prpht-worker',
});
