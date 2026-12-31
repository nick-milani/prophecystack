import { NextRequest, NextResponse } from 'next/server';
import { authenticateRequest } from '@/lib/auth-api-key';
import { prisma } from '@/lib/db/prisma';

// TemplatePrompt type for AI-generated templates
interface TemplatePrompt {
  id: string;
  type: string;
  label: string;
  placeholder?: string;
  required?: boolean;
  defaultValue?: string;
  options?: { value: string; label: string }[];
  dataType?: string;
  showIf?: { promptId: string; contains: string };
  // AI tone fields
  toneOptions?: Array<{ value: string; label: string; emoji: string }>;
  allowExamples?: boolean;
  examplesPlaceholder?: string;
  // Data source fields
  dataSourceOptions?: DataSourceOption[];
}

interface DataSourceOption {
  id: string;
  type: 'integration' | 'manual' | 'device' | 'url' | 'file';
  label: string;
  description?: string;
  icon: string;
  requiresSetup: boolean;
  integrationId?: string;
  oauthProvider?: string;
  manualEntryConfig?: {
    fields: { id: string; label: string; type: string; placeholder?: string }[];
    allowMultiple: boolean;
    itemLabel: string;
  };
  isConnected?: boolean;
}

/**
 * Build data source options for a given data type by querying the IntegrationProvider table.
 * Also includes common non-integration options (manual entry, device, etc.)
 */
async function getDataSourceOptions(dataType: string, connectedProviders: string[]): Promise<DataSourceOption[]> {
  const options: DataSourceOption[] = [];
  
  // Always add manual entry option first (easiest, no setup)
  const manualConfig = getManualEntryConfig(dataType);
  if (manualConfig) {
    options.push({
      id: 'manual',
      type: 'manual',
      label: 'Enter Manually',
      description: manualConfig.description,
      icon: '✏️',
      requiresSetup: false,
      manualEntryConfig: manualConfig.config,
    });
  }
  
  // Add device options for certain data types
  const deviceOptions = getDeviceOptions(dataType);
  options.push(...deviceOptions);
  
  // Add URL/file options for certain data types
  const urlFileOptions = getUrlFileOptions(dataType);
  options.push(...urlFileOptions);
  
  // Query database for integration providers that support this data type
  const integrationProviders = await prisma.integrationProvider.findMany({
    where: {
      isActive: true,
      dataTypes: { has: dataType },
    },
    orderBy: [
      { verifiedAt: 'desc' }, // Verified first
      { totalSuccessfulRuns: 'desc' }, // Then by usage
    ],
  });
  
  // Add integration options
  for (const provider of integrationProviders) {
    const isConnected = connectedProviders.includes(provider.slug.toLowerCase());
    
    options.push({
      id: provider.slug,
      type: 'integration',
      label: provider.name,
      description: isConnected ? 'Connected ✓' : provider.description || `Sign in with ${provider.name}`,
      icon: provider.icon || '🔌',
      requiresSetup: !isConnected,
      integrationId: provider.slug,
      oauthProvider: provider.connectionMethod === 'oauth' ? provider.slug : undefined,
      isConnected,
    });
  }
  
  return options;
}

/**
 * Get manual entry configuration for different data types
 */
function getManualEntryConfig(dataType: string): { description: string; config: DataSourceOption['manualEntryConfig'] } | null {
  const configs: Record<string, { description: string; config: NonNullable<DataSourceOption['manualEntryConfig']> }> = {
    birthdays: {
      description: 'Add birthdays yourself (easiest!)',
      config: {
        fields: [
          { id: 'name', label: 'Name', type: 'text', placeholder: 'e.g. Mom' },
          { id: 'birthday', label: 'Birthday', type: 'date', placeholder: 'MM/DD' },
        ],
        allowMultiple: true,
        itemLabel: 'birthday',
      },
    },
    contacts: {
      description: 'Add contacts yourself',
      config: {
        fields: [
          { id: 'name', label: 'Name', type: 'text' },
          { id: 'phone', label: 'Phone', type: 'phone' },
          { id: 'email', label: 'Email', type: 'email' },
        ],
        allowMultiple: true,
        itemLabel: 'contact',
      },
    },
    transactions: {
      description: 'Track spending yourself',
      config: {
        fields: [
          { id: 'description', label: 'Description', type: 'text' },
          { id: 'amount', label: 'Amount', type: 'text', placeholder: '$0.00' },
          { id: 'category', label: 'Category', type: 'text' },
        ],
        allowMultiple: true,
        itemLabel: 'transaction',
      },
    },
    weather: {
      description: 'Specify a city manually',
      config: {
        fields: [{ id: 'city', label: 'City', type: 'city', placeholder: 'e.g. San Francisco, CA' }],
        allowMultiple: false,
        itemLabel: 'location',
      },
    },
    emails: {
      description: 'Provide an email address',
      config: {
        fields: [{ id: 'email', label: 'Email', type: 'email' }],
        allowMultiple: false,
        itemLabel: 'email',
      },
    },
  };
  
  return configs[dataType] || null;
}

/**
 * Get device options for data types that can use device data
 */
