export interface Prophecy {
  id: string;
  name: string;
  description: string;
  workspace: string;
  workspaceId: string;
  status: 'active' | 'draft' | 'paused' | 'failed' | 'error';
  outputStyle?: 'text' | 'carousel' | 'list' | 'cards' | 'grid' | 'stats' | 'summary';
  outputMapping?: any; // OutputMapping type
  tags: string[];
  lastRun?: Date;
  successRate?: number;
  createdAt: Date;
  updatedAt: Date;
  isFromTemplate?: boolean;
  templateId?: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  description: string;
  prophecyCount: number;
}

