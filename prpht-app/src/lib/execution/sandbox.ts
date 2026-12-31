/**
 * Code Execution Sandbox
 * 
 * Provides a safe environment for executing user-defined prophecy steps.
 * Uses Node.js vm module for basic sandboxing.
 * 
 * Security notes:
 * - For production, consider using isolated-vm or Docker containers
 * - Current implementation is suitable for trusted code (internal users)
 */

import { prisma } from '@/lib/db/prisma';
import { decryptCredential } from '@/lib/crypto';
import { Resend } from 'resend';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { put } from '@vercel/blob';
import { executeComputerUseStep } from './computer-use';

// Resend instance for sending emails
let resendInstance: Resend | null = null;

function getResendClient(): Resend | null {
  if (!process.env.RESEND_API_KEY) {
    return null;
  }
  if (!resendInstance) {
    resendInstance = new Resend(process.env.RESEND_API_KEY);
  }
  return resendInstance;
}

// Reserved variable names - these are injected into the execution context
// User code CANNOT declare variables with these names
const RESERVED_CONTEXT_NAMES = new Set([
  'console', 'prpht', 'steps', 'getStepData', 'trigger', 'input', 'data', 'event',
  'integrations', 'getCredential', 'getToken', 'sendEmail', 'callAI', 'generateImage', 'jumpTo',
  'fetch', 'JSON', 'Date', 'Math', 'String', 'Number', 'Array', 'Object', 'Boolean',
  'Promise', 'setTimeout', 'env', 'isTestRun', 'currentIteration', 'context'
]);

/**
 * Check for duplicate variable declarations and reserved name conflicts in code
 * This catches common AI-generated errors like using 'const data' which conflicts
 * with the injected context variables
 */
function checkForDuplicateVariables(code: string): { 
  hasDuplicates: boolean; 
  duplicates: Array<{ name: string; count: number }>;
  reservedConflicts: string[];
} {
  // Match const/let/var declarations
  // This regex handles: const x, const {x}, const [x], and accounts for spacing
  const declarationPattern = /\b(const|let|var)\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*=/g;
  const declarations: Record<string, number> = {};
  
  let match;
  while ((match = declarationPattern.exec(code)) !== null) {
    const varName = match[2];
    declarations[varName] = (declarations[varName] || 0) + 1;
  }
  
  const duplicates = Object.entries(declarations)
    .filter(([_, count]) => count > 1)
    .map(([name, count]) => ({ name, count }));
  
  // Check for conflicts with reserved context names
  const reservedConflicts = Object.keys(declarations)
    .filter(name => RESERVED_CONTEXT_NAMES.has(name));
  
  return {
    hasDuplicates: duplicates.length > 0 || reservedConflicts.length > 0,
    duplicates,
    reservedConflicts,
  };
}

export interface ExecutionContext {
  // Data from previous steps
  previousSteps: Record<string, StepOutput>;
  // Integration credentials (masked)
  integrations: Record<string, IntegrationContext>;
  // Environment variables
  env: Record<string, string>;
  // Current prophecy/run info
  prophecyId: string;
  runId: string;
  stepId: string;
  stepName: string;
  workspaceId: string;
  environmentId?: string;
  isTestRun: boolean;
  // Notification control during test runs
  // Priority: step-level > prophecy-level > default (suppress)
  // If true, notifications (email, SMS, Slack, etc.) are suppressed during test runs
  suppressTestNotifications: boolean;
  // Test input data (for individual step testing - TEST RUNS ONLY)
  testInput?: Record<string, unknown>;
  // Webhook payload (for webhook-triggered runs - PRODUCTION RUNS ONLY)
  webhookPayload?: Record<string, unknown>;
  // Loop/iteration tracking
  stepIterations: Record<string, number>; // How many times each step has run
  currentIteration: number; // Current iteration of THIS step
  maxIterationsPerStep: number; // Default: 100
  maxTotalStepExecutions: number; // Default: 1000
  totalStepExecutions: number; // Running count across all steps
  // Available step names for jumping
  availableSteps: string[];
  // Step metadata (for Computer Use URL, maxIterations, etc.)
  stepMetadata?: Record<string, any>;
}

export interface StepOutput {
  stepName: string;
  data: unknown;
  timestamp: Date;
}

export interface IntegrationContext {
  provider: string;
  isConnected: boolean;
  accountId: string;
  // Credentials are fetched on-demand via helper functions
}

export interface ExecutionResult {
  success: boolean;
  output?: unknown;
  logs: LogEntry[];
  error?: string;
  durationMs: number;
  // Jump instruction - if set, runner should jump to this step
  jumpTo?: string;
}

export interface LogEntry {
  level: 'info' | 'warn' | 'error' | 'debug';
  message: string;
  timestamp: Date;
  data?: unknown;
}

/**
 * Execute a prophecy step's code in a sandboxed environment
 */
