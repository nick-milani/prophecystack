# Claude SDK Agent System

This directory contains the Claude SDK-based multi-agent system for prophecystack.

## Directory Structure

```
claude-sdk/
├── agents/                    # Agent definitions and prompts
│   ├── types.ts              # TypeScript types for all agents
│   ├── definitions.ts        # Agent definitions with model selection
│   └── prompts.ts            # System prompts for each agent
├── mcp-server/               # MCP tool server
│   ├── prpht-tools.ts        # Tool definitions (Zod schemas)
│   └── server.ts             # MCP server implementation
├── orchestrator/             # Main orchestration logic
│   └── claude-orchestrator.ts # Multi-agent orchestrator
├── index.ts                  # Main export file
└── README.md                 # This file
```

## Quick Links

- **API Endpoint**: [/src/app/api/agent/claude/route.ts](../../../app/api/agent/claude/route.ts)

## Key Files

### `agents/definitions.ts`

Defines all 7 specialized agents with their model selection:

```typescript
import { getAgentDefinition } from './definitions';

const coder = getAgentDefinition('coder');
// { type: 'coder', model: 'sonnet', temperature: 0.5, ... }
```

### `agents/prompts.ts`

Contains system prompts. Modify these to change agent behavior:

```typescript
import { buildAgentPrompt } from './prompts';

const prompt = buildAgentPrompt('coder', systemContext);
// Returns full prompt with context injected
```

### `mcp-server/prpht-tools.ts`

Defines all tools using Zod schemas:

```typescript
import { PRPHT_TOOLS, getToolByName } from './prpht-tools';

const tool = getToolByName('create_prophecy');
// { name: 'create_prophecy', description: '...', inputSchema: ZodObject }
```

### `mcp-server/server.ts`

MCP server that bridges Claude SDK to existing tool executor:

```typescript
import { createPrphtMCPServer } from './server';

const mcpServer = createPrphtMCPServer(executorContext);
const result = await mcpServer.callTool('create_prophecy', { name: 'Test' });
```

### `orchestrator/claude-orchestrator.ts`

Main orchestrator for multi-agent conversations:

```typescript
import { createClaudeOrchestrator } from './orchestrator/claude-orchestrator';

const orchestrator = createClaudeOrchestrator(apiKey, executorContext);
const state = orchestrator.createInitialState(...);
const result = await orchestrator.execute(state, userMessage);
```

## Usage Example

```typescript
import { createClaudeOrchestrator } from '@/lib/ai/claude-sdk';

// 1. Create orchestrator
const orchestrator = createClaudeOrchestrator(
  process.env.ANTHROPIC_API_KEY!,
  { userId, workspaceId, prophecyId }
);

// 2. Create conversation state
const state = orchestrator.createInitialState(
  conversationId,
  userId,
  workspaceId,
  {
    userName: 'Alice',
    workspaceName: 'My Workspace',
    workspaceId: workspace.id,
  }
);

// 3. Execute agent
const result = await orchestrator.execute(
  state,
  'Create a prophecy that syncs Stripe to Google Sheets'
);

// 4. Use results
console.log(result.response);     // AI response
console.log(result.agentType);    // 'architect'
console.log(result.toolResults);  // Array of tool results
```

## Agent Types

| Type | File | Model | Purpose |
|------|------|-------|---------|
| router | definitions.ts:11 | Sonnet | Routes to specialists |
| architect | definitions.ts:46 | Opus | Designs prophecies |
| integrator | definitions.ts:73 | Sonnet | Manages OAuth/APIs |
| coder | definitions.ts:99 | Sonnet | Writes code |
| reviewer | definitions.ts:126 | Opus | Reviews code |
| system_ops | definitions.ts:151 | Sonnet | Debugs errors |
| guide | definitions.ts:183 | Haiku | General help |

## Model Selection

- **Haiku** (`claude-3-5-haiku-20241022`): Fast, cheap - for simple tasks
- **Sonnet** (`claude-3-5-sonnet-20241022`): Balanced - for most tasks
- **Opus** (`claude-opus-4-20250514`): Powerful - for complex reasoning

Change model selection in `agents/definitions.ts`:

```typescript
export const CODER_AGENT: ClaudeAgentDefinition = {
  ...
  model: 'opus',  // Change from 'sonnet' to 'opus' for better quality
  ...
};
```

