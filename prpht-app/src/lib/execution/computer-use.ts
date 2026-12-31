/**
 * Computer Use Execution Service
 * 
 * Executes Computer Use steps by:
 * 1. Controlling a headless browser (Playwright)
 * 2. Capturing screenshots
 * 3. Sending screenshots + instructions to AI vision API
 * 4. Parsing AI responses to extract actions
 * 5. Executing actions in browser
 * 6. Repeating until task complete
 */

import { chromium, Browser, BrowserContext, Page } from 'playwright';
import Anthropic from '@anthropic-ai/sdk';
import { LogEntry, StepOutput } from './sandbox';

export interface ComputerUseStepContext {
  instruction: string; // From step.code field
  url?: string; // Optional: from step.metadata.url
  maxIterations?: number; // From step.metadata.maxIterations or default: 20
  timeout?: number; // From step.metadata.timeout or default: 60000ms (min 60s enforced)
  previousSteps?: Record<string, StepOutput>; // Data from previous steps
}

/** Minimum timeout for Computer Use. Each iteration (screenshot + AI + action) often takes 5–15s. */
const COMPUTER_USE_MIN_TIMEOUT_MS = 60_000;
/** Default timeout when not specified. Must be >= MIN. */
const COMPUTER_USE_DEFAULT_TIMEOUT_MS = 60_000;

/**
 * Computer-use step result.
 * - success: whether the step completed without error.
 * - output: optional payload. May be:
 *   - **Data**: e.g. scraped table, extracted fields, list of results. Use in downstream steps via getStepData(stepName).
 *   - **Confirmation**: e.g. { completed: true } when the step only confirms an action (form submitted, post created).
 *   - **Both**: e.g. { success: true, data: {...} } when both confirmation and extractable data are returned.
 * - error: message when success is false.
 */
export interface ComputerUseResult {
  success: boolean;
  output?: any;
  error?: string;
}

/**
 * Interpolate variables in instruction from previous step data
 */
function interpolateInstruction(
  instruction: string,
  previousSteps: Record<string, StepOutput>
): string {
  // Flatten all previous step data into a single object
  const dataMap: Record<string, any> = {};
  
  for (const [stepName, stepOutput] of Object.entries(previousSteps)) {
    if (stepOutput.data) {
      // Use step name as namespace
      dataMap[stepName] = stepOutput.data;
      
      // Also flatten top-level properties from the most recent step
      if (typeof stepOutput.data === 'object' && stepOutput.data !== null && !Array.isArray(stepOutput.data)) {
        Object.assign(dataMap, stepOutput.data);
      }
    }
  }
  
  // Replace {{variable}} patterns
  return instruction.replace(/\{\{([^}]+)\}\}/g, (match, path) => {
    const keys = path.trim().split('.');
    let value: any = dataMap;
    
    for (const key of keys) {
      if (value === null || value === undefined) break;
      value = value[key];
    }
    
    return value !== undefined && value !== null ? String(value) : '';
  });
}

/**
 * Capture screenshot from browser page
 */
async function captureScreenshot(page: Page): Promise<string> {
  // Resize viewport to recommended size for AI vision (1280x800 max)
  await page.setViewportSize({ width: 1280, height: 800 });
  
  // Wait a moment for page to stabilize
  await page.waitForTimeout(200);
  
  // Capture screenshot as base64
  const screenshot = await page.screenshot({
    type: 'png',
    fullPage: false, // Only visible viewport
  });
  
  return screenshot.toString('base64');
}

/**
 * Parse AI response to extract actions
 * The AI should return structured JSON with actions like:
 * { type: "click", x: 100, y: 200 }
 * { type: "type", text: "hello" }
 * { type: "scroll", direction: "down" }
 * { type: "navigate", url: "https://..." }
 * { type: "complete", result: {...} }
 */
interface Action {
  type: 'click' | 'type' | 'press' | 'scroll' | 'navigate' | 'wait' | 'read' | 'complete';
  x?: number;
  y?: number;
  text?: string;
  key?: string; // e.g. 'Enter', 'Tab', 'Escape'
  direction?: 'up' | 'down';
  url?: string;
  ms?: number;
  result?: any;
}