export async function executeStep(
  code: string,
  language: string,
  context: ExecutionContext
): Promise<ExecutionResult> {
  const startTime = Date.now();
  const logs: LogEntry[] = [];

  // Create logging functions that capture output
  // Note: Prisma doesn't allow undefined in arrays, so we convert to null
  const sanitizeForPrisma = (value: unknown): unknown => {
    if (value === undefined) return null;
    if (Array.isArray(value)) return value.map(sanitizeForPrisma);
    if (value !== null && typeof value === 'object') {
      const sanitized: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(value)) {
        sanitized[k] = sanitizeForPrisma(v);
      }
      return sanitized;
    }
    return value;
  };

  const createLogger = (level: LogEntry['level']) => (...args: unknown[]) => {
    const sanitizedArgs = args.map(sanitizeForPrisma);
    logs.push({
      level,
      message: args.map(arg => 
        typeof arg === 'object' ? JSON.stringify(arg, null, 2) : String(arg)
      ).join(' '),
      timestamp: new Date(),
      data: sanitizedArgs.length === 1 ? sanitizedArgs[0] : sanitizedArgs,
    });
  };

  // Default token endpoints for common OAuth providers (fallback when not stored in credentials)
  const DEFAULT_TOKEN_ENDPOINTS: Record<string, string> = {
    gmail: 'https://oauth2.googleapis.com/token',
    google_sheets: 'https://oauth2.googleapis.com/token',
    google_drive: 'https://oauth2.googleapis.com/token',
    google_calendar: 'https://oauth2.googleapis.com/token',
    slack: 'https://slack.com/api/oauth.v2.access',
    github: 'https://github.com/login/oauth/access_token',
    hubspot: 'https://api.hubapi.com/oauth/v1/token',
    notion: 'https://api.notion.com/v1/oauth/token',
    salesforce: 'https://login.salesforce.com/services/oauth2/token',
    microsoft: 'https://login.microsoftonline.com/common/oauth2/v2.0/token',
    dropbox: 'https://api.dropbox.com/oauth2/token',
    zoom: 'https://zoom.us/oauth/token',
    asana: 'https://app.asana.com/-/oauth_token',
  };

  // Generic OAuth token refresh - works with any OAuth 2.0 provider
  const refreshOAuthToken = async (
    creds: { client_id: string; client_secret: string; refresh_token: string; token_endpoint?: string },
    provider: string
  ): Promise<string> => {
    // Determine token endpoint: stored in credentials, or use default for known providers
    const tokenEndpoint = creds.token_endpoint || DEFAULT_TOKEN_ENDPOINTS[provider.toLowerCase()];
    
    if (!tokenEndpoint) {
      throw new Error(`No token endpoint configured for ${provider}. OAuth refresh not possible.`);
    }

    // Most OAuth providers accept form-urlencoded
    const params = new URLSearchParams();
    params.append('client_id', creds.client_id);
    params.append('client_secret', creds.client_secret);
    params.append('refresh_token', creds.refresh_token);
    params.append('grant_type', 'refresh_token');

    let response = await fetch(tokenEndpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params,
    });

    // Some providers (Notion) require JSON
    if (!response.ok) {
      response = await fetch(tokenEndpoint, {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Accept': 'application/json',
        },
        body: JSON.stringify({
          client_id: creds.client_id,
          client_secret: creds.client_secret,
          refresh_token: creds.refresh_token,
          grant_type: 'refresh_token',
        }),
      });
    }

    // Parse response (handle both JSON and form-urlencoded)
    const contentType = response.headers.get('content-type') || '';
    let data: Record<string, unknown>;
    
    if (contentType.includes('application/x-www-form-urlencoded')) {
      const text = await response.text();
      data = Object.fromEntries(new URLSearchParams(text));
    } else {
      data = await response.json();
    }

    if (!response.ok || data.error) {
      throw new Error(String(data.error_description || data.error || 'Failed to refresh token'));
    }

    return data.access_token as string;
  };

  // Create credential fetcher (async, fetches on demand)
  // Automatically refreshes OAuth tokens for any OAuth-based integration
  const getCredential = async (provider: string): Promise<string | null> => {
    try {
      // Check if integration exists
      const integration = context.integrations[provider.toLowerCase()];
      if (!integration) {
        logs.push({
          level: 'warn',
          message: `Integration '${provider}' not found. Available: ${Object.keys(context.integrations).join(', ') || 'none'}`,
          timestamp: new Date(),
        });
        return null;
      }
      if (!integration.isConnected) {
        logs.push({
          level: 'warn',
          message: `Integration '${provider}' has no credentials configured. Add credentials at /integrations/${integration.accountId}`,
          timestamp: new Date(),
        });
        return null;
      }

      // Fetch the credential from database (including connection method)
      logs.push({
        level: 'debug',
        message: `Fetching credentials for '${provider}' (accountId: ${integration.accountId}, environmentId: ${context.environmentId || 'any'})`,
        timestamp: new Date(),
      });
      
      const credential = await prisma.integrationCredential.findFirst({
        where: {
          integrationAccountId: integration.accountId,
          status: 'active',
          ...(context.environmentId ? { environmentId: context.environmentId } : {}),
        },
        orderBy: { createdAt: 'desc' },
      });

      if (!credential || !credential.credentialsRef) {
        logs.push({
          level: 'warn',
          message: `No active credentials found for '${provider}' in environment ${context.environmentId || 'any'}`,
          timestamp: new Date(),
        });
        return null;
      }
      
      logs.push({
        level: 'debug',
        message: `Found credential for '${provider}' (credentialId: ${credential.id}, envId: ${credential.environmentId}, updated: ${credential.createdAt?.toISOString()})`,
        timestamp: new Date(),
      });

      // Decrypt the credentials
      const decrypted = decryptCredential(credential.credentialsRef);
      
      // Check if this is an OAuth credential that needs token refresh
      // We detect OAuth credentials by presence of refresh_token + client credentials
      try {
        const creds = JSON.parse(decrypted);
        
        // If credentials have OAuth fields, attempt token refresh
        if (creds.refresh_token && creds.client_id && creds.client_secret) {
          logs.push({
            level: 'debug',
            message: `Refreshing OAuth token for '${provider}'`,
            timestamp: new Date(),
          });
          
          const freshAccessToken = await refreshOAuthToken(creds, provider);
          
          logs.push({
            level: 'debug',
            message: `OAuth token refreshed for '${provider}'`,
            timestamp: new Date(),
          });
          
          // Return credentials with fresh access token
          return JSON.stringify({
            ...creds,
            access_token: freshAccessToken,
          });
        }
      } catch (e) {
        // Not JSON or not OAuth - that's fine, return as-is
        if (e instanceof SyntaxError) {
          // Not JSON, return raw value
        } else {
          // OAuth refresh failed
          logs.push({
            level: 'warn',
            message: `OAuth token refresh failed for '${provider}': ${e instanceof Error ? e.message : String(e)}. Using stored token.`,
            timestamp: new Date(),
          });
        }
      }

      logs.push({
        level: 'debug',
        message: `Loaded credentials for '${provider}'`,
        timestamp: new Date(),
      });

      // For simple API key credentials, extract the key automatically
      // This provides a better UX - users can call getCredential('stripe') and get the key directly
      try {
        const creds = JSON.parse(decrypted);
        // If it's a simple object with just an api_key or similar, return that value
        const simpleToken = 
          creds.api_key ||
          creds.secret_key ||
          creds.access_token ||
          creds.token ||
          creds.key;
        
        if (simpleToken && Object.keys(creds).length <= 2) {
          // Simple credential - return just the token
          logs.push({
            level: 'debug',
            message: `Extracted token from credentials for '${provider}'`,
            timestamp: new Date(),
          });
          return simpleToken;
        }
        
        // Complex credential (OAuth with multiple fields) - return as JSON
        return decrypted;
      } catch {
        // Not JSON - return raw value (might be a raw token)
        return decrypted;
      }
    } catch (error) {
      logs.push({
        level: 'error',
        message: `Failed to load credentials for '${provider}': ${error instanceof Error ? error.message : String(error)}`,
        timestamp: new Date(),
      });
      return null;
    }
  };

  // Simple helper to get just the auth token (no need to know field names)
  const getToken = async (provider: string): Promise<string | null> => {
    const credsJson = await getCredential(provider);
    if (!credsJson) return null;
    
    try {
      const creds = JSON.parse(credsJson);
      
      // Try common token field names in order of priority
      const token = 
        creds.access_token ||  // OAuth tokens (Gmail, Google, etc.)
        creds.bot_token ||     // Slack
        creds.token ||         // Generic token
        creds.api_key ||       // API keys (OpenAI, Stripe, etc.)
        creds.secret_key ||    // Stripe secret key
        creds.key ||           // Generic key
        creds.bearer_token ||  // Bearer tokens
        creds.auth_token ||    // Twilio auth token
        Object.values(creds).find(v => typeof v === 'string' && v.length > 10); // Fallback: first long string
      
      if (token) {
        logs.push({
          level: 'debug',
          message: `Got token for '${provider}' (${String(token).substring(0, 8)}...)`,
          timestamp: new Date(),
        });
        return token as string;
      }
      
      logs.push({
        level: 'warn',
        message: `No token found in credentials for '${provider}'. Available fields: ${Object.keys(creds).join(', ')}`,
        timestamp: new Date(),
      });
      return null;
    } catch {
      // Not JSON - return as-is (raw token)
      return credsJson;
    }
  };

  // Build the sandbox context
  // Make testInput easily accessible - use test input, or fall back to previous step data
  console.log('[Sandbox] context.testInput:', context.testInput ? 'YES' : 'NO', context.testInput ? JSON.stringify(context.testInput).substring(0, 100) : '');
  console.log('[Sandbox] previousSteps keys:', Object.keys(context.previousSteps));
  
  // Priority: webhook payload > testInput > previous step data
  const inputData = context.webhookPayload || context.testInput || context.previousSteps['input']?.data || context.previousSteps['trigger']?.data || {};
  console.log('[Sandbox] inputData keys:', Object.keys(inputData || {}));
  console.log('[Sandbox] inputData.data:', (inputData as any)?.data ? 'EXISTS' : 'MISSING');
  console.log('[Sandbox] Full inputData (first 300 chars):', JSON.stringify(inputData).substring(0, 300));
  
  // Helper that falls back to test input if step name not found
  const getStepDataWithFallback = (stepName: string) => {
    const stepData = context.previousSteps[stepName]?.data;
    if (stepData !== undefined) return stepData;
    // Fallback to test input if provided (allows any step name to access test data)
    return inputData && Object.keys(inputData).length > 0 ? inputData : undefined;
  };

  // Built-in email sending helper
  interface SendEmailOptions {
    to: string | string[];
    subject: string;
    html?: string;
    text?: string;
    body?: string; // Alias for text - for convenience
    from?: string;
  }

  const sendEmail = async (options: SendEmailOptions): Promise<{ success: boolean; id?: string; _testMode?: boolean; _suppressed?: boolean }> => {
    const resend = getResendClient();
    
    if (!resend) {
      const error = 'Email service is temporarily unavailable. Please try again later.';
      console.error('[EMAIL] Service unavailable - RESEND_API_KEY not configured');
      logs.push({ level: 'error', message: error, timestamp: new Date() });
      throw new Error(error); // THROW instead of return - fails the step
    }

    if (!options.to) {
      throw new Error('Email recipient (to) is required');
    }

    if (!options.subject) {
      throw new Error('Email subject is required');
    }

    // Accept 'body' as an alias for 'text'
    const textContent = options.text || options.body;

    if (!options.html && !textContent) {
      throw new Error('Email content (html, text, or body) is required');
    }

    const fromEmail = options.from || process.env.RESEND_FROM_EMAIL || 'prophecystack <noreply@prophecystack.ai>';
    const toAddresses = Array.isArray(options.to) ? options.to : [options.to];
    
    // Check if this is a test run and notifications should be suppressed
    // suppressTestNotifications is set per-step or per-prophecy (defaults to true)
    const shouldSuppress = context.isTestRun && context.suppressTestNotifications;
    
    if (shouldSuppress) {
      // In test mode, log what would be sent but don't actually send
      const htmlContent = options.html || `<pre style="font-family: sans-serif;">${textContent}</pre>`;
      
      logs.push({
        level: 'info',
        message: `[TEST MODE] Email suppressed - would send to ${toAddresses.join(', ')}`,
        timestamp: new Date(),
      });
      
      logs.push({
        level: 'info',
        message: `[TEST MODE] Subject: ${options.subject}`,
        timestamp: new Date(),
      });
      
      console.log('[EMAIL] [TEST MODE] Email suppressed:', {
        to: toAddresses,
        subject: options.subject,
        reason: 'Test run - notifications suppressed',
      });
      
      // Return success but with a test mode indicator
      return { 
        success: true, 
        id: 'test-mode-suppressed',
        _testMode: true,
        _suppressed: true,
      };
    }

    try {
      logs.push({
        level: 'info',
        message: `Sending email to ${toAddresses.join(', ')}`,
        timestamp: new Date(),
      });

      // Determine HTML content (if text-only provided, wrap in basic HTML)
      const htmlContent = options.html || `<pre style="font-family: sans-serif;">${textContent}</pre>`;

      const result = await resend.emails.send({
        from: fromEmail,
        to: toAddresses,
        subject: options.subject,
        html: htmlContent,
      });

      if (result.error) {
        console.error('[EMAIL] Send failed:', {
          to: toAddresses,
          subject: options.subject,
          error: result.error.message,
          statusCode: result.error.statusCode,
        });
        logs.push({ level: 'error', message: `Email failed: ${result.error.message}`, timestamp: new Date() });
        throw new Error(`Email failed: ${result.error.message}`); // THROW instead of return
      }

      console.log('[EMAIL] Sent successfully:', {
        id: result.data?.id,
        to: toAddresses,
        subject: options.subject,
      });
      
      logs.push({
        level: 'info',
        message: `Email sent successfully (ID: ${result.data?.id})`,
        timestamp: new Date(),
      });

      return { success: true, id: result.data?.id };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('[EMAIL] Exception:', {
        to: options.to,
        subject: options.subject,
        error: errorMessage,
      });
      logs.push({
        level: 'error',
        message: `Email failed: ${errorMessage}`,
        timestamp: new Date(),
      });
      throw error; // Re-throw to fail the step
    }
  };

  // Built-in AI calling function - abstracts away the LLM provider
  interface CallAIOptions {
    prompt: string;
    maxTokens?: number;
    systemPrompt?: string;
    temperature?: number;
    webSearch?: boolean; // Enable real-time web search
  }

  const callAI = async (options: CallAIOptions): Promise<{ success: boolean; text: string }> => {
    const apiKey = process.env.ANTHROPIC_API_KEY;
    
    if (!apiKey) {
      const error = 'AI service is temporarily unavailable. Please try again later.';
      console.error('[AI] Service unavailable - API key not configured');
      logs.push({ level: 'error', message: error, timestamp: new Date() });
      throw new Error(error); // THROW instead of return - fails the step
    }

    if (!options.prompt) {
      throw new Error('AI prompt is required');
    }

    try {
      logs.push({
        level: 'info',
        message: `Calling AI with prompt (${options.prompt.length} chars)`,
        timestamp: new Date(),
      });

      const messages: Array<{ role: string; content: string }> = [];
      
      // Add user message
      messages.push({
        role: 'user',
        content: options.prompt,
      });

      const requestBody: Record<string, unknown> = {
        model: 'claude-sonnet-4-20250514',
        max_tokens: options.maxTokens || 4096,
        messages,
      };

      // Add system prompt if provided
      if (options.systemPrompt) {
        requestBody.system = options.systemPrompt;
      }

      // Add temperature if provided (default is 1.0)
      if (options.temperature !== undefined) {
        requestBody.temperature = options.temperature;
      }

      // Add web search tool if requested
      if (options.webSearch) {
        requestBody.tools = [{
          type: 'web_search_20250305',
          name: 'web_search',
          max_uses: 5,
        }];
        logs.push({
          level: 'info',
          message: 'Web search enabled for this AI call',
          timestamp: new Date(),
        });
      }

      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(requestBody),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('[AI] API error:', { status: response.status, error: errorText });
        logs.push({ level: 'error', message: `AI request failed: ${response.status}`, timestamp: new Date() });
        throw new Error(`AI request failed (${response.status})`); // THROW instead of return
      }

      const aiResponse = await response.json();
      
      // Extract text from response - handle both simple responses and web search responses
      let text = '';
      if (aiResponse.content && Array.isArray(aiResponse.content)) {
        // Find all text blocks in the response
        for (const block of aiResponse.content) {
          if (block.type === 'text' && block.text) {
            text += block.text;
          }
        }
      }

      console.log('[AI] Response received:', {
        promptLength: options.prompt.length,
        responseLength: text.length,
        inputTokens: aiResponse.usage?.input_tokens,
        outputTokens: aiResponse.usage?.output_tokens,
        webSearchUsed: options.webSearch || false,
      });

      logs.push({
        level: 'info',
        message: `AI response received (${text.length} chars${options.webSearch ? ', with web search' : ''})`,
        timestamp: new Date(),
      });

      return { success: true, text };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('[AI] Exception:', errorMessage);
      logs.push({ level: 'error', message: `AI request failed: ${errorMessage}`, timestamp: new Date() });
      throw error; // Re-throw to fail the step
    }
  };

  // Built-in image generation function - uses Gemini 2.5 Flash (Nano Banana) model
  interface GenerateImageOptions {
    prompt: string;
    aspectRatio?: '1:1' | '4:3' | '3:4' | '16:9' | '9:16';
    safetyFilter?: 'block_some' | 'block_few' | 'block_none';
  }

  const generateImage = async (options: GenerateImageOptions): Promise<{ success: boolean; imageUrl?: string; imageData?: string; error?: string }> => {
    const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_AI_API_KEY;
    
    if (!apiKey) {
      const error = 'Image generation service is temporarily unavailable. Please configure GEMINI_API_KEY or GOOGLE_AI_API_KEY.';
      console.error('[IMAGE] Service unavailable - API key not configured');
      logs.push({ level: 'error', message: error, timestamp: new Date() });
      throw new Error(error);
    }

    if (!options.prompt) {
      throw new Error('Image generation prompt is required');
    }

    try {
      logs.push({
        level: 'info',
        message: `Generating image with prompt: ${options.prompt.substring(0, 100)}...`,
        timestamp: new Date(),
      });

      // Use Gemini 2.5 Flash Image (Nano Banana) model via Google Generative AI SDK
      const genAI = new GoogleGenerativeAI(apiKey);
      
      // Use gemini-2.5-flash-image for image generation (this is the image generation variant)
      // Also try gemini-2.5-flash and gemini-nano-banana as fallbacks
      let model;
      let modelName = 'gemini-2.5-flash-image';
      
      try {
        model = genAI.getGenerativeModel({ model: modelName });
      } catch (modelError) {
        // Try gemini-2.5-flash (may support image generation)
        try {
          modelName = 'gemini-2.5-flash';
          model = genAI.getGenerativeModel({ model: modelName });
        } catch (flashError) {
          // Try gemini-nano-banana alias
          try {
            modelName = 'gemini-nano-banana';
            model = genAI.getGenerativeModel({ model: modelName });
          } catch (bananaError) {
            throw new Error('Could not initialize Gemini model for image generation. Tried: gemini-2.5-flash-image, gemini-2.5-flash, gemini-nano-banana');
          }
        }
      }

      // For image generation, craft a prompt that requests image creation
      // Gemini 2.5 Flash returns images as inlineData in the response
      const imagePrompt = `Generate an image: ${options.prompt}${options.aspectRatio ? `. Use aspect ratio ${options.aspectRatio}.` : ''}`;
      
      const result = await model.generateContent({
        contents: [{ role: 'user', parts: [{ text: imagePrompt }] }],
      });

      const response = result.response;
      
      // Extract image data from response
      let imageUrl: string | undefined;
      let imageData: string | undefined;

      // Check for image in response candidates
      if (response.candidates && response.candidates.length > 0) {
        const candidate = response.candidates[0];
        if (candidate.content && candidate.content.parts) {
          for (const part of candidate.content.parts) {
            // Check for inline image data (base64)
            if ('inlineData' in part && part.inlineData && part.inlineData.data) {
              imageData = part.inlineData.data;
              break;
            }
            // Check for image URL (if part has url property)
            if ('url' in part && part.url) {
              imageUrl = part.url as string;
              break;
            }
            // Check if text contains base64 image data
            if ('text' in part && part.text && part.text.startsWith('data:image/')) {
              imageData = part.text;
              break;
            }
          }
        }
      }

      // If no image found in SDK response, try using the REST API directly
      if (!imageUrl && !imageData) {
        const apiResponse = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${apiKey}`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              contents: [{
                role: 'user',
                parts: [{
                  text: imagePrompt
                }]
              }]
            }),
          }
        );

        if (!apiResponse.ok) {
          const errorText = await apiResponse.text();
          throw new Error(`Gemini API error: ${apiResponse.status} - ${errorText}`);
        }

        const apiData = await apiResponse.json();
        
        // Extract image from REST API response
        if (apiData.candidates && apiData.candidates.length > 0) {
          const candidate = apiData.candidates[0];
          if (candidate.content && candidate.content.parts) {
            for (const part of candidate.content.parts) {
              if ('inlineData' in part && part.inlineData && part.inlineData.data) {
                imageData = part.inlineData.data;
                break;
              }
              if ('url' in part && part.url) {
                imageUrl = part.url as string;
                break;
              }
            }
          }
        }
      }

      if (!imageUrl && !imageData) {
        throw new Error('Image generation succeeded but no image data was returned. The model may not support image generation in this format.');
      }

      // If we have base64 data but no URL, upload to Vercel Blob storage
      if (imageData && !imageUrl) {
        try {
          // Convert base64 to Buffer
          const imageBuffer = Buffer.from(imageData, 'base64');
          
          // Generate a unique filename
          const filename = `generated-images/${Date.now()}-${Math.random().toString(36).substring(7)}.png`;
          
          // Upload to Vercel Blob
          const blob = await put(filename, imageBuffer, {
            access: 'public',
            contentType: 'image/png',
          });
          
          imageUrl = blob.url;
          
          logs.push({
            level: 'info',
            message: `Image uploaded to storage: ${imageUrl}`,
            timestamp: new Date(),
          });
        } catch (uploadError) {
          console.error('[IMAGE] Failed to upload to blob storage:', uploadError);
          // Continue with base64 data if upload fails
          logs.push({
            level: 'warn',
            message: `Failed to upload image to storage, returning base64 data`,
            timestamp: new Date(),
          });
        }
      }

      console.log('[IMAGE] Image generated successfully:', {
        promptLength: options.prompt.length,
        hasUrl: !!imageUrl,
        hasData: !!imageData,
        model: modelName,
      });

      logs.push({
        level: 'info',
        message: `Image generated successfully using ${modelName}`,
        timestamp: new Date(),
      });

      return {
        success: true,
        imageUrl,
        imageData: imageUrl ? undefined : imageData, // Only include base64 if no URL
      };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      console.error('[IMAGE] Exception:', errorMessage);
      logs.push({ level: 'error', message: `Image generation failed: ${errorMessage}`, timestamp: new Date() });
      throw error; // Re-throw to fail the step
    }
  };

  // Jump instruction tracking
  let jumpTarget: string | null = null;
  
  // Custom error class for jump control flow
  class JumpToStepError extends Error {
    constructor(public targetStep: string) {
      super(`JUMP_TO_STEP:${targetStep}`);
      this.name = 'JumpToStepError';
    }
  }

  // Jump to a previous step - useful for retry logic and loops
  const jumpTo = (stepName: string): never => {
    // Validate step exists
    if (!context.availableSteps?.includes(stepName)) {
      throw new Error(
        `Cannot jump to "${stepName}" - step not found. Available steps: ${context.availableSteps?.join(', ') || 'none'}`
      );
    }
    
    // Check iteration limits
    const targetIterations = (context.stepIterations?.[stepName] || 0) + 1;
    if (targetIterations > context.maxIterationsPerStep) {
      throw new Error(
        `Max iterations (${context.maxIterationsPerStep}) reached for step "${stepName}". ` +
        `This prevents infinite loops. Use conditional logic to break out of the loop.`
      );
    }
    
    if ((context.totalStepExecutions || 0) >= context.maxTotalStepExecutions) {
      throw new Error(
        `Max total step executions (${context.maxTotalStepExecutions}) reached for this run. ` +
        `This prevents runaway workflows.`
      );
    }

    logs.push({
      level: 'info',
      message: `⏪ Jumping to step "${stepName}" (iteration ${targetIterations})`,
      timestamp: new Date(),
    });

    jumpTarget = stepName;
    throw new JumpToStepError(stepName);
  };

  // Notification helper - records notification in DB for desktop/mobile app
  const notifyUserFn = async (notification: { title: string; message: string; type?: 'info' | 'success' | 'error' | 'warning'; data?: Record<string, unknown> }) => {
    // Since we don't have direct DB access in the sandbox, we log a special message
    // that the runner intercepts and processes.
    // Format: [NOTIFY_USER] <JSON_STRING>
    const payload = JSON.stringify({
      title: notification.title,
      message: notification.message,
      type: notification.type || 'info',
      data: notification.data
    });
    
    // CRITICAL: Push to logs array so runner can intercept and create DB record
    // The runner looks for messages starting with [NOTIFY_USER]
    logs.push({
      level: 'info',
      message: `[NOTIFY_USER] ${payload}`,
      timestamp: new Date(),
    });
    
    // Also log for visibility in execution logs
    logs.push({
      level: 'info',
      message: `Notification recorded: ${notification.title}`,
      timestamp: new Date(),
      data: notification
    });
    
    console.log(`[Runner] Notification queued for user: ${notification.title}`);
    
    return { success: true };
  };

  // Provide helpers through a namespace to avoid variable conflicts
  const prpht = {
    input: inputData,
    trigger: inputData,
    data: inputData,
    steps: context.previousSteps,
    getStepData: getStepDataWithFallback,
    getCredential,
    getToken, // Simple helper - just returns the auth token, no parsing needed
    sendEmail, // Built-in email sending via Resend
    callAI, // Built-in AI/LLM calling
    generateImage, // Built-in image generation via Gemini Nano Banana
    jumpTo, // Jump to a previous step (for retry/loop logic)
    integrations: context.integrations,
    env: context.env,
    isTestRun: context.isTestRun,
    // Loop/iteration info
    currentIteration: context.currentIteration || 1,
    stepIterations: context.stepIterations || {},
    maxIterations: context.maxIterationsPerStep || 100,
    // Notification helper - sends to desktop/mobile app
    notifyUser: notifyUserFn,
    // Context info for notifications
    prophecyId: context.prophecyId,
    runId: context.runId,
    stepId: context.stepId,
    stepName: context.stepName,
  };
  
  const sandbox = {
    // Console replacements
    console: {
      log: createLogger('info'),
      info: createLogger('info'),
      warn: createLogger('warn'),
      error: createLogger('error'),
      debug: createLogger('debug'),
    },
    // The prpht namespace - safe from variable conflicts
    prpht,
    // Previous step data (legacy)
    steps: context.previousSteps,
    // Helper to get step data by name (with fallback to test input)
    getStepData: getStepDataWithFallback,
    // Direct access to trigger/input data (for webhook-triggered prophecies)
    // This makes code like `trigger.data.object` work directly
    trigger: inputData,
    input: inputData,
    data: inputData, // Common alias
    event: inputData, // Another common alias
    // Integration helpers
    integrations: context.integrations,
    // Credential fetcher (async)
    getCredential,
    getToken, // Simple helper - just returns the auth token string
    // Email sending via Resend (built-in)
    sendEmail,
    // Notification helper - also available as prpht.notifyUser (alias for backwards compat)
    notifyUser: notifyUserFn,
    // AI/LLM calling (built-in)
    callAI,
    // Image generation (built-in) - uses Gemini Nano Banana model
    generateImage,
    // Jump to a different step (for loops/retry logic)
    jumpTo,
    // Fetch API for making HTTP requests
    fetch: globalThis.fetch,
    // JSON utilities
    JSON,
    // Date utilities  
    Date,
    // Math utilities
    Math,
    // String/Number/Array/Object constructors
    String,
    Number,
    Array,
    Object,
    Boolean,
    // Promise for async operations
    Promise,
    // Timeout utilities (limited)
    setTimeout: (fn: () => void, ms: number) => {
      if (ms > 30000) ms = 30000; // Max 30 second timeout
      return setTimeout(fn, ms);
    },
    // Environment info
    env: context.env,
    // Loop/iteration info
    currentIteration: context.currentIteration || 1,
    isTestRun: context.isTestRun,
  };

  try {
    // For JavaScript/TypeScript, use Function constructor
    // This is simpler than vm module and works in Edge runtime
    if (language === 'javascript' || language === 'typescript') {
      // Pre-check for duplicate variable declarations and reserved name conflicts
      const duplicateVarCheck = checkForDuplicateVariables(code);
      if (duplicateVarCheck.hasDuplicates) {
        // Build error message
        let errorMessage = '';
        let logMessage = '';
        
        if (duplicateVarCheck.reservedConflicts.length > 0) {
          const reservedList = duplicateVarCheck.reservedConflicts.map(n => `'${n}'`).join(', ');
          errorMessage = `Reserved variable name conflict: ${reservedList}. These names are used by the system context. `;
          errorMessage += `Use descriptive names instead (e.g., 'stockData' instead of 'data', 'apiResponse' instead of 'response').`;
          logMessage = `Code lint error: Variables ${reservedList} conflict with reserved system names.`;
        } else if (duplicateVarCheck.duplicates.length > 0) {
          const varList = duplicateVarCheck.duplicates.map(d => `'${d.name}' (declared ${d.count} times)`).join(', ');
          errorMessage = `Duplicate variable declaration detected: ${varList}. Each variable can only be declared once per step. `;
          errorMessage += `Use unique names like '${duplicateVarCheck.duplicates[0]?.name}1', '${duplicateVarCheck.duplicates[0]?.name}2' or more descriptive names like 'stripeData', 'customerData'.`;
          logMessage = `Code lint error: Variables ${varList} are declared multiple times. Rename them to be unique.`;
        }
        
        return {
          success: false,
          error: errorMessage,
          logs: [{
            level: 'error' as const,
            message: logMessage,
            timestamp: new Date(),
          }],
          durationMs: Date.now() - startTime,
        };
      }

      // Wrap code in async function to allow await
      // RESERVED VARIABLE NAMES (these are injected into context):
      // console, prpht, steps, getStepData, trigger, input, data, event, integrations,
      // getCredential, getToken, sendEmail, callAI, generateImage, jumpTo, fetch, JSON, Date, Math,
      // String, Number, Array, Object, Boolean, Promise, setTimeout, env, isTestRun, currentIteration
      // DO NOT use 'const data = ...' in generated code - use descriptive names like 'responseData', 'stockData', etc.
      const wrappedCode = `
        return (async function(context) {
          const { console, prpht, steps, getStepData, trigger, input, data, event, integrations, getCredential, getToken, sendEmail, callAI, generateImage, jumpTo, fetch, JSON, Date, Math, String, Number, Array, Object, Boolean, Promise, setTimeout, env, isTestRun, currentIteration } = context;

          // User code starts here
          ${code}
          // User code ends here

          // If the code doesn't return anything, return undefined
          return undefined;
        })(this);
      `;

      const fn = new Function(wrappedCode);
      
      try {
        const result = await fn.call(sandbox);

        return {
          success: true,
          output: result,
          logs,
          durationMs: Date.now() - startTime,
          jumpTo: jumpTarget || undefined,
        };
      } catch (execError: any) {
        // Check if this is a jump instruction (not an error)
        if (execError.name === 'JumpToStepError' || execError.message?.startsWith('JUMP_TO_STEP:')) {
          return {
            success: true, // Jump is a success, not a failure
            output: { _jumped: true, _targetStep: jumpTarget },
            logs,
            durationMs: Date.now() - startTime,
            jumpTo: jumpTarget || undefined,
          };
        }
        // Re-throw actual errors
        throw execError;
      }
    }

    // Python support would go here (requires different execution approach)
    if (language === 'python') {
      return {
        success: false,
        error: 'Python execution is not yet supported. Please use JavaScript.',
        logs,
        durationMs: Date.now() - startTime,
      };
    }

    // Computer Use step type - instruction-based execution
    if (language === 'computer-use') {
      // Get API key from system environment (built-in, like callAI and sendEmail)
      const apiKey = process.env.ANTHROPIC_API_KEY;
      if (!apiKey) {
        logs.push({
          level: 'error',
          message: 'Computer Use service is temporarily unavailable. Please try again later.',
          timestamp: new Date(),
        });
        return {
          success: false,
          error: 'Computer Use service is temporarily unavailable. Please try again later.',
          logs,
          durationMs: Date.now() - startTime,
        };
      }

      // Parse metadata for additional options (URL, maxIterations, timeout)
      const metadata = context.stepMetadata || {};
      // Enforce minimum 60s timeout; default 60s. Low values (e.g. 5000) cause "Computer Use timeout" failures.
      const timeoutMs = Math.max(60_000, metadata.timeout ?? 60_000);

      try {
        const result = await executeComputerUseStep(
          {
            instruction: code, // code field contains the instruction
            url: metadata.url,
            maxIterations: metadata.maxIterations || 20,
            timeout: timeoutMs,
            previousSteps: context.previousSteps,
          },
          apiKey,
          logs
        );

        return {
          success: result.success,
          output: result.output,
          logs,
          durationMs: Date.now() - startTime,
          error: result.error,
        };
      } catch (error: any) {
        return {
          success: false,
          error: error.message || 'Computer Use execution failed',
          logs,
          durationMs: Date.now() - startTime,
        };
      }
    }

    return {
      success: false,
      error: `Unsupported language: ${language}. Supported languages are: javascript, typescript, python, computer-use. Please update the step to use one of these.`,
      logs,
      durationMs: Date.now() - startTime,
    };

  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    const errorStack = error instanceof Error ? error.stack : undefined;

    logs.push({
      level: 'error',
      message: `Execution error: ${errorMessage}`,
      timestamp: new Date(),
      data: { stack: errorStack },
    });

    return {
      success: false,
      error: errorMessage,
      logs,
      durationMs: Date.now() - startTime,
    };
  }
}

/**
 * Build execution context for a step
 */
export async function buildExecutionContext(
  prophecyId: string,
  runId: string,
  stepId: string,
  workspaceId: string,
  isTestRun: boolean,
  environmentId?: string,
  testInput?: Record<string, unknown>,
  // Loop/iteration tracking
  loopContext?: {
    stepIterations: Record<string, number>;
    totalStepExecutions: number;
    maxIterationsPerStep?: number;
    maxTotalStepExecutions?: number;
  }
): Promise<ExecutionContext> {
  // Get previous step outputs from the current run
  const previousRunSteps = await prisma.prophecyRunStep.findMany({
    where: {
      prophecyRunId: runId,
      status: 'success',
    },
    orderBy: { stepOrder: 'asc' },
  });

  const previousSteps: Record<string, StepOutput> = {};
  for (const step of previousRunSteps) {
    if (step.outputData && step.stepName) {
      previousSteps[step.stepName] = {
        stepName: step.stepName,
        data: step.outputData,
        timestamp: step.completedAt || step.startedAt,
      };
    }
  }

  // Get the current step info to find previous steps and metadata
  const currentStep = await prisma.prophecyStep.findUnique({
    where: { id: stepId },
    select: { stepOrder: true, stepName: true, metadata: true },
  });
  
  // Extract step metadata (for Computer Use URL, maxIterations, suppressTestNotifications, etc.)
  const stepMetadata = currentStep?.metadata as Record<string, any> | null || undefined;
  
  // Get prophecy settings for prophecy-level suppressTestNotifications
  const prophecy = await prisma.prophecy.findUnique({
    where: { id: prophecyId },
    select: { settings: true },
  });
  const prophecySettings = prophecy?.settings as Record<string, any> | null;
  
  // Determine suppressTestNotifications:
  // Priority: step-level > prophecy-level > default (true = suppress by default)
  let suppressTestNotifications = true; // Default: suppress notifications during test runs
  if (stepMetadata?.suppressTestNotifications !== undefined) {
    // Step-level override (set in desktop builder)
    suppressTestNotifications = stepMetadata.suppressTestNotifications;
  } else if (prophecySettings?.suppressTestNotifications !== undefined) {
    // Prophecy-level setting (set in mobile create/edit)
    suppressTestNotifications = prophecySettings.suppressTestNotifications;
  }

  // For test runs, also look for outputs from recent successful test runs of previous steps
  // This allows running step 3 manually after running step 2, and having step 3 access step 2's output
  if (isTestRun && currentStep && currentStep.stepOrder > 0) {
    // Get all previous steps in this prophecy
    const previousProphecySteps = await prisma.prophecyStep.findMany({
      where: {
        prophecyId,
        stepOrder: { lt: currentStep.stepOrder },
      },
      orderBy: { stepOrder: 'asc' },
    });

    // For each previous step, find its most recent successful test run output
    for (const prevStep of previousProphecySteps) {
      // Skip if we already have data for this step from the current run
      if (previousSteps[prevStep.stepName]) continue;

      // Find the most recent successful test run step for this step
      const recentTestOutput = await prisma.prophecyRunStep.findFirst({
        where: {
          stepName: prevStep.stepName,
          status: 'success',
          NOT: { outputData: { equals: undefined } },
          run: {
            prophecyId,
            triggerType: 'test',
          },
        },
        orderBy: { completedAt: 'desc' },
      });

      if (recentTestOutput?.outputData) {
        previousSteps[prevStep.stepName] = {
          stepName: prevStep.stepName,
          data: recentTestOutput.outputData,
          timestamp: recentTestOutput.completedAt || recentTestOutput.startedAt,
        };
      }
    }
  }

  // Get webhook payload from run's triggerMetadata (for webhook-triggered runs)
  let webhookPayload: Record<string, unknown> | undefined = undefined;
  if (!isTestRun) {
    const run = await prisma.prophecyRun.findUnique({
      where: { id: runId },
      select: { triggerMetadata: true, triggerType: true },
    });
    if (run?.triggerType === 'webhook' && run.triggerMetadata) {
      const metadata = run.triggerMetadata as Record<string, unknown>;
      if (metadata.payload) {
        webhookPayload = metadata.payload as Record<string, unknown>;
        console.log('[ExecutionContext] Extracted webhook payload from run triggerMetadata');
      }
    }
  }

  // If testInput is provided, use it as simulated previous step output (ONLY for test runs)
  // This takes precedence over historical test outputs for the immediate previous step
  if (isTestRun && testInput && Object.keys(testInput).length > 0) {
    // Make testInput available under 'input' and 'trigger' keys
    previousSteps['input'] = {
      stepName: 'input',
      data: testInput,
      timestamp: new Date(),
    };
    previousSteps['trigger'] = {
      stepName: 'trigger',
      data: testInput,
      timestamp: new Date(),
    };
    
    // Also add testInput under the immediate previous step name
    // This allows getStepData('Previous Step Name') to work with test input
    if (currentStep && currentStep.stepOrder > 0) {
      const immediatePrevStep = await prisma.prophecyStep.findFirst({
        where: {
          prophecyId,
          stepOrder: currentStep.stepOrder - 1,
        },
      });
      
      if (immediatePrevStep) {
        previousSteps[immediatePrevStep.stepName] = {
          stepName: immediatePrevStep.stepName,
          data: testInput,
          timestamp: new Date(),
        };
      }
    }
  }

  // Get integration info - filter credentials by environment if specified
  const integrations = await prisma.integrationAccount.findMany({
    where: { workspaceId, isActive: true },
    include: { 
      credentials: { 
        where: { 
          status: 'active',
          // Filter by environment if specified, otherwise get all active
          ...(environmentId ? { environmentId } : {}),
        } 
      } 
    },
  });

  const integrationContext: Record<string, IntegrationContext> = {};
  const envCredentials: Record<string, string> = {
    NODE_ENV: process.env.NODE_ENV || 'development',
  };
  
  // Fetch environment-specific variables and secrets
  if (environmentId) {
    const environment = await prisma.environment.findUnique({
      where: { id: environmentId },
    });
    
    if (environment) {
      // Add environment variables
      const envVariables = (environment as any).variables || {};
      for (const [key, value] of Object.entries(envVariables)) {
        if (typeof value === 'string') {
          envCredentials[key] = value;
        }
      }
      
      // Add environment secrets (TODO: decrypt in production)
      const envSecrets = (environment as any).secrets || {};
      for (const [key, value] of Object.entries(envSecrets)) {
        if (typeof value === 'string') {
          // In production, these would be vault references to decrypt
          envCredentials[key] = value;
        }
      }
      
      // Add environment metadata
      envCredentials['ENVIRONMENT_NAME'] = environment.name;
      envCredentials['ENVIRONMENT_SLUG'] = environment.slug;
      envCredentials['IS_PRODUCTION'] = String(environment.isProduction);
    }
  }
  
  for (const int of integrations) {
    // Check if integration has credentials for THIS environment
    const hasCredentialsForEnv = int.credentials.length > 0;
    
    // Use first account found for each provider (don't overwrite if already exists)
    const providerKey = int.provider.toLowerCase();
    if (!integrationContext[providerKey]) {
      integrationContext[providerKey] = {
        provider: int.provider,
        isConnected: hasCredentialsForEnv,
        accountId: int.id,
      };
    }
    
    // Pre-decrypt credentials and add to env for easy access
    // Only use credentials that match the current environment
    // NOTE: For OAuth providers, use getCredential() for fresh tokens
    if (hasCredentialsForEnv) {
      const cred = int.credentials[0]; // Use the first active credential for this env
      if (cred.credentialsRef) {
        try {
          const decrypted = decryptCredential(cred.credentialsRef);
          const providerLower = int.provider.toLowerCase();
          const providerUpper = int.provider.toUpperCase().replace(/[^A-Z0-9]/g, '_');
          const envKey = `${providerUpper}_KEY`;
          
          // Try to parse as JSON to extract structured credentials
          try {
            const creds = JSON.parse(decrypted);
            
            // Detect OAuth credentials by presence of access_token
            if (creds.access_token) {
              // OAuth credentials - expose access token (may be stale!)
              envCredentials[envKey] = creds.access_token;
              envCredentials[`${providerUpper}_ACCESS_TOKEN`] = creds.access_token;
              
              // Store refresh token if available
              if (creds.refresh_token) {
                envCredentials[`${providerUpper}_REFRESH_TOKEN`] = creds.refresh_token;
              }
            } else if (creds.api_key) {
              // API key in JSON structure
              envCredentials[envKey] = creds.api_key;
              envCredentials[`${providerUpper}_API_KEY`] = creds.api_key;
            } else if (creds.token) {
              // Generic token field
              envCredentials[envKey] = creds.token;
              envCredentials[`${providerUpper}_TOKEN`] = creds.token;
            } else if (creds.bot_token) {
              // Slack-style bot token
              envCredentials[envKey] = creds.bot_token;
              envCredentials[`${providerUpper}_TOKEN`] = creds.bot_token;
              envCredentials[`${providerUpper}_BOT_TOKEN`] = creds.bot_token;
            } else if (creds.secret_key) {
              // Stripe-style secret key
              envCredentials[envKey] = creds.secret_key;
              envCredentials[`${providerUpper}_SECRET_KEY`] = creds.secret_key;
            } else {
              // Unknown JSON structure - use first string value as key
              const firstValue = Object.values(creds).find(v => typeof v === 'string');
              if (firstValue) {
                envCredentials[envKey] = firstValue as string;
              }
            }
          } catch {
            // Not JSON - treat as plain API key/token
            envCredentials[envKey] = decrypted;
            envCredentials[`${providerUpper}_API_KEY`] = decrypted;
            envCredentials[`${providerUpper}_TOKEN`] = decrypted;
          }
        } catch (err) {
          // Failed to decrypt - skip this integration's credentials
          // This is expected if CREDENTIAL_ENCRYPTION_KEY is not set
          // Log as warning, not error, since the prophecy might not use this integration
          const errorMsg = err instanceof Error ? err.message : String(err);
          if (errorMsg.includes('CREDENTIAL_ENCRYPTION_KEY')) {
            // Missing encryption key - this is OK if not using integration credentials
            // Only log in development to reduce noise in production
            if (process.env.NODE_ENV === 'development') {
              console.warn(`[Sandbox] Skipping ${int.provider} credentials: CREDENTIAL_ENCRYPTION_KEY not set. This is OK if the prophecy doesn't use ${int.provider} integrations.`);
            }
          } else {
            // Other decryption errors - log as warning
            console.warn(`[Sandbox] Failed to decrypt credential for ${int.provider} in environment ${environmentId}: ${errorMsg}. Skipping this integration.`);
          }
        }
      }
    } else if (environmentId) {
      // Log warning if no credentials for this specific environment
      console.warn(`No credentials found for ${int.provider} in environment ${environmentId}`);
    }
  }

  // Get current step name (reuse from earlier fetch if available)
  const stepInfo = currentStep || await prisma.prophecyStep.findUnique({
    where: { id: stepId },
    select: { stepName: true, metadata: true },
  });
  
  // Get all step names for this prophecy (for validating jumpTo targets)
  const allSteps = await prisma.prophecyStep.findMany({
    where: { prophecyId, isEnabled: true },
    select: { stepName: true },
    orderBy: { stepOrder: 'asc' },
  });
  const availableSteps = allSteps.map(s => s.stepName);

  // Loop context defaults
  const stepIterations = loopContext?.stepIterations || {};
  // stepInfo can be either { stepOrder, stepName, metadata } or { stepName, metadata } or null
  const stepName = stepInfo && 'stepName' in stepInfo ? stepInfo.stepName : '';
  const currentIteration = (stepIterations[stepName || ''] || 0) + 1;
  const maxIterationsPerStep = loopContext?.maxIterationsPerStep || 100;
  const maxTotalStepExecutions = loopContext?.maxTotalStepExecutions || 1000;
  const totalStepExecutions = loopContext?.totalStepExecutions || 0;

  return {
    previousSteps,
    integrations: integrationContext,
    env: envCredentials,
    prophecyId,
    runId,
    stepId,
    stepName: stepName,
    workspaceId,
    environmentId,
    isTestRun,
    suppressTestNotifications, // Suppress notifications during test runs (step-level > prophecy-level > default:true)
    testInput, // Include raw testInput for direct access in sandbox (TEST RUNS ONLY)
    webhookPayload, // Include webhook payload for direct access (WEBHOOK RUNS ONLY)
    // Loop/iteration tracking
    stepIterations,
    currentIteration,
    maxIterationsPerStep,
    maxTotalStepExecutions,
    totalStepExecutions,
    availableSteps,
    stepMetadata, // Include step metadata for Computer Use steps
  };
}