function getDeviceOptions(dataType: string): DataSourceOption[] {
  const options: DataSourceOption[] = [];
  
  if (dataType === 'birthdays' || dataType === 'contacts') {
    options.push({
      id: 'apple-contacts',
      type: 'device',
      label: 'iPhone Contacts',
      description: 'Use contacts from your phone',
      icon: '📱',
      requiresSetup: false,
    });
  }
  
  if (dataType === 'calendar_events') {
    options.push({
      id: 'apple-calendar',
      type: 'device',
      label: 'iPhone Calendar',
      description: 'Use device calendar',
      icon: '📱',
      requiresSetup: false,
    });
  }
  
  if (dataType === 'weather') {
    options.unshift({
      id: 'location-auto',
      type: 'device',
      label: 'Use My Location',
      description: 'Automatically detect location',
      icon: '📍',
      requiresSetup: false,
    });
  }
  
  return options;
}

/**
 * Get URL/file options for data types that support them
 */
function getUrlFileOptions(dataType: string): DataSourceOption[] {
  const options: DataSourceOption[] = [];
  
  if (dataType === 'transactions') {
    options.push({
      id: 'csv',
      type: 'file',
      label: 'Upload CSV',
      description: 'Import from spreadsheet',
      icon: '📄',
      requiresSetup: false,
    });
  }
  
  if (dataType === 'social_posts') {
    options.push({
      id: 'rss',
      type: 'url',
      label: 'RSS Feed',
      description: 'Enter an RSS feed URL (no setup needed)',
      icon: '📰',
      requiresSetup: false,
    });
  }
  
  return options;
}

/**
 * GET /api/mobile/templates/:id
 * 
 * Returns template detail including prompts for the smart prompt flow.
 * All templates are AI-generated and stored in the database.
 * Data source options are built dynamically from the IntegrationProvider table.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> | { id: string } }
) {
  try {
    const auth = await authenticateRequest(req);
    if (!auth.authenticated || !auth.userId) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: 401 });
    }

    const resolvedParams = await Promise.resolve(params);
    const templateId = resolvedParams.id;

    // Get template from database (all templates are now AI-generated)
    const template = await prisma.dynamicTemplate.findUnique({
      where: { templateId },
    });
    
    if (!template) {
      return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    }

    // Parse prompts and workflow from JSON
    const prompts = template.promptsJson as unknown as TemplatePrompt[];
    const workflow = template.workflowJson as unknown as { scheduleDefault?: string };

    // Get user's connected integrations to mark which data sources are ready
    let connectedProviders: string[] = [];
    const membership = await prisma.workspaceMembership.findFirst({
      where: { userId: auth.userId },
    });
    
    if (membership) {
      const integrations = await prisma.integrationAccount.findMany({
        where: { workspaceId: membership.workspaceId },
        include: {
          credentials: {
            where: { status: 'active' },
            select: { id: true },
          },
        },
      });
      
      connectedProviders = integrations
        .filter(i => i.credentials.length > 0)
        .map(i => i.provider.toLowerCase());
    }

    // Transform prompts: convert 'key' to 'id' and expand data source options
    const expandedPrompts = await Promise.all(
      prompts.map(async (prompt: any, index: number) => {
        // Convert 'key' to 'id' if present (for backward compatibility)
        // Prompts in database use 'key', but API should return 'id'
        const promptId = prompt.id || prompt.key;
        if (!promptId) {
          console.error(`[Template API] Prompt at index ${index} missing both id and key:`, JSON.stringify(prompt, null, 2));
          // Generate a fallback ID to prevent complete failure
          const fallbackId = `prompt_${index}_${prompt.type || 'unknown'}`;
          console.warn(`[Template API] Using fallback ID: ${fallbackId}`);
          prompt.id = fallbackId;
        }
        
        const transformedPrompt: TemplatePrompt = {
          id: promptId || prompt.id,
          type: prompt.type,
          label: prompt.label,
          placeholder: prompt.placeholder,
          required: prompt.required ?? false,
          defaultValue: prompt.defaultValue,
          options: prompt.options?.map((opt: any) => {
            // Handle both string options and {value, label} objects
            if (typeof opt === 'string') {
              return { value: opt, label: opt };
            }
            return { value: opt.value || opt, label: opt.label || opt.value || opt };
          }),
          dataType: prompt.dataType,
          showIf: prompt.showIf,
          // AI tone fields
          toneOptions: prompt.toneOptions,
          allowExamples: prompt.allowExamples,
          examplesPlaceholder: prompt.examplesPlaceholder,
        };
        
        // Expand data source options for data_source type prompts
        if (prompt.type === 'data_source' && prompt.dataType) {
          const options = await getDataSourceOptions(prompt.dataType, connectedProviders);
          transformedPrompt.dataSourceOptions = options;
        }
        
        return transformedPrompt;
      })
    );

    // Return template with prompts (but not internal workflow details)
    return NextResponse.json({
      id: template.templateId,
      name: template.name,
      description: template.description,
      category: template.category,
      icon: template.icon,
      sfSymbol: template.sfSymbol,
      viralAngle: template.viralAngle,
      prompts: expandedPrompts,
      scheduleDefault: workflow?.scheduleDefault,
      generatedByAi: template.generatedByAi,
    });
  } catch (error) {
    console.error('Error fetching template:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