function parseActionResponse(text: string): Action | null {
  try {
    // Try to extract JSON from the response
    // Look for JSON object in the text
    const jsonMatch = text.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (parsed.type) {
        return parsed as Action;
      }
    }
    
    // Fallback: try to parse entire text as JSON
    const parsed = JSON.parse(text);
    if (parsed.type) {
      return parsed as Action;
    }
    
    return null;
  } catch (e) {
    // Not valid JSON, return null
    return null;
  }
}

/**
 * Move mouse in a human-like curved path to target coordinates
 * This helps avoid bot detection (reCAPTCHA, etc.)
 */
async function humanLikeMouseMove(
  page: Page,
  targetX: number,
  targetY: number,
  startX?: number,
  startY?: number
): Promise<void> {
  // Get current mouse position if not provided
  if (startX === undefined || startY === undefined) {
    // Playwright doesn't expose current mouse position, so we'll use a simple approach
    // Move in a few steps with slight curve
    const steps = 3 + Math.floor(Math.random() * 3); // 3-5 steps
    for (let i = 1; i <= steps; i++) {
      const progress = i / steps;
      // Add slight random curve (bezier-like)
      const curveOffset = (Math.random() - 0.5) * 20 * Math.sin(progress * Math.PI);
      const x = targetX * progress + curveOffset;
      const y = targetY * progress;
      
      await page.mouse.move(x, y, { steps: 1 });
      // Random delay between steps (10-30ms)
      await page.waitForTimeout(10 + Math.random() * 20);
    }
  } else {
    // Move from known start position with curve
    const steps = 3 + Math.floor(Math.random() * 3);
    for (let i = 1; i <= steps; i++) {
      const progress = i / steps;
      const curveOffset = (Math.random() - 0.5) * 20 * Math.sin(progress * Math.PI);
      const x = startX + (targetX - startX) * progress + curveOffset;
      const y = startY + (targetY - startY) * progress;
      
      await page.mouse.move(x, y, { steps: 1 });
      await page.waitForTimeout(10 + Math.random() * 20);
    }
  }
  
  // Small random delay before click (50-150ms)
  await page.waitForTimeout(50 + Math.random() * 100);
}

/**
 * Execute an action in the browser
 */
