/**
 * Poller
 * 
 * Generic polling executor that works with any PollingAdapter.
 * Handles cursor management, batching, and error handling.
 */

import { CursorStore } from './cursor-store';
import type {
  PollingAdapter,
  PollerConfig,
  PollExecutionResult,
  CursorState,
} from './types';

export class Poller<T = unknown> {
  private adapter: PollingAdapter<T>;
  private config: PollerConfig;

  constructor(adapter: PollingAdapter<T>, config: PollerConfig) {
    this.adapter = adapter;
    this.config = {
      batchSize: 100,
      maxItemsPerPoll: 1000,
      ...config,
    };
  }

  /**
   * Execute a single poll cycle
   * Returns items fetched and updates cursor state
   */
  async execute(params: {
    workspaceId: string;
    integrationAccountId: string;
    environmentId: string;
    accessToken: string;
  }): Promise<PollExecutionResult<T>> {
    const startTime = Date.now();
    const { workspaceId, integrationAccountId, environmentId, accessToken } = params;

    // Get or create cursor state
    const cursor = await CursorStore.getOrCreate({
      workspaceId,
      integrationAccountId,
      environmentId,
      config: {
        ...this.config,
        initialCursor: this.config.initialCursor || this.adapter.getInitialCursor(),
      },
    });

    const allItems: T[] = [];
    let currentCursor = cursor.cursorValue || null;
    let hasMore = true;
    let totalProcessed = 0;

    try {
      // Poll in batches until we hit the limit or no more items
      while (hasMore && totalProcessed < (this.config.maxItemsPerPoll || 1000)) {
        const result = await this.adapter.poll({
          accessToken,
          cursor: currentCursor,
          batchSize: this.config.batchSize || 100,
          metadata: this.config.metadata,
        });

        allItems.push(...result.items);
        totalProcessed += result.items.length;
        currentCursor = result.nextCursor;
        hasMore = result.hasMore && !!result.nextCursor;

        // Update cursor after each batch for incremental progress
        if (result.nextCursor) {
          await CursorStore.updateSuccess({
            cursorId: cursor.id,
            newCursor: result.nextCursor,
            itemsProcessed: result.items.length,
            metadata: result.metadata,
          });
        }

        // If no items returned, we're done
        if (result.items.length === 0) {
          break;
        }
      }

      // Final cursor update
      if (currentCursor && currentCursor !== cursor.cursorValue) {
        await CursorStore.updateSuccess({
          cursorId: cursor.id,
          newCursor: currentCursor,
          itemsProcessed: 0, // Already counted in batch updates
        });
      }

      return {
        success: true,
        itemsProcessed: totalProcessed,
        items: allItems,
        newCursor: currentCursor,
        hasMore,
        durationMs: Date.now() - startTime,
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);

      await CursorStore.updateError({
        cursorId: cursor.id,
        error: errorMessage,
      });

      return {
        success: false,
        itemsProcessed: totalProcessed,
        items: allItems,
        newCursor: currentCursor,
        hasMore: false,
        error: errorMessage,
        durationMs: Date.now() - startTime,
      };
    }
  }

  /**
   * Reset the cursor to start from the beginning
   */
  async reset(params: {
    workspaceId: string;
    integrationAccountId: string;
    environmentId: string;
  }): Promise<void> {
    const cursor = await CursorStore.getOrCreate({
      ...params,
      config: this.config,
    });

    await CursorStore.reset({
      cursorId: cursor.id,
      newCursor: this.adapter.getInitialCursor(),
    });
  }

  /**
   * Get current cursor state
   */
  async getState(params: {
    workspaceId: string;
    integrationAccountId: string;
    environmentId: string;
  }): Promise<CursorState> {
    return CursorStore.getOrCreate({
      ...params,
      config: this.config,
    });
  }
}

/**
 * Factory function to create a poller for a specific adapter
 */
export function createPoller<T>(
  adapter: PollingAdapter<T>,
  config: PollerConfig
): Poller<T> {
  return new Poller(adapter, config);
}
