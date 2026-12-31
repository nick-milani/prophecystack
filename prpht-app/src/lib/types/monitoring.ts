export interface ProphecyRun {
  id: string;
  prophecyId: string;
  prophecyName: string;
  environmentId?: string;
  environmentName?: string;
  workspaceId?: string;
  workspaceName?: string;
  status: 'success' | 'failed' | 'running';
  duration: string;
  timestamp: Date;
  error?: string;
  steps?: {
    name: string;
    status: 'success' | 'failed' | 'running';
    duration: string;
  }[];
}