async function executeAction(page: Page, action: Action, logs: LogEntry[]): Promise<boolean> {
  try {
    switch (action.type) {
      case 'click':
        if (action.x !== undefined && action.y !== undefined) {
          // Use human-like mouse movement instead of instant click
          await humanLikeMouseMove(page, action.x, action.y);
          await page.mouse.click(action.x, action.y);
          logs.push({
            level: 'info',
            message: `Clicked at (${action.x}, ${action.y})`,
            timestamp: new Date(),
          });
          // Random delay after click (100-300ms)
          await page.waitForTimeout(100 + Math.random() * 200);
          return true;
        }
        break;
        
      case 'type':
        if (action.text) {
          // Human-like typing with variable delays (30-80ms per character)
          await page.keyboard.type(action.text, { delay: 30 + Math.random() * 50 });
          logs.push({
            level: 'info',
            message: `Typed: ${action.text.substring(0, 50)}${action.text.length > 50 ? '...' : ''}`,
            timestamp: new Date(),
          });
          // Random delay after typing (100-300ms)
          await page.waitForTimeout(100 + Math.random() * 200);
          return true;
        }
        break;
        
      case 'press':
        if (action.key) {
          await page.keyboard.press(action.key);
          logs.push({
            level: 'info',
            message: `Pressed key: ${action.key}`,
            timestamp: new Date(),
          });
          return true;
        }
        break;
        
      case 'scroll':
        if (action.direction === 'down') {
          await page.mouse.wheel(0, 300);
        } else if (action.direction === 'up') {
          await page.mouse.wheel(0, -300);
        }
        logs.push({
          level: 'info',
          message: `Scrolled ${action.direction}`,
          timestamp: new Date(),
        });
        return true;
        
      case 'navigate':
        if (action.url) {
          try {
            await page.goto(action.url, { 
              waitUntil: 'domcontentloaded', 
              timeout: 30000 
            });
            await page.waitForTimeout(2000); // Wait for dynamic content
            logs.push({
              level: 'info',
              message: `Navigated to ${action.url}`,
              timestamp: new Date(),
            });
            return true;
          } catch (navError: any) {
            logs.push({
              level: 'warn',
              message: `Navigation to ${action.url} failed: ${navError.message}`,
              timestamp: new Date(),
            });
            return false;
          }
        }
        break;
        
      case 'wait':
        const ms = action.ms || 1000;
        await page.waitForTimeout(ms);
        logs.push({
          level: 'info',
          message: `Waited ${ms}ms`,
          timestamp: new Date(),
        });
        return true;
        
      case 'read':
        // AI-powered extraction: Get all page links/text for AI to filter using vision
        try {
          const readData = await page.evaluate(() => {
            // Return all links with coordinates so AI can match visual identification with actual data
            const allLinks = Array.from(document.querySelectorAll('a[href]'));
            
            return {
              links: allLinks.map(link => {
                const rect = link.getBoundingClientRect();
                return {
                  text: link.textContent?.trim() || '',
                  url: (link as HTMLAnchorElement).href || '',
                  coordinates: { 
                    x: Math.round(rect.left + rect.width / 2), 
                    y: Math.round(rect.top + rect.height / 2),
                    width: Math.round(rect.width),
                    height: Math.round(rect.height),
                  },
                };
              }),
              pageText: document.body?.innerText?.substring(0, 15000) || '',
            };
          });
          
          logs.push({
            level: 'info',
            message: `Read ${readData.links?.length || 0} links from page. Use vision to identify which are articles.`,
            timestamp: new Date(),
          });
          
          // Store read data for AI to use in next iteration
          (action as any).readData = readData;
          return true;
        } catch (readError: any) {
          logs.push({
            level: 'error',
            message: `Read failed: ${readError.message}`,
            timestamp: new Date(),
          });
          return false;
        }
        
      case 'complete':
        // Task is complete, return result
        return true;
    }
    
    return false;
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logs.push({
      level: 'error',
      message: `Failed to execute action ${action.type}: ${errorMessage}`,
      timestamp: new Date(),
      data: { action, error: errorMessage },
    });
    return false;
  }
}

/**
 * Execute a Computer Use step
 */
