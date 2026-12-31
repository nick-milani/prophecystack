import { Prophecy, Workspace } from '../types/prophecy';

export const mockWorkspaces: Workspace[] = [
  {
    id: 'growth',
    name: 'Growth Ops',
    description: 'Daily revenue and retention prophecies',
    prophecyCount: 2,
  },
  {
    id: 'sales',
    name: 'Sales Ops',
    description: 'Quote → cash handoffs with Stripe Billing',
    prophecyCount: 1,
  },
  {
    id: 'support',
    name: 'Support Labs',
    description: 'Customer support + notifier experiments',
    prophecyCount: 0,
  },
];

export const mockProphecies: Prophecy[] = [
  {
    id: '1',
    name: 'Daily Stripe Revenue Prophet',
    description: 'Summaries revenue, writes to Notion, pings Slack.',
    workspace: 'Growth Ops',
    workspaceId: 'growth',
    status: 'active',
    tags: ['Stripe', 'Notion', 'Slack'],
    lastRun: new Date(Date.now() - 2 * 60 * 1000), // 2 min ago
    successRate: 98.5,
    createdAt: new Date('2024-01-15'),
    updatedAt: new Date(Date.now() - 2 * 60 * 1000),
  },
  {
    id: '2',
    name: 'Renewal Risk Watch',
    description: 'Combines Stripe + Customer.io churn signals.',
    workspace: 'Growth Ops',
    workspaceId: 'growth',
    status: 'active',
    tags: ['Stripe', 'Gemini'],
    lastRun: new Date(Date.now() - 1 * 60 * 60 * 1000), // 1 hour ago
    successRate: 100,
    createdAt: new Date('2024-02-01'),
    updatedAt: new Date(Date.now() - 1 * 60 * 60 * 1000),
  },
  {
    id: '3',
    name: 'Salesforce → Stripe Billing (Beta)',
    description: 'Provision subscriptions when quotes close.',
    workspace: 'Sales Ops',
    workspaceId: 'sales',
    status: 'draft',
    tags: ['Salesforce', 'Stripe Billing'],
    successRate: 0,
    createdAt: new Date('2024-03-10'),
    updatedAt: new Date('2024-03-10'),
  },
];

