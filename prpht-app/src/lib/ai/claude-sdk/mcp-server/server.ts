/**
 * MCP Server Implementation for prophecystack Tools
 * Bridges Claude SDK agents with existing tool executor
 */

import { PRPHT_TOOLS, zodToJsonSchema } from './prpht-tools';
import { executeTool, ToolExecutorContext } from '../../tool-executor';

/**
 * MCP Tool Response
 */
export interface MCPToolResponse {
  content: Array<{
    type: 'text' | 'image' | 'resource';
    text?: string;
    data?: string;
    mimeType?: string;
  }>;
  isError?: boolean;
}

/**
 * MCP Server for prophecystack tools
 */
export class PrphtMCPServer {
  private executorContext: ToolExecutorContext;

  constructor(executorContext: ToolExecutorContext) {
    this.executorContext = executorContext;
  }

  /**
   * Get list of available tools for Claude API
   */
  listTools() {
    return PRPHT_TOOLS.map(tool => ({
      name: tool.name,
      description: tool.description,
      input_schema: zodToJsonSchema(tool.inputSchema),
    }));
  }

  /**
   * Execute a tool call from Claude SDK
   */
  async callTool(name: string, args: Record<string, unknown>): Promise<MCPToolResponse> {
    try {
      // Call existing tool executor
      const result = await executeTool(name, args, this.executorContext);

      // Convert tool executor result to MCP format
      return this.convertToMCPResponse(result);
    } catch (error: any) {
      console.error(`[MCP Server] Error executing tool ${name}:`, error);

      return {
        content: [
          {
            type: 'text',
            text: `Error executing ${name}: ${error.message || 'Unknown error'}`,
          },
        ],
        isError: true,
      };
    }
  }

  /**
   * Convert tool executor result to MCP response format
   */
  private convertToMCPResponse(result: any): MCPToolResponse {
    // If result has error field, it's an error
    if (result.error) {
      return {
        content: [
          {
            type: 'text',
            text: result.error,
          },
        ],
        isError: true,
      };
    }

    // Format success result
    let text: string;

    if (typeof result.result === 'string') {
      text = result.result;
    } else if (typeof result.result === 'object') {
      // Pretty print JSON result
      text = JSON.stringify(result.result, null, 2);
    } else {
      text = String(result.result);
    }

    // Add action metadata if present
    if (result.action === 'oauth_required' && result.oauthUrl) {
      text += `\n\n**Action Required:** [${result.buttonText || 'Connect Integration'}](${result.oauthUrl})`;
    } else if (result.action === 'credential_setup' && result.setupUrl) {
      text += `\n\n**Setup Required:** [${result.buttonText || 'Configure Credentials'}](${result.setupUrl})`;
    }

    return {
      content: [
        {
          type: 'text',
          text,
        },
      ],
      isError: false,
    };
  }

  /**
   * Get server info
   */
  getServerInfo() {
    return {
      name: 'prpht',
      version: '1.0.0',
      description: 'prophecystack platform tools for prophecy and integration management',
      capabilities: {
        tools: true,
        resources: false,
        prompts: false,
      },
    };
  }
}

/**
 * Create MCP server instance
 */
export function createPrphtMCPServer(context: ToolExecutorContext): PrphtMCPServer {
  return new PrphtMCPServer(context);
}

/**
 * Tool name formatter for Claude SDK
 * Claude SDK expects MCP tools to be prefixed with "mcp__servername__toolname"
 */
export function formatMCPToolName(toolName: string): string {
  return `mcp__prpht__${toolName}`;
}

/**
 * Parse MCP tool name back to original tool name
 */
export function parseMCPToolName(mcpToolName: string): string {
  const prefix = 'mcp__prpht__';
  if (mcpToolName.startsWith(prefix)) {
    return mcpToolName.substring(prefix.length);
  }
  return mcpToolName;
}

/**
 * Convert all tools to Claude API format with proper naming
 */
export function getMCPFormattedTools() {
  return PRPHT_TOOLS.map(tool => ({
    name: formatMCPToolName(tool.name),
    description: tool.description,
    input_schema: zodToJsonSchema(tool.inputSchema),
  }));
}
