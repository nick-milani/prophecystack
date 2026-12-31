# Template System Architecture

## Overview

The template system uses a **schema-driven approach** that scales to 1000s of templates without hardcoding. Templates are defined declaratively using:

1. **Step Registry IDs** - References to reusable step types (auto-generates prompts)
2. **Metadata** - Name, description, category, icons
3. **Workflow Composition** - Which steps in what order
4. **Custom Prompts** - Only when needed (most prompts auto-generated from step schemas)

## Adding a New Template

### Step 1: Define Template Schema

Add to `template-schema.ts`:

```typescript
{
  metadata: {
    templateId: 'my-new-template',
    name: 'My New Template',
    description: 'What it does in one sentence',
    category: 'daily', // or 'social', 'money', 'entertainment', 'petty', 'career', 'dating'
    icon: '✨',
    sfSymbol: 'sparkles',
    viralAngle: 'Why people will share this',
    isWorldwide: true,
  },
  schedule: {
    triggerType: 'schedule', // or 'manual', 'webhook'
    scheduleDefault: '0 9 * * *', // Cron expression
  },
  steps: [
    {
      stepId: 'get_weather', // From STEP_REGISTRY
      // Prompts auto-generated from step schema
    },
    {
      stepId: 'ai_generate',
      config: {
        // ⚠️ CRITICAL: For ai_generate steps, you MUST provide a prompt in config.prompt
        // This prompt will be sent directly to the AI. Use {{variable}} syntax for user inputs.
        prompt: 'Generate something based on {{weather_data}}',
      },
    },
    {
      stepId: 'notify',
    },
  ],
  // Only add custom prompts if not in step registry
  customPrompts: [
    {
      key: 'custom_field',
      label: 'Custom Field',
      type: 'select',
      options: ['Option 1', 'Option 2'],
      required: true,
    },
  ],
}
```

### Step 2: Available Step Types

Check `src/lib/engine/step-registry.ts` for available step IDs:

- **Data**: `get_stock_price`, `get_weather`, `fetch_api`, `scrape_twitter`
- **AI**: `ai_generate`, `ai_process`, `ai_summarize`, `ai_analysis`, `ai_outfit`
- **Logic**: `check_condition`, `check_birthdays`, `generate_message`
- **Notify**: `notify`, `send_email`, `send_sms`
- **Processing**: `aggregate_spending`, `ai_commentary`

#### ⚠️ IMPORTANT: AI Step Configuration

**For `ai_generate` steps, you MUST provide `config.prompt`:**

```typescript
{
  stepId: 'ai_generate',
  config: {
    // REQUIRED: This prompt is sent directly to the AI
    // Use {{variable}} syntax to inject user-provided values
    prompt: 'Generate a {{believability}} excuse to get out of: {{event}}. Make it creative!',
  },
}
```

**Why this matters:**
- Without `config.prompt`, the step will fall back to a generic "Process data" intent
- The AI won't know what to generate, resulting in generic/unhelpful responses
- Template variables like `{{event}}` are automatically substituted with user values
- The prompt should be specific and clear about what the AI should generate

**Examples:**
- ✅ Good: `prompt: 'Generate a {{believability}} excuse to get out of: {{event}}. Make it creative!'`
- ✅ Good: `prompt: 'Generate an inspiring and unique motivational quote about {{focus_area}}. Make it memorable and shareable.'`
- ❌ Bad: Missing `config.prompt` entirely (will use generic intent)
- ❌ Bad: `config.intent: 'Generate excuse'` (wrong key - use `prompt` not `intent`)

### Step 3: How It Works

1. **Schema → Template Conversion**: `schemaToTemplate()` automatically:
   - Generates prompts from step registry schemas
   - Maps step inputs to template prompts
   - Builds workflow JSON structure
   - Handles step type mapping

2. **Step Generator**: Converts template steps to executable code using `step-generator.ts`

3. **No Hardcoding**: All prompts, configs, and workflows are generated from schemas

## Benefits

✅ **Scalable**: Add 1000s of templates by just adding schema definitions  
✅ **DRY**: Prompts auto-generated from step schemas (no duplication)  
✅ **Type-Safe**: TypeScript ensures correct structure  
✅ **Maintainable**: Change step schema once, all templates update  
✅ **Flexible**: Can override any step config or add custom prompts when needed

## Migration from Hardcoded Templates

Old hardcoded templates in `seed-templates.ts` are now converted to schemas. To migrate:

1. Identify the steps used
2. Map to step registry IDs
3. Define schema with metadata + steps
4. Remove hardcoded version

The system automatically handles prompt generation, workflow building, and code generation.
