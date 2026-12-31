import { Inngest } from 'inngest';

// Create Inngest client
export const inngest = new Inngest({
  id: 'prpht',
  // In production, you can configure logging level
  // logger: process.env.NODE_ENV === 'production' ? undefined : console,
});