export async function executeComputerUseStep(
  context: ComputerUseStepContext,
  anthropicApiKey: string,
  logs: LogEntry[]
): Promise<ComputerUseResult> {
  let browser: Browser | null = null;
  let browserContext: BrowserContext | null = null;
  let page: Page | null = null;
  
  const maxIterations = context.maxIterations || 20;
  const timeout = Math.max(
    COMPUTER_USE_MIN_TIMEOUT_MS,
    context.timeout ?? COMPUTER_USE_DEFAULT_TIMEOUT_MS
  );
  const startTime = Date.now();
  
  try {
    // Interpolate variables in instruction
    const instruction = context.previousSteps
      ? interpolateInstruction(context.instruction, context.previousSteps)
      : context.instruction;
    
    logs.push({
      level: 'info',
      message: `Starting Computer Use: ${instruction.substring(0, 100)}${instruction.length > 100 ? '...' : ''}`,
      timestamp: new Date(),
    });
    
    // Initialize AI client (using system credentials)
    const anthropic = new Anthropic({ apiKey: anthropicApiKey });
    
    // Launch browser with stealth features to avoid bot detection
    try {
      browser = await chromium.launch({
        headless: true,
        args: [
          '--no-sandbox',
          '--disable-setuid-sandbox',
          '--disable-dev-shm-usage', // Overcome limited resource problems
          '--disable-blink-features=AutomationControlled', // Remove automation flags
          '--disable-features=IsolateOrigins,site-per-process', // Better compatibility
          '--disable-web-security', // Allow cross-origin requests if needed
        ],
      });
    } catch (browserError: any) {
      // Check if this is a "browsers not installed" error
      if (browserError.message?.includes('Executable doesn\'t exist') || 
          browserError.message?.includes('playwright install')) {
        logs.push({
          level: 'error',
          message: 'Computer Use requires browser infrastructure that is not available in this environment.',
          timestamp: new Date(),
        });
        return {
          success: false,
          error: `Computer Use is not available in this deployment environment.

This feature requires Playwright browsers to be installed, which aren't available in serverless environments (like Vercel).

To use Computer Use, you need one of these options:
1. Run prpht locally with \`npx playwright install chromium\`
2. Deploy to a container-based environment (Docker, Railway, etc.)
3. Use a cloud browser service (Browserless.io, etc.)

For now, consider using JavaScript/TypeScript steps with the fetch API for web automation tasks.`,
        };
      }
      // Re-throw other errors
      throw browserError;
    }
    
    // Create browser context with stealth features
    browserContext = await browser.newContext({
      viewport: { width: 1920, height: 1080 },
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      extraHTTPHeaders: {
        'Accept-Language': 'en-US,en;q=0.9',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8',
        'Accept-Encoding': 'gzip, deflate, br',
        'Connection': 'keep-alive',
        'Upgrade-Insecure-Requests': '1',
        'Sec-Fetch-Dest': 'document',
        'Sec-Fetch-Mode': 'navigate',
        'Sec-Fetch-Site': 'none',
        'Sec-Fetch-User': '?1',
        'Cache-Control': 'max-age=0',
      },
    });
    
    page = await browserContext.newPage();
    
    // Override navigator.webdriver and other automation flags
    await page.addInitScript(() => {
      // Remove webdriver flag (most important for bot detection)
      Object.defineProperty(navigator, 'webdriver', {
        get: () => false,
      });
      
      // Override chrome object (Playwright exposes this)
      (window as any).chrome = {
        runtime: {},
        loadTimes: function() {},
        csi: function() {},
        app: {},
      };
      
      // Override plugins to look more realistic
      Object.defineProperty(navigator, 'plugins', {
        get: () => [1, 2, 3, 4, 5],
      });
      
      // Override languages
      Object.defineProperty(navigator, 'languages', {
        get: () => ['en-US', 'en'],
      });
      
      // Override permissions
      const originalQuery = window.navigator.permissions.query;
      window.navigator.permissions.query = (parameters: any) => (
        parameters.name === 'notifications' ?
          Promise.resolve({ state: Notification.permission } as PermissionStatus) :
          originalQuery(parameters)
      );
      
      // Override getBattery if it exists (some sites check this)
      if ('getBattery' in navigator) {
        (navigator as any).getBattery = () => Promise.resolve({
          charging: true,
          chargingTime: 0,
          dischargingTime: Infinity,
          level: 1,
        });
      }
      
      // Hide automation indicators
      Object.defineProperty(navigator, 'hardwareConcurrency', {
        get: () => 8, // Common CPU count
      });
      
      Object.defineProperty(navigator, 'deviceMemory', {
        get: () => 8, // Common RAM in GB
      });
      
      // Override connection API (some sites check this)
      if ('connection' in navigator) {
        Object.defineProperty(navigator, 'connection', {
          get: () => ({
            effectiveType: '4g',
            rtt: 50,
            downlink: 10,
            saveData: false,
          }),
        });
      }
      
      // Override WebGL vendor/renderer (can reveal headless)
      const getParameter = WebGLRenderingContext.prototype.getParameter;
      WebGLRenderingContext.prototype.getParameter = function(parameter: number) {
        if (parameter === 37445) { // UNMASKED_VENDOR_WEBGL
          return 'Intel Inc.';
        }
        if (parameter === 37446) { // UNMASKED_RENDERER_WEBGL
          return 'Intel Iris OpenGL Engine';
        }
        return getParameter.call(this, parameter);
      };
    });
    
    logs.push({
      level: 'info',
      message: 'Stealth features applied: webdriver flag hidden, realistic user agent set',
      timestamp: new Date(),
    });
    
    // Extract URL from instruction if not provided in metadata
    let targetUrl = context.url;
    if (!targetUrl) {
      // Try to extract URL from instruction (common pattern: "Navigate to https://...")
      const urlMatch = instruction.match(/https?:\/\/[^\s"']+/i);
      if (urlMatch) {
        targetUrl = urlMatch[0];
        logs.push({
          level: 'info',
          message: `Extracted URL from instruction: ${targetUrl}`,
          timestamp: new Date(),
        });
      }
    }
    
    // Navigate to URL if provided or extracted
    if (targetUrl) {
      logs.push({
        level: 'info',
        message: `Navigating to ${targetUrl}`,
        timestamp: new Date(),
      });
      try {
        // Use 'domcontentloaded' instead of 'networkidle' for more reliable navigation
        // 'networkidle' can timeout on sites with continuous network activity (like Google)
        const response = await page.goto(targetUrl, { 
          waitUntil: 'domcontentloaded', 
          timeout: 30000 
        });
        
        // Log response details for debugging
        if (response) {
          logs.push({
            level: 'info',
            message: `Navigation response: ${response.status()} ${response.statusText()}`,
            timestamp: new Date(),
          });
        }
        
        // Wait a bit for any dynamic content to load
        await page.waitForTimeout(2000);
        
        // Check if page actually loaded content
        const pageTitle = await page.title();
        const pageUrl = page.url();
        const bodyText = await page.evaluate(() => document.body?.innerText?.substring(0, 200) || '');
        
        logs.push({
          level: 'info',
          message: `Page loaded - Title: "${pageTitle}", URL: ${pageUrl}, Body preview: ${bodyText.substring(0, 100)}...`,
          timestamp: new Date(),
        });
        
        if (!pageTitle && !bodyText.trim()) {
          logs.push({
            level: 'warn',
            message: 'Page appears to be blank - may be blocked or still loading',
            timestamp: new Date(),
          });
        }
      } catch (navError: any) {
        logs.push({
          level: 'error',
          message: `Navigation failed: ${navError.message}. URL: ${targetUrl}`,
          timestamp: new Date(),
          data: { error: navError.message, stack: navError.stack },
        });
        // Continue - page might still be usable, but log the error
      }
    } else {
      logs.push({
        level: 'warn',
        message: 'No URL provided in metadata or instruction. Starting from blank page.',
        timestamp: new Date(),
      });
    }
    
    // Main interaction loop
    let iteration = 0;
    let lastScreenshot: string | null = null;
    let resultData: any = null;
    /** Short summary of last executed action (e.g. "Typed: Jane Doe") so AI knows what to do next. */
    let lastActionSummary: string | null = null;
    /** Page data from read action, for AI to reference when extracting */
    let readPageData: any = null;
    
    while (iteration < maxIterations) {
      // Check timeout
      if (Date.now() - startTime > timeout) {
        throw new Error(`Computer Use timeout after ${timeout}ms`);
      }
      
      iteration++;
      logs.push({
        level: 'info',
        message: `Computer Use iteration ${iteration}/${maxIterations}`,
        timestamp: new Date(),
      });
      
      // Capture screenshot
      const screenshot = await captureScreenshot(page);
      lastScreenshot = screenshot;
      
      // Check page state before sending to AI
      const pageState = await page.evaluate(() => {
        return {
          title: document.title,
          url: window.location.href,
          bodyTextLength: document.body?.innerText?.length || 0,
          hasContent: (document.body?.innerText?.trim().length || 0) > 0,
          readyState: document.readyState,
        };
      });
      
      logs.push({
        level: 'info',
        message: `Iteration ${iteration} - Page state: title="${pageState.title}", url=${pageState.url}, bodyText=${pageState.bodyTextLength} chars, readyState=${pageState.readyState}`,
        timestamp: new Date(),
      });
      
      // Store screenshot in logs (limit to last 5)
      if (iteration <= 5) {
        logs.push({
          level: 'debug',
          message: `Screenshot captured (iteration ${iteration})`,
          timestamp: new Date(),
          data: { screenshotBase64: screenshot.substring(0, 100) + '...' }, // Just preview
        });
      }
      
      // Build prompt for AI vision
      const systemPrompt = `You are controlling a web browser to complete a task. Analyze the screenshot and return a JSON action object.

IMPORTANT: Only use "complete" when the ENTIRE task is finished. Do not mark complete just because you've navigated to a page - you must complete ALL steps in the task (e.g., if the task says "search for X", you must actually perform the search and extract results, not just navigate to the search page).

Available actions:
- { "type": "click", "x": number, "y": number } - Click at coordinates
- { "type": "type", "text": "string" } - Type text (into focused element)
- { "type": "press", "key": "Enter" } - Press a key (Enter, Tab, Escape, etc.). Use AFTER typing to submit forms/searches.
- { "type": "scroll", "direction": "up" | "down" } - Scroll page
- { "type": "wait", "ms": number } - Wait for milliseconds
- { "type": "read" } - Get all page links with coordinates {x, y}. Use your vision to filter which links are articles (center content area) vs navigation (sidebars/headers).
- { "type": "complete", "result": {...} } - Task complete, return result data (ONLY when ALL steps are done). For extraction tasks, return filtered links from read data.

SEARCH CRITICAL: For search (Google, etc.): 1) click search box, 2) type query, 3) press Enter. Return ONE action per response.
- After typing in a search box, your NEXT action MUST be { "type": "press", "key": "Enter" }. Typing alone does NOT submit.
- Do NOT repeat click-then-type in a loop. If you just typed the query and the page looks the same, press Enter next.

DATA EXTRACTION - USE VISION TO REASON: When the task asks you to "extract" or "get" data (e.g., "get top 5 articles", "extract search results"):
1. First, navigate/search to get to the page with the data
2. Wait for the page to load (scroll if needed to see content)
3. Use { "type": "read" } to get all page links with coordinates
4. **CRITICAL: Use your vision to filter the read data:**
   - Look at the screenshot: You can SEE articles in the main content area (headlines, images, descriptions)
   - You can SEE navigation in sidebars/headers (different visual position, different styling)
   - Look at the read data links - each has coordinates {x, y} and text/url
   - **Match what you SEE visually with the link coordinates:**
     * Articles are in the center/main content area (you can see this in the screenshot)
     * Navigation is in sidebars/headers (you can see this too)
     * Match the X coordinates: articles are typically in center (e.g., x: 400-1200), navigation in left sidebar (x: 0-300)
   - Filter the read data: Select only links whose coordinates match where you SEE articles in the screenshot
5. Return { "type": "complete", "result": { "articles": [...] } } with the filtered links from read data
   - Each article should have: { "title": "link text", "url": "link url", "snippet": "nearby text if available", "source": "publication name if visible" }
- **DO NOT use readAt or coordinates** - just filter the read data using visual reasoning
- **Example:** On Google News, you SEE articles in center (x ~600-1000), navigation "Top stories" in left sidebar (x ~50-200). Filter read data to only include links with x coordinates matching the center area.

RECAPTCHA HANDLING: If you see a reCAPTCHA challenge (checkbox with "I'm not a robot" or image selection like "Select all traffic lights"):
- You CAN use image recognition to identify and click the correct images/checkboxes.
- For image challenges: Look at each image, identify what it shows (e.g., "traffic light", "crosswalk", "bus"), and click the ones that match the prompt.
- For checkbox: Click the "I'm not a robot" checkbox.
- IMPORTANT: Even if you correctly identify images, reCAPTCHA may still block due to behavioral detection. This is a limitation of automated browsers.
- If reCAPTCHA keeps appearing or blocking, the task may not be completable via automation. Return { "type": "complete", "result": { "error": "reCAPTCHA blocking automation", "note": "Site requires human verification" } }.

Return ONLY a valid JSON object. No explanation, just the JSON.`;

      // Include last action and read data so AI knows what was just done
      let contextLines = '';
      if (lastActionSummary) {
        contextLines += `\nLast action: ${lastActionSummary}.`;
        if (lastActionSummary.includes('typed in a search box')) {
          contextLines += ` Respond with { "type": "press", "key": "Enter" } next.`;
        }
      }
      // Include read page data if available - AI uses vision to filter which links are articles
      if (readPageData && readPageData.links && Array.isArray(readPageData.links)) {
        // Show links with coordinates - AI matches visual positions with coordinates
        const linksList = readPageData.links.map((link: any, idx: number) => 
          `${idx + 1}. "${link.text || '(no text)'}" | x:${link.coordinates?.x || '?'} y:${link.coordinates?.y || '?'} | ${(link.url || '').substring(0, 100)}`
        ).slice(0, 50).join('\n');
        
        contextLines += `\n\nPage links from read action (${readPageData.links.length} total):\n${linksList}\n\nCRITICAL: Use your vision on the screenshot above to identify which links are articles:\n- Articles are in the MAIN CONTENT AREA (center of page) - you can SEE headlines, images, descriptions\n- Navigation is in SIDEBARS/HEADERS (left/right edges, top) - you can SEE it's in different positions\n- Match the X coordinates: Articles typically x: 300-1200 (center), Navigation x: 0-300 (left sidebar) or x: 1200+ (right sidebar)\n- Filter the links above to only include those whose coordinates match where you SEE articles in the screenshot\n- Then return { "type": "complete", "result": { "articles": [filtered links with title, url, snippet] } }`;
      }
      
      const userMessage = iteration === 1
        ? `Task: ${instruction}\n\nHere is the current screen:`
        : `Task: ${instruction}\n\nContinue working on this task.${contextLines}\n\nHere is the current screen:`;
      
      // Call AI vision API
      let message;
      try {
        message = await anthropic.messages.create({
          model: 'claude-sonnet-4-5-20250929', // Use vision-capable model (latest Sonnet 4.5)
          max_tokens: 1024,
          system: systemPrompt,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: userMessage,
                },
                {
                  type: 'image',
                  source: {
                    type: 'base64',
                    media_type: 'image/png',
                    data: screenshot,
                  },
                },
              ],
            },
          ],
        });
      } catch (apiError: any) {
        // Log detailed error information
        const errorDetails = {
          message: apiError.message,
          status: apiError.status,
          statusText: apiError.statusText,
          error: apiError.error,
          type: apiError.type,
          name: apiError.name,
        };
        
        logs.push({
          level: 'error',
          message: `Anthropic API error: ${apiError.message || 'Unknown error'}. Status: ${apiError.status || 'N/A'}`,
          timestamp: new Date(),
          data: errorDetails,
        });
        
        // If it's a rate limit or temporary error, wait and retry once
        if (apiError.status === 429 || apiError.status === 503) {
          logs.push({
            level: 'info',
            message: 'Rate limited or service unavailable, waiting 5 seconds before retry...',
            timestamp: new Date(),
          });
          await page.waitForTimeout(5000);
          
          // Retry once
          try {
            message = await anthropic.messages.create({
              model: 'claude-sonnet-4-5-20250929',
              max_tokens: 1024,
              system: systemPrompt,
              messages: [
                {
                  role: 'user',
                  content: [
                    {
                      type: 'text',
                      text: userMessage,
                    },
                    {
                      type: 'image',
                      source: {
                        type: 'base64',
                        media_type: 'image/png',
                        data: screenshot,
                      },
                    },
                  ],
                },
              ],
            });
            logs.push({
              level: 'info',
              message: 'Retry successful after rate limit',
              timestamp: new Date(),
            });
          } catch (retryError: any) {
            throw new Error(`Anthropic API failed after retry: ${retryError.message || 'Unknown error'}. Status: ${retryError.status || 'N/A'}`);
          }
        } else {
          // For other errors, throw immediately
          throw new Error(`Anthropic API error: ${apiError.message || 'Unknown error'}. Status: ${apiError.status || 'N/A'}. Error type: ${apiError.type || 'N/A'}`);
        }
      }
      
      // Extract text from response
      const responseText = message.content
        .filter((block): block is { type: 'text'; text: string } => block.type === 'text')
        .map(block => block.text)
        .join('\n');
      
      logs.push({
        level: 'debug',
        message: `AI response: ${responseText.substring(0, 200)}${responseText.length > 200 ? '...' : ''}`,
        timestamp: new Date(),
      });
      
      // Parse action from response
      const action = parseActionResponse(responseText);
      
      if (!action) {
        logs.push({
          level: 'warn',
          message: `Could not parse action from response: ${responseText.substring(0, 200)}`,
          timestamp: new Date(),
        });
        
        // Try to continue with a simple wait
        await page.waitForTimeout(1000);
        continue;
      }
      
      // Check if task is complete
      if (action.type === 'complete') {
        // AI extracts data using vision and returns it in action.result
        resultData = action.result || {
          url: page.url(),
          title: await page.title(),
          completed: true,
        };
        
        logs.push({
          level: 'info',
          message: 'Computer Use task completed',
          timestamp: new Date(),
          data: resultData,
        });
        break;
      }
      
      // Execute the action
      const actionSuccess = await executeAction(page, action, logs);
      
      // If read action succeeded, store the read data for AI to use in next iteration
      if (actionSuccess && action.type === 'read' && (action as any).readData) {
        readPageData = (action as any).readData;
        logs.push({
          level: 'info',
          message: `Page data read (${readPageData.links?.length || 0} links). Use vision to filter articles from navigation.`,
          timestamp: new Date(),
        });
      }
      
      if (actionSuccess) {
        if (action.type === 'click' && action.x != null && action.y != null) {
          lastActionSummary = `Clicked at (${action.x}, ${action.y})`;
        } else if (action.type === 'type' && action.text) {
          lastActionSummary = `Typed: ${action.text.length > 40 ? action.text.slice(0, 40) + '...' : action.text}`;
        } else if (action.type === 'press' && action.key) {
          lastActionSummary = `Pressed ${action.key}`;
        } else if (action.type === 'scroll' && action.direction) {
          lastActionSummary = `Scrolled ${action.direction}`;
        } else if (action.type === 'navigate' && action.url) {
          lastActionSummary = `Navigated to ${action.url}`;
        } else if (action.type === 'wait') {
          lastActionSummary = `Waited ${action.ms ?? 1000}ms`;
        } else if (action.type === 'read') {
          lastActionSummary = `Read page data (${readPageData?.links?.length || 0} links). Filter articles using vision - match coordinates with visual positions.`;
        } else {
          lastActionSummary = null;
        }
      } else {
        logs.push({
          level: 'warn',
          message: `Action execution failed or incomplete: ${JSON.stringify(action)}`,
          timestamp: new Date(),
        });
        lastActionSummary = null;
      }
      
      // Wait a bit after action for page to update (randomized: 300-700ms to mimic human behavior)
      await page.waitForTimeout(300 + Math.random() * 400);
    }
    
    // Check if we hit max iterations
    if (iteration >= maxIterations && !resultData) {
      return {
        success: false,
        error: `Max iterations (${maxIterations}) reached. Task may not be complete.`,
        output: {
          url: page.url(),
          title: await page.title(),
          iterations: iteration,
        },
      };
    }
    
    // Extract final result if not already set
    if (!resultData) {
      resultData = {
        url: page.url(),
        title: await page.title(),
        completed: true,
        iterations: iteration,
      };
    }
    
    return {
      success: true,
      output: resultData,
    };
    
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    logs.push({
      level: 'error',
      message: `Computer Use error: ${errorMessage}`,
      timestamp: new Date(),
      data: { error: errorMessage, stack: error instanceof Error ? error.stack : undefined },
    });
    
    return {
      success: false,
      error: errorMessage,
    };
    
  } finally {
    // Always clean up browser
    try {
      if (page) await page.close();
      if (browserContext) await browserContext.close();
      if (browser) await browser.close();
      
      logs.push({
        level: 'info',
        message: 'Browser closed',
        timestamp: new Date(),
      });
    } catch (cleanupError) {
      logs.push({
        level: 'warn',
        message: `Error closing browser: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`,
        timestamp: new Date(),
      });
    }
  }
}