## Adding Tools

1. Define tool in `mcp-server/prpht-tools.ts`:

```typescript
export const myTool: MCPTool = {
  name: 'my_tool',
  description: 'What it does',
  inputSchema: z.object({
    param: z.string().describe('Parameter description'),
  }),
};

// Add to PRPHT_TOOLS array
export const PRPHT_TOOLS: MCPTool[] = [
  ...
  myTool,
];
```

2. Implement in `/src/lib/ai/tool-executor.ts`:

```typescript
case 'my_tool': {
  const { param } = args;
  // Implementation
  return { result: 'success' };
}
```

3. Add to agent tools in `agents/definitions.ts`:

```typescript
export const CODER_AGENT: ClaudeAgentDefinition = {
  ...
  tools: [
    ...
    'mcp__prpht__my_tool',
  ],
};
```

## Customizing Prompts

Edit `agents/prompts.ts` to change agent behavior:

```typescript
const AGENT_BASE_PROMPTS: Record<AgentType, string> = {
  coder: `You are the Coder agent for prophecystack.

  ## YOUR CUSTOM INSTRUCTIONS
  - Always add TypeScript types
  - Use modern ES6+ syntax
  - Include error handling
  ...
  `,
};
```

## Testing

```bash
# Run tests
npm test -- claude-sdk

# Test specific file
npm test -- claude-orchestrator.test.ts
```

## Debugging

Enable debug logging:

```typescript
// In orchestrator/claude-orchestrator.ts
console.log(`[${agentType}] Executing tool:`, toolCall);
console.log(`[Router] Routing decision:`, decision);
```

Check tool execution:

```typescript
// In mcp-server/server.ts
async callTool(name: string, args: Record<string, unknown>) {
  console.log(`[MCP] Tool: ${name}`, args);
  const result = await executeTool(name, args, this.executorContext);
  console.log(`[MCP] Result:`, result);
  return this.convertToMCPResponse(result);
}
```

## Cost Monitoring

Track token usage per agent type:

```typescript
// After orchestrator.execute()
console.log(`Agent: ${result.agentType}`);
console.log(`Model: ${getAgentDefinition(result.agentType).model}`);
// Estimate tokens (rough): ~1 token per 4 characters
console.log(`Estimated tokens: ${result.response.length / 4}`);
```

## Architecture Notes

### Why MCP?

The MCP (Model Context Protocol) server provides a clean abstraction between Claude SDK and our existing tool executor. This allows:

1. **Reuse** - Leverage existing tool implementations
2. **Flexibility** - Easy to swap out tool backends
3. **Standards** - MCP is an emerging standard for AI tool integration

### Why Multiple Agents?

Specialized agents outperform general-purpose agents:

- **Better prompts** - Each agent has focused instructions
- **Right tool access** - Agents only see relevant tools
- **Model optimization** - Use expensive Opus only where needed
- **Debugging** - Clear agent boundaries for troubleshooting

### State Management

Conversation state tracks:
- Message history
- Current agent
- Previous agents (for handoffs)
- System context (prophecy, step, error info)
- Completed tasks
- Errors

This enables:
- Seamless agent handoffs (Architect → Coder → Reviewer)
- Context preservation across messages
- Error recovery

## Performance Tips

1. **Limit message history** - Only send last 20 messages to Claude
2. **Use Haiku when possible** - 10x cheaper than Opus
3. **Cache system prompts** - Use Anthropic's prompt caching
4. **Batch tool calls** - Reduce API round trips
5. **Async execution** - Don't block on non-critical operations

## Troubleshooting

### "Agent not found"

→ Check agent type is valid in `agents/types.ts`

### "Tool not found"

→ Verify tool name matches in `mcp-server/prpht-tools.ts` and has `mcp__prpht__` prefix in definitions

### "Model not supported"

→ Check model name in `orchestrator/claude-orchestrator.ts:21` (MODEL_MAP)

### Slow responses

→ Check which model is being used. Opus takes 3-5s, Sonnet 2-3s, Haiku 1-2s.

## Contributing

When making changes:

1. Update types in `agents/types.ts` first
2. Update implementation files
3. Add tests
4. Update this README if adding new concepts

## Support

- Check [Anthropic Docs](https://docs.anthropic.com/) for Claude API details
- File issues in the repo for bugs
