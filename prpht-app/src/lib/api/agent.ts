import { apiRequest } from './client';

export interface AgentMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp?: Date | string;
}

export interface AgentChatRequest {
  message: string;
  stream?: boolean;
  context?: {
    currentView?: 'dashboard' | 'builder' | 'integrations' | 'agent_chat';
    workspaceId?: string;
    prophecyName?: string;
    prophecyId?: string;
    recentContext?: string;
    contextType?: string;
  };
}

export interface AgentChatResponse {
  content: string;
  agentType?: string; // Which agent handled the request (e.g., 'architect', 'coder')
  toolCalls?: Array<{
    name: string;
    arguments: any;
  }>;
  toolResults?: Array<{
    success: boolean;
    result?: any;
    error?: string;
  }>;
  suggestedActions?: Array<{
    type: 'link' | 'button';
    label: string;
    action: string;
    data?: any;
  }>;
}

export async function chatWithAgent(
  request: AgentChatRequest,
  options?: { signal?: AbortSignal }
): Promise<AgentChatResponse> {
  // Use Claude SDK endpoint instead of Gemini
  return apiRequest<AgentChatResponse>('/api/agent/claude', {
    method: 'POST',
    body: JSON.stringify(request),
    signal: options?.signal,
  });
}

/**
 * Stream agent chat with real-time progress updates
 */
export async function streamAgentChat(
  request: AgentChatRequest,
  onEvent: (event: {
    type: 'thinking' | 'tool_call' | 'tool_result' | 'agent_response' | 'done' | 'error';
    data?: any;
  }) => void,
  options?: { signal?: AbortSignal }
): Promise<void> {
  // In browser, use current origin; on server, use canonical URL
  const baseUrl = typeof window !== 'undefined' ? window.location.origin : (process.env.NEXT_PUBLIC_APP_URL || 'https://prophecystack.ai');
  const url = `${baseUrl}/api/agent/claude`;
  
  // Get auth headers (from cookies for session auth)
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ ...request, stream: true }),
    credentials: 'include', // Include cookies for session auth
    signal: options?.signal,
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(error.error || 'Failed to stream agent chat');
  }

  if (!response.body) {
    throw new Error('No response body');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n\n');
      buffer = lines.pop() || ''; // Keep incomplete line in buffer

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          try {
            const event = JSON.parse(line.slice(6));
            onEvent(event);
          } catch (e) {
            console.error('Failed to parse SSE event:', e, line);
          }
        }
      }
    }

    // Process remaining buffer
    if (buffer.startsWith('data: ')) {
      try {
        const event = JSON.parse(buffer.slice(6));
        onEvent(event);
      } catch (e) {
        console.error('Failed to parse final SSE event:', e);
      }
    }
  } finally {
    reader.releaseLock();
  }
}

