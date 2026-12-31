/**
 * Polling System Types
 */

export type CursorType = 'id' | 'timestamp' | 'offset' | 'token';

export interface CursorState {
  id: string;
  workspaceId: string;
  integrationAccountId: string;
  environmentId: string;
  resource: string;
  cursorValue: string;
  cursorType: CursorType;
  metadata?: Record<string, unknown>;
  lastPolledAt: Date;
  lastSuccessAt: Date | null;
  lastErrorAt: Date | null;
  lastError: string | null;
  pollCount: number;
  itemsProcessed: number;
}

export interface PollResult<T = unknown> {
  items: T[];
  nextCursor: string | null;
  hasMore: boolean;
  metadata?: Record<string, unknown>;
}

export interface PollerConfig {
  resource: string;
  cursorType: CursorType;
  initialCursor?: string;
  batchSize?: number;
  maxItemsPerPoll?: number;
  metadata?: Record<string, unknown>;
}

/**
 * Adapter interface for polling different data sources
 * Implement this for each integration provider
 */
export interface PollingAdapter<T = unknown> {
  /**
   * Provider name (e.g., 'hubspot', 'stripe', 'salesforce')
   */
  provider: string;

  /**
   * Fetch a batch of items starting from the given cursor
   */
  poll(params: {
    accessToken: string;
    cursor: string | null;
    batchSize: number;
    metadata?: Record<string, unknown>;
  }): Promise<PollResult<T>>;

  /**
   * Get the default initial cursor for this resource
   */
  getInitialCursor(): string;

  /**
   * Extract the cursor value from an item (for id-based cursors)
   */
  extractCursor?(item: T): string;
}

export interface PollExecutionResult<T = unknown> {
  success: boolean;
  itemsProcessed: number;
  items: T[];
  newCursor: string | null;
  hasMore: boolean;
  error?: string;
  durationMs: number;
}
