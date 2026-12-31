import { ProphecyRun } from '../types/monitoring';

// Mock data - matches PROPHECY_RUN and PROPHECY_RUN_STEP tables
export const mockProphecyRuns: ProphecyRun[] = [
  {
    id: 'run-1',
    prophecyId: '1',
    prophecyName: 'Daily Stripe Revenue Prophet',
    status: 'success',
    duration: '1.2s',
    timestamp: new Date(Date.now() - 2 * 60 * 1000),
    steps: [
      { name: 'Fetch Stripe Charges', status: 'success', duration: '0.3s' },
      { name: 'Calculate Daily Revenue', status: 'success', duration: '0.1s' },
      { name: 'Generate AI Summary', status: 'success', duration: '0.6s' },
      { name: 'Write to Notion', status: 'success', duration: '0.2s' },
      { name: 'Post to Slack', status: 'success', duration: '0.1s' },
    ],
  },
  {
    id: 'run-2',
    prophecyId: '2',
    prophecyName: 'Renewal Risk Watch',
    status: 'success',
    duration: '0.8s',
    timestamp: new Date(Date.now() - 1 * 60 * 60 * 1000),
    steps: [
      { name: 'Fetch Stripe Subscriptions', status: 'success', duration: '0.4s' },
      { name: 'Analyze Churn Signals', status: 'success', duration: '0.3s' },
      { name: 'Generate Risk Report', status: 'success', duration: '0.1s' },
    ],
  },
  {
    id: 'run-3',
    prophecyId: '1',
    prophecyName: 'Daily Stripe Revenue Prophet',
    status: 'failed',
    duration: '3.5s',
    timestamp: new Date(Date.now() - 3 * 60 * 60 * 1000),
    error: 'Stripe API rate limit exceeded',
    steps: [
      { name: 'Fetch Stripe Charges', status: 'failed', duration: '3.5s' },
    ],
  },
  {
    id: 'run-4',
    prophecyId: '1',
    prophecyName: 'Daily Stripe Revenue Prophet',
    status: 'success',
    duration: '1.1s',
    timestamp: new Date(Date.now() - 4 * 60 * 60 * 1000),
    steps: [
      { name: 'Fetch Stripe Charges', status: 'success', duration: '0.3s' },
      { name: 'Calculate Daily Revenue', status: 'success', duration: '0.1s' },
      { name: 'Generate AI Summary', status: 'success', duration: '0.5s' },
      { name: 'Write to Notion', status: 'success', duration: '0.15s' },
      { name: 'Post to Slack', status: 'success', duration: '0.1s' },
    ],
  },
  {
    id: 'run-5',
    prophecyId: '3',
    prophecyName: 'Salesforce → Stripe Billing (Beta)',
    status: 'failed',
    duration: '2.1s',
    timestamp: new Date(Date.now() - 5 * 60 * 60 * 1000),
    error: 'Salesforce token expired',
    steps: [
      { name: 'Fetch Salesforce Quotes', status: 'failed', duration: '2.1s' },
    ],
  },
];

