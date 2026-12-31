/**
 * Cursor Store
 * 
 * Manages polling cursor state in the database.
 * Provides methods to get, create, update, and track cursor progress.
 */

import { prisma } from '@/lib/db/prisma';
import type { CursorState, CursorType, PollerConfig } from './types';

export class CursorStore {
  /**
   * Get or create a cursor for a specific resource
   */
  static async getOrCreate(params: {
    workspaceId: string;
    integrationAccountId: string;
    environmentId: string;
    config: PollerConfig;
  }): Promise<CursorState> {
    const { workspaceId, integrationAccountId, environmentId, config } = params;

    const existing = await prisma.pollingCursor.findUnique({
      where: {
        integrationAccountId_environmentId_resource: {
          integrationAccountId,
          environmentId,
          resource: config.resource,
        },
      },
    });

    if (existing) {
      return {
        id: existing.id,
        workspaceId: existing.workspaceId,
        integrationAccountId: existing.integrationAccountId,
        environmentId: existing.environmentId,
        resource: existing.resource,
        cursorValue: existing.cursorValue,
        cursorType: existing.cursorType as CursorType,
        metadata: existing.metadata as Record<string, unknown> | undefined,
        lastPolledAt: existing.lastPolledAt,
        lastSuccessAt: existing.lastSuccessAt,
        lastErrorAt: existing.lastErrorAt,
        lastError: existing.lastError,
        pollCount: existing.pollCount,
        itemsProcessed: existing.itemsProcessed,
      };
    }

    // Create new cursor
    const created = await prisma.pollingCursor.create({
      data: {
        workspaceId,
        integrationAccountId,
        environmentId,
        resource: config.resource,
        cursorValue: config.initialCursor || '',
        cursorType: config.cursorType,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        metadata: (config.metadata || {}) as any,
        lastPolledAt: new Date(),
        pollCount: 0,
        itemsProcessed: 0,
      },
    });

    return {
      id: created.id,
      workspaceId: created.workspaceId,
      integrationAccountId: created.integrationAccountId,
      environmentId: created.environmentId,
      resource: created.resource,
      cursorValue: created.cursorValue,
      cursorType: created.cursorType as CursorType,
      metadata: created.metadata as Record<string, unknown> | undefined,
      lastPolledAt: created.lastPolledAt,
      lastSuccessAt: created.lastSuccessAt,
      lastErrorAt: created.lastErrorAt,
      lastError: created.lastError,
      pollCount: created.pollCount,
      itemsProcessed: created.itemsProcessed,
    };
  }

  /**
   * Update cursor after successful poll
   */
  static async updateSuccess(params: {
    cursorId: string;
    newCursor: string;
    itemsProcessed: number;
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const { cursorId, newCursor, itemsProcessed, metadata } = params;

    await prisma.pollingCursor.update({
      where: { id: cursorId },
      data: {
        cursorValue: newCursor,
        lastPolledAt: new Date(),
        lastSuccessAt: new Date(),
        lastError: null,
        lastErrorAt: null,
        pollCount: { increment: 1 },
        itemsProcessed: { increment: itemsProcessed },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        ...(metadata && { metadata: metadata as any }),
      },
    });
  }

  /**
   * Update cursor after failed poll
   */
  static async updateError(params: {
    cursorId: string;
    error: string;
  }): Promise<void> {
    const { cursorId, error } = params;

    await prisma.pollingCursor.update({
      where: { id: cursorId },
      data: {
        lastPolledAt: new Date(),
        lastErrorAt: new Date(),
        lastError: error,
        pollCount: { increment: 1 },
      },
    });
  }

  /**
   * Reset cursor to initial state
   */
  static async reset(params: {
    cursorId: string;
    newCursor?: string;
  }): Promise<void> {
    const { cursorId, newCursor } = params;

    await prisma.pollingCursor.update({
      where: { id: cursorId },
      data: {
        cursorValue: newCursor || '',
        lastError: null,
        lastErrorAt: null,
        itemsProcessed: 0,
      },
    });
  }

  /**
   * Get all cursors for a workspace
   */
  static async getByWorkspace(workspaceId: string): Promise<CursorState[]> {
    const cursors = await prisma.pollingCursor.findMany({
      where: { workspaceId },
      orderBy: { lastPolledAt: 'desc' },
    });

    return cursors.map((c) => ({
      id: c.id,
      workspaceId: c.workspaceId,
      integrationAccountId: c.integrationAccountId,
      environmentId: c.environmentId,
      resource: c.resource,
      cursorValue: c.cursorValue,
      cursorType: c.cursorType as CursorType,
      metadata: c.metadata as Record<string, unknown> | undefined,
      lastPolledAt: c.lastPolledAt,
      lastSuccessAt: c.lastSuccessAt,
      lastErrorAt: c.lastErrorAt,
      lastError: c.lastError,
      pollCount: c.pollCount,
      itemsProcessed: c.itemsProcessed,
    }));
  }

  /**
   * Delete a cursor
   */
  static async delete(cursorId: string): Promise<void> {
    await prisma.pollingCursor.delete({
      where: { id: cursorId },
    });
  }

  /**
   * Get cursors that need polling (based on last poll time and interval)
   */
  static async getDueForPolling(params: {
    minIntervalMs: number;
  }): Promise<CursorState[]> {
    const { minIntervalMs } = params;
    const threshold = new Date(Date.now() - minIntervalMs);

    const cursors = await prisma.pollingCursor.findMany({
      where: {
        lastPolledAt: { lt: threshold },
      },
      orderBy: { lastPolledAt: 'asc' },
    });

    return cursors.map((c) => ({
      id: c.id,
      workspaceId: c.workspaceId,
      integrationAccountId: c.integrationAccountId,
      environmentId: c.environmentId,
      resource: c.resource,
      cursorValue: c.cursorValue,
      cursorType: c.cursorType as CursorType,
      metadata: c.metadata as Record<string, unknown> | undefined,
      lastPolledAt: c.lastPolledAt,
      lastSuccessAt: c.lastSuccessAt,
      lastErrorAt: c.lastErrorAt,
      lastError: c.lastError,
      pollCount: c.pollCount,
      itemsProcessed: c.itemsProcessed,
    }));
  }
}
