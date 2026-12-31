/**
 * Generates executable JavaScript code from template step configurations
 * 
 * IMPORTANT: All generated code must use getStepData('Step Name') to access
 * previous step outputs. The sandbox does NOT provide a `previousSteps` array.
 * 
 * 🚫 NEVER use `previousStep` as a variable - it does NOT exist in the sandbox!
 * Always use: const data = getStepData('Step Name');
 */

export interface StepConfig {
  type: string;
  config: Record<string, unknown>;
}

export interface GeneratedStep {
  stepName: string;
  description: string;
  code: string;
  language: string;
}

/**
 * Context about previous steps in the workflow
 */
export interface StepContext {
  previousStepName?: string;
  allStepNames?: string[];
}

/**
 * Generate executable JavaScript code for a template step
 * @param step - The step configuration from the template
 * @param userValues - User-provided values for template variables
 * @param context - Optional context about previous steps (for getStepData references)
 */
export function generateStepCode(
  step: StepConfig, 
  userValues: Record<string, string>,
  context?: StepContext
): GeneratedStep {
  const prevStep = context?.previousStepName;
  
  // Pass previous step name to config for steps that need it
  if (prevStep && step.config) {
    step.config.previousStepName = prevStep;
  }
  
  switch (step.type) {
    case 'send_sms':
      return generateSMSStep(step.config, userValues);
    case 'send_email':
      return generateEmailStep(step.config, userValues, prevStep);
    case 'ai_generate':
    case 'ai_process':
      return generateAIStep(step.config, userValues);
    case 'fetch_data':
      return generateFetchStep(step.config, userValues);
    case 'notify':
      return generateNotifyStep(step.config, userValues, prevStep);
    case 'check_birthdays':
      return generateCheckBirthdaysStep(step.config, userValues);
    case 'generate_message':
      return generateMessageStep(step.config, userValues, prevStep);
    case 'aggregate_spending':
      return generateAggregateSpendingStep(step.config, userValues);
    case 'ai_commentary':
      return generateAICommentaryStep(step.config, userValues, prevStep);
    case 'get_weather':
      return generateWeatherStep(step.config, userValues);
    case 'ai_outfit':
      return generateOutfitStep(step.config, userValues, prevStep);
    case 'monitor_social':
      return generateMonitorSocialStep(step.config, userValues);
    case 'get_stock_price':
      return generateGetStockPriceStep(step.config, userValues);
    case 'check_condition':
      return generateCheckConditionStep(step.config, userValues, prevStep);
    case 'scrape_twitter':
      return generateScrapeTwitterStep(step.config, userValues);
    case 'ai_summarize':
      return generateAISummarizeStep(step.config, userValues, prevStep);
    case 'ai_analysis':
      return generateAIAnalysisStep(step.config, userValues, prevStep);
    default:
      return generateGenericStep(step, userValues);
  }
}

function substituteValue(value: unknown, userValues: Record<string, string>): unknown {
  if (typeof value === 'string') {
    // Handle Var suffix (e.g., "phoneVar" -> userValues.phone)
    if (value.endsWith('Var')) {
      const key = value.slice(0, -3);
      return userValues[key] || value;
    }
    // Handle template strings like {{email}}
    return value.replace(/\{\{(\w+)\}\}/g, (_, key) => userValues[key] || '');
  }
  return value;
}

function generateSMSStep(config: Record<string, unknown>, userValues: Record<string, string>): GeneratedStep {
  const phoneVar = config.toVar as string || config.phoneVar as string || 'phone';
  const emailVar = config.emailVar as string || 'email';
  const channelVar = config.channelVar as string || 'delivery_channel';
  
  // Get the selected channel(s) - delivery_channels may be comma-separated or a Set
  const channelRaw = userValues[channelVar] || 'sms';
  const channels = channelRaw.includes(',') ? channelRaw.split(',').map(c => c.trim()) : [channelRaw];
  const primaryChannel = channels[0]; // Use first selected channel
  
  // Get phone and email separately - use correct recipient based on channel
  const phone = userValues[phoneVar] || userValues['phone'] || '';
  const email = userValues[emailVar] || userValues['email'] || '';
  
  // Validate we have the right recipient for the channel
  const recipient = primaryChannel === 'email' ? email : phone;
  
  if (!recipient) {
    console.warn(`[StepGenerator] No recipient found for channel ${primaryChannel}. Phone: ${phone}, Email: ${email}`);
  }
  
  const messagePool = config.messagePool as string[] || ['Hello!'];
  const tone = userValues.ai_tone || userValues.tone || 'friendly';
  const examples = userValues.ai_examples || '';
  
  const code = `
// Send Message Step (Channel: ${primaryChannel})
// Available recipients: phone="${phone}", email="${email}"
const phoneRecipient = "${phone}";
const emailRecipient = "${email}";
const channel = "${primaryChannel}";
const messagePool = ${JSON.stringify(messagePool, null, 2)};
const tone = "${tone}";
const examples = ${JSON.stringify(examples)};

// Select a random message or generate one
let message;
if (examples && examples.trim()) {
  // Generate a message inspired by the examples
  const result = await callAI({
    prompt: \`Generate a short, \${tone} text message similar in style to these examples: \${examples}. Keep it under 160 characters.\`
  });
  message = result.text;
} else {
  // Pick from the message pool
  message = messagePool[Math.floor(Math.random() * messagePool.length)];
}

if (channel === 'sms') {
  // Validate phone number
  if (!phoneRecipient || phoneRecipient.length < 5) {
    throw new Error('No valid phone number provided for SMS. Got: ' + phoneRecipient);
  }
  
  // Note: Test mode notification suppression is handled at the sandbox level
  // based on step.metadata.suppressTestNotifications or prophecy.settings.suppressTestNotifications
  
  // Use Twilio integration
  const twilio = await integrations.twilio;
  if (!twilio) {
    throw new Error('Twilio integration not found. Please connect Twilio in Settings.');
  }
  
  await twilio.messages.create({
    body: message,
    to: phoneRecipient,
    from: twilio.phoneNumber
  });
  
  return { 
    sent: true, 
    channel: 'sms', 
    recipient: phoneRecipient, 
    message,
    _display: {
      type: 'message',
      headline: '📱 SMS Sent',
      preview: message,
      content: \`Sent to \${phoneRecipient}: "\${message}"\`,
      deliveredTo: 'sms'
    }
  };
} 

if (channel === 'slack') {
  // Note: Test mode notification suppression is handled at the sandbox level
  // based on step.metadata.suppressTestNotifications or prophecy.settings.suppressTestNotifications
  
  // Use Slack integration
  const slack = await integrations.slack;
  if (!slack) {
    throw new Error('Slack integration not found. Please connect Slack in Settings.');
  }
  
  await slack.chat.postMessage({
    channel: '#general', // TODO: Make configurable or use recipient if it looks like a channel
    text: \`To Mom: \${message}\`
  });
  
  return { 
    sent: true, 
    channel: 'slack', 
    recipient: '#general', 
    message,
    _display: {
      type: 'message',
      headline: '💬 Slack Sent',
      preview: message,
      content: \`Sent to Slack: "\${message}"\`,
      deliveredTo: 'slack'
    }
  };
}

if (channel === 'email') {
  // Validate email address
  if (!emailRecipient || !emailRecipient.includes('@')) {
    throw new Error('No valid email address provided. Got: ' + emailRecipient);
  }
  
  // Use built-in Email
  await sendEmail({
    to: emailRecipient,
    subject: "Thinking of you!",
    html: \`<p>\${message}</p>\`
  });
  
  return { 
    sent: true, 
    channel: 'email', 
    recipient: emailRecipient, 
    message,
    _display: {
      type: 'message',
      headline: '📧 Email Sent',
      preview: message,
      content: \`Sent to \${emailRecipient}: "\${message}"\`,
      deliveredTo: 'email'
    }
  };
}

// Fallback / Simulation (WhatsApp, etc not implemented yet)
const fallbackRecipient = channel === 'email' ? emailRecipient : phoneRecipient;
return {
  sent: true,
  channel: channel,
  recipient: fallbackRecipient,
  message,
  simulation: true,
  note: "Message simulated (no integration connected for " + channel + ")",
  _display: {
    type: 'message',
    headline: \`📱 \${channel} (Simulated)\`,
    preview: message,
    content: \`[Simulation] would send to \${fallbackRecipient} via \${channel}: "\${message}"\`,
    deliveredTo: null
  }
};
`.trim();

  return {
    stepName: 'Send Message',
    description: `Send message via ${primaryChannel}`,
    code,
    language: 'javascript',
  };
}

function generateEmailStep(
  config: Record<string, unknown>, 
  userValues: Record<string, string>,
  previousStepName?: string
): GeneratedStep {
  const to = substituteValue(config.to || config.toVar, userValues) as string || userValues.email || '';
  const subject = substituteValue(config.subject, userValues) as string || 'Notification';
  const body = substituteValue(config.body, userValues) as string || '';
  const stepName = config.name as string || 'Send Email';
  
  // Check if we need to iterate over emails from previous step
  const iterateOverEmails = config.iterateOverEmails === true;
  
  // Reference the specific previous step if we know it
  const prevStepRef = previousStepName ? `getStepData('${previousStepName}')` : 'null';
  
  let code = '';
  
  if (iterateOverEmails) {
    // Use previousStepName from context if available, otherwise try to infer from config
    const prevStep = previousStepName || (config.previousStepName as string) || 'Analyze & Decide: Archive or Respond';
    
    // Iterate over emails and send replies
    code = `
// ${stepName}
// Get analysis results from previous step
const analysisData = getStepData('${prevStep}');
if (!analysisData || !analysisData.emails) {
  return {
    replied: 0,
    message: 'No email analysis data found'
  };
}

// Filter emails that need responses
const emailsToRespond = analysisData.emails.filter(e => e.action === 'respond');

if (emailsToRespond.length === 0) {
  return {
    replied: 0,
    message: 'No emails need responses'
  };
}

// Send replies to each email
const results = [];
for (const email of emailsToRespond) {
  try {
    await sendEmail({
      to: email.from,
      subject: \`Re: \${email.subject}\`,
      html: \`<p>\${email.response}</p>\`
    });
    
    results.push({
      emailId: email.id,
      to: email.from,
      subject: email.subject,
      sent: true
    });
  } catch (error) {
    console.error(\`Failed to send reply to \${email.from}:\`, error);
    results.push({
      emailId: email.id,
      to: email.from,
      sent: false,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}

return {
  replied: results.filter(r => r.sent).length,
  failed: results.filter(r => !r.sent).length,
  emailIds: results.map(r => r.emailId),
  results: results
};
`.trim();
  } else {
    // Single email send (original behavior)
    code = `
// ${stepName}
const to = "${to}";
const subject = "${subject}";
let body = ${JSON.stringify(body)};

// If body is empty, use previous step output
if (!body) {
  const previousData = ${prevStepRef};
  if (previousData) {
    body = typeof previousData === 'string' 
      ? previousData 
      : (previousData.output || previousData.message || JSON.stringify(previousData, null, 2));
  }
}

await sendEmail({
  to,
  subject,
  html: body,
});

return {
  emailSent: body,
  to,
  subject,
  status: 'sent',
};
`.trim();
  }

  return {
    stepName: stepName,
    description: iterateOverEmails ? 'Send replies to multiple emails' : `Send email to ${to}`,
    code,
    language: 'javascript',
  };
}

function generateAIStep(config: Record<string, unknown>, userValues: Record<string, string>): GeneratedStep {
  // Check for prompt first (used by templates), then intent, then description
  const promptTemplate = config.prompt as string;
  const intent = config.intent as string || userValues.description || 'Process data';
  const tone = userValues.ai_tone || config.tone as string || 'helpful';
  
  // If we have a prompt template, substitute user values and use it directly
  // Otherwise, build prompt from intent
  let promptCode: string;
  if (promptTemplate) {
    // Substitute template variables like {{event}} with user values
    const substitutedPrompt = substituteValue(promptTemplate, userValues) as string;
    promptCode = JSON.stringify(substitutedPrompt);
  } else {
    // Legacy: build prompt from intent
    promptCode = `\`\${${JSON.stringify(intent)}}

Please respond in a ${tone} tone. Be concise and actionable.\``;
  }
  
  const code = `
// AI Processing Step
const prompt = ${promptCode};

// Generate response using built-in AI
const result = await callAI({ prompt });

return {
  output: result.text,
  summary: result.text.split('\\n')[0].slice(0, 100),
  _display: {
    type: 'text',
    headline: result.text.split('\\n')[0].slice(0, 60),
    preview: result.text.slice(0, 200),
    content: result.text
  }
};
`.trim();

  const stepName = config.name as string || 'AI Process';
  const description = promptTemplate 
    ? (substituteValue(promptTemplate, userValues) as string).slice(0, 100)
    : intent.slice(0, 100);

  return {
    stepName,
    description,
    code,
    language: 'javascript',
  };
}

// Helper function to infer OAuth provider from URL
function inferProviderFromUrl(url: string): string {
  if (url.includes('gmail.googleapis.com')) return 'gmail';
  if (url.includes('googleapis.com')) return 'google';
  if (url.includes('slack.com')) return 'slack';
  if (url.includes('github.com')) return 'github';
  if (url.includes('notion.so') || url.includes('notionapi.com')) return 'notion';
  if (url.includes('hubapi.com')) return 'hubspot';
  // Default fallback
  return 'oauth';
}

function generateFetchStep(config: Record<string, unknown>, userValues: Record<string, string>): GeneratedStep {
  const url = substituteValue(config.url, userValues) as string || '';
  const method = (config.method as string || 'GET').toUpperCase();
  const stepName = config.name as string || 'Fetch Data';
  const previousStepName = config.previousStepName as string;
  
  // Determine if OAuth is needed - check config or infer from URL
  const oauthProvider = config.oauthProvider as string || config.integrationProvider as string;
  const needsOAuth = oauthProvider || config.requiresOAuth === true;
  
  // Determine if we need to extract data from previous step for batch operations
  const extractFromPrevious = config.extractFromPreviousStep as string;
  const extractPath = config.extractPath as string; // e.g., "emails.filter(e => e.action === 'archive').map(e => e.id)"
  
  // Use previousStepName from context if available
  const prevStep = previousStepName || (config.previousStepName as string);
  
  let code = '';
  
  if (needsOAuth || oauthProvider) {
    // OAuth-protected API call
    const provider = oauthProvider || inferProviderFromUrl(url);
    
    if (extractFromPrevious && prevStep) {
      // Batch operation with IDs from previous step
      code = `
// ${stepName}
// Get OAuth token for ${provider}
const token = await getToken('${provider}');
if (!token) {
  throw new Error('${provider} integration not found. Please connect ${provider} in Settings.');
}

// Get data from previous step
const previousData = getStepData('${prevStep}');
${extractPath 
  ? `const itemIds = previousData?.${extractPath} || [];`
  : extractFromPrevious.includes('.')
  ? `const itemIds = previousData?.${extractFromPrevious} || [];`
  : `const itemIds = previousData?.${extractFromPrevious} || [];`}

if (itemIds.length === 0) {
  return {
    processed: 0,
    message: 'No items to process'
  };
}

// Make batch API call
const response = await fetch('${url}', {
  method: '${method}',
  headers: {
    'Authorization': \`Bearer \${token}\`,
    'Content-Type': 'application/json'
  },
  body: JSON.stringify(${config.body 
    ? `{ ...${JSON.stringify(config.body)}, ids: itemIds }`
    : `{ ids: itemIds }`})
});

if (!response.ok) {
  const error = await response.text();
  throw new Error(\`API error: \${response.status} - \${error}\`);
}

const result = await response.json();

return {
  processed: itemIds.length,
  itemIds: itemIds,
  success: true,
  data: result
};
`.trim();
    } else {
      // Standard OAuth API call
      code = `
// ${stepName}
// Get OAuth token for ${provider}
const token = await getToken('${provider}');
if (!token) {
  throw new Error('${provider} integration not found. Please connect ${provider} in Settings.');
}

const response = await fetch('${url}', {
  method: '${method}',
  headers: {
    'Authorization': \`Bearer \${token}\`,
    'Content-Type': 'application/json'
  }${method === 'POST' && config.body ? `,
  body: JSON.stringify(${JSON.stringify(config.body)})` : ''}
});

if (!response.ok) {
  const error = await response.text();
  throw new Error(\`API error: \${response.status} - \${error}\`);
}

const fetchedData = await response.json();

return {
  data: fetchedData,
  fetchedAt: new Date().toISOString()
};
`.trim();
    }
  } else {
    // Non-OAuth API call (original behavior)
    code = `
// ${stepName}
const url = "${url}";

const response = await fetch(url${method !== 'GET' ? `, {
  method: '${method}'${config.body ? `,
  body: JSON.stringify(${JSON.stringify(config.body)})` : ''}
}` : ''});
const fetchedData = await response.json();

return {
  data: fetchedData,
  fetchedAt: new Date().toISOString(),
};
`.trim();
  }
  

  return {
    stepName: stepName,
    description: `Fetch data from ${url}`,
    code,
    language: 'javascript',
  };
}

function generateNotifyStep(
  config: Record<string, unknown>, 
  userValues: Record<string, string>,
  previousStepName?: string
): GeneratedStep {
  // Use config vars if provided, fall back to common defaults
  const channelsVarName = config.channelsVar as string || 'delivery_channels';
  const emailVarName = config.emailVar as string || 'email';
  
  // Parse channels - handle both comma-separated string and single value
  const channelsRaw = userValues[channelsVarName] || 'push';
  const channels = channelsRaw.includes(',') ? channelsRaw.split(',').map(c => c.trim()) : [channelsRaw];
  
  // Get email - try var name from config first, then common alternatives
  const email = userValues[emailVarName] || userValues.email || userValues.recipient_email || '';
  
  const subject = substituteValue(config.subject, userValues) as string || 'Prophecy Notification';
  const conditional = config.conditional as boolean || false;
  
  // Reference the specific previous step
  const prevStepRef = previousStepName ? `getStepData('${previousStepName}')` : 'null';
  
  // Generate conditional check code if needed
  const conditionalCheck = conditional ? `
// Check if condition was met (for conditional notifications like stock alerts)
if (previousData && previousData.conditionMet === false) {
  console.log('Condition not met, skipping notification');
  return { 
    notified: false, 
    reason: previousData.reason || 'Condition not met',
    _display: {
      type: 'data',
      headline: '⏳ Monitoring...',
      preview: previousData.reason || 'Condition not met yet',
      content: previousData.reason,
      deliveredTo: null
    }
  };
}
` : '';

  const code = `
// Notification Step
const channels = ${JSON.stringify(channels)};
const recipientEmail = "${email}";

// Get message content from previous step
const previousData = ${prevStepRef};
${conditionalCheck}
let message = 'Notification';
let subject = "${subject}";

if (previousData) {
  // Build message from previous step data
  // Check for _display protocol first
  if (previousData._display && previousData._display.headline) {
    message = previousData._display.content || previousData._display.preview || previousData._display.headline;
  } else if (previousData.reason) {
    message = previousData.reason;
  } else if (previousData.output) {
    message = previousData.output;
  } else if (previousData.message) {
    message = previousData.message;
  } else if (previousData.commentary) {
    message = previousData.commentary;
  } else if (typeof previousData === 'string') {
    message = previousData;
  } else {
    message = JSON.stringify(previousData, null, 2);
  }
}

const results = [];
const deliveredTo = [];

for (const channel of channels) {
  try {
    if (channel === 'push') {
      // Push notification (Desktop/Mobile)
      await prpht.notifyUser({
        title: subject,
        message: typeof message === 'string' ? message : (message.headline || 'Notification'),
        type: 'info',
        data: {
          prophecyId: prpht.prophecyId,
          stepName: 'Send Notification',
          channel: 'push',
          ...((typeof message === 'object') ? message : { content: message })
        }
      });
      console.log('Push notification sent');
      results.push({ channel: 'push', sent: true });
      deliveredTo.push('push');
    } else if (channel === 'email') {
      // Validate email before sending
      if (!recipientEmail || !recipientEmail.includes('@')) {
        console.error('Invalid or missing email address:', recipientEmail);
        results.push({ channel: 'email', sent: false, error: 'Invalid or missing email address' });
        continue;
      }
      
      await sendEmail({
        to: recipientEmail,
        subject: subject,
        html: \`<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px;">
          <div style="background: linear-gradient(135deg, #0a0a0f 0%, #1a1a2e 100%); border-radius: 12px; padding: 24px; border: 1px solid rgba(0,255,65,0.2);">
            <h2 style="color: #00ff41; margin: 0 0 16px 0; font-size: 20px;">\${subject}</h2>
            <div style="color: #f2f2ff; font-size: 16px; line-height: 1.6;">
              \${typeof message === 'string' ? message : JSON.stringify(message, null, 2)}
            </div>
          </div>
          <p style="color: #6b6b80; font-size: 12px; margin-top: 20px; text-align: center;">
            Sent by <a href="https://prophecystack.com" style="color: #00ff41; text-decoration: none;">ProphecyStack</a>
          </p>
        </div>\`,
      });
      console.log('Email sent to:', recipientEmail);
      results.push({ channel: 'email', sent: true, to: recipientEmail });
      deliveredTo.push('email');
    }
  } catch (err) {
    console.error('Failed to send via channel', channel, ':', err);
    results.push({ channel, sent: false, error: err.message || String(err) });
  }
}

const successCount = results.filter(r => r.sent).length;
const failCount = results.filter(r => !r.sent).length;

return {
  notified: successCount > 0,
  message,
  channels: results,
  _display: {
    type: 'message',
    headline: successCount > 0 
      ? (deliveredTo.length === 1 ? (deliveredTo[0] === 'push' ? '🔔 Notification sent' : '📧 Email sent') : '✅ Notifications sent')
      : '❌ Notification failed',
    preview: typeof message === 'string' ? message.slice(0, 100) : 'Notification delivered',
    content: typeof message === 'string' ? message : JSON.stringify(message),
    deliveredTo: deliveredTo.length > 0 ? deliveredTo.join(', ') : null
  }
};
`.trim();

  return {
    stepName: 'Send Notification',
    description: 'Send notification via selected channels',
    code,
    language: 'javascript',
  };
}

function generateCheckBirthdaysStep(config: Record<string, unknown>, userValues: Record<string, string>): GeneratedStep {
  const sourceVar = config.sourceVar as string || 'birthday_source';
  const source = userValues[sourceVar] || 'manual';
  
  // Get manual entries if source is manual
  const manualDataKey = `${sourceVar}_data`;
  const manualData = userValues[manualDataKey] || '[]';
  
  const code = `
// Check Birthdays Step
const source = "${source}";
const today = new Date();
const todayMonth = today.getMonth() + 1;
const todayDay = today.getDate();

let birthdays = [];

if (source === 'manual') {
  // Use manually entered birthdays
  const manualEntries = ${manualData};
  birthdays = manualEntries.map(entry => ({
    name: entry.name,
    date: entry.birthday,
    month: new Date(entry.birthday).getMonth() + 1,
    day: new Date(entry.birthday).getDate(),
  }));
} else if (source === 'facebook') {
  // Facebook integration - would need OAuth token
  const fbToken = await getToken('facebook');
  // Fetch birthdays from Facebook Graph API
  console.log('Facebook birthday fetch not yet implemented');
  birthdays = [];
} else if (source === 'google-contacts') {
  // Google Contacts integration
  const googleToken = await getToken('google');
  // Fetch from Google People API
  console.log('Google Contacts birthday fetch not yet implemented');
  birthdays = [];
}

// Find today's birthdays
const todaysBirthdays = birthdays.filter(b => b.month === todayMonth && b.day === todayDay);
const hasBirthdays = todaysBirthdays.length > 0;
const birthdayNames = todaysBirthdays.map(b => b.name).join(', ');

return {
  hasBirthdays,
  birthdays: todaysBirthdays,
  allBirthdays: birthdays,
  source: source,
  // Standard Display Protocol
  _display: {
    type: hasBirthdays ? 'items' : 'data',
    headline: hasBirthdays ? \`🎂 \${todaysBirthdays.length} birthday\${todaysBirthdays.length > 1 ? 's' : ''} today!\` : '📅 No birthdays today',
    preview: hasBirthdays ? birthdayNames : 'Checked ' + birthdays.length + ' birthdays',
    content: hasBirthdays 
      ? 'Today is the birthday of: ' + birthdayNames 
      : 'No birthdays found for today. Tracking ' + birthdays.length + ' total birthdays.',
    items: hasBirthdays ? todaysBirthdays.map(b => ({
      label: b.name,
      sublabel: 'Birthday today!',
      emoji: '🎂',
      icon: 'gift.fill'
    })) : null,
    deliveredTo: null
  }
};
`.trim();

  return {
    stepName: 'Check Birthdays',
    description: `Check for birthdays from ${source}`,
    code,
    language: 'javascript',
  };
}

function generateMessageStep(
  config: Record<string, unknown>, 
  userValues: Record<string, string>,
  previousStepName?: string
): GeneratedStep {
  const messageType = config.type as string || 'general';
  const toneVar = config.toneVar as string || 'ai_tone';
  const tone = userValues[toneVar] || 'warm';
  
  // Default to 'Check Birthdays' for birthday messages if no previous step specified
  const prevStepName = previousStepName || (messageType === 'birthday_wish' ? 'Check Birthdays' : 'Previous Step');
  
  const code = `
// Generate Message Step
const messageType = "${messageType}";
const tone = "${tone}";

// Get data from the previous step using getStepData()
const previousData = getStepData('${prevStepName}') || {};

let message = '';

if (messageType === 'birthday_wish') {
  if (previousData.hasBirthdays && previousData.birthdays?.length > 0) {
    const birthday = previousData.birthdays[0];
    const result = await callAI({
      prompt: \`Generate a \${tone} birthday message for \${birthday.name}. Keep it personal and under 200 characters.\`
    });
    message = result.text;
  } else {
    message = 'No birthdays today!';
  }
} else {
  const result = await callAI({
    prompt: \`Generate a \${tone} message. Be concise.\`
  });
  message = result.text;
}

const recipientName = previousData.birthdays?.[0]?.name || 'someone';
const isNoOp = messageType === 'birthday_wish' && (!previousData.hasBirthdays || !previousData.birthdays?.length);

return {
  message,
  messageType,
  tone,
  recipient: recipientName,
  // Standard Display Protocol
  _display: {
    type: isNoOp ? 'data' : 'message',
    headline: isNoOp ? '📅 No birthdays today' : \`🎂 Birthday message for \${recipientName}\`,
    preview: message.slice(0, 100),
    content: message,
    deliveredTo: null
  }
};
`.trim();

  return {
    stepName: 'Generate Message',
    description: `Generate ${messageType} message`,
    code,
    language: 'javascript',
  };
}

function generateAggregateSpendingStep(config: Record<string, unknown>, userValues: Record<string, string>): GeneratedStep {
  const sourceVar = config.sourceVar as string || 'transaction_source';
  const source = userValues[sourceVar] || 'manual';
  const period = config.period as string || 'week';
  const manualDataKey = `${sourceVar}_data`;
  const manualData = userValues[manualDataKey] || '[]';
  
  const code = `
// Aggregate Spending Step
const source = "${source}";
const period = "${period}";

let transactions = [];

if (source === 'manual') {
  transactions = ${manualData};
} else if (source === 'plaid') {
  // Plaid integration - would need access token
  const plaidToken = await getToken('plaid');
  console.log('Plaid transaction fetch not yet implemented');
  transactions = [];
} else if (source === 'csv') {
  // CSV upload data would be passed in context
  console.log('CSV parsing not yet implemented');
  transactions = [];
}

// Calculate totals
const total = transactions.reduce((sum, t) => sum + parseFloat(t.amount || 0), 0);
const categories = {};
transactions.forEach(t => {
  const cat = t.category || 'Other';
  categories[cat] = (categories[cat] || 0) + parseFloat(t.amount || 0);
});

const categoryList = Object.entries(categories).map(([name, amount]) => ({ 
  name, 
  amount: amount.toFixed(2) 
})).sort((a, b) => parseFloat(b.amount) - parseFloat(a.amount));

return {
  total: total.toFixed(2),
  transactions,
  categories: categoryList,
  period,
  source,
  // Standard Display Protocol
  _display: {
    type: 'items',
    headline: \`💸 $\${total.toFixed(2)} spent this \${period}\`,
    preview: categoryList.slice(0, 3).map(c => c.name).join(', '),
    content: 'Total spending: $' + total.toFixed(2),
    items: categoryList.map(c => ({
      label: '$' + c.amount,
      sublabel: c.name,
      emoji: c.name.toLowerCase().includes('food') ? '🍔' :
             c.name.toLowerCase().includes('transport') ? '🚗' :
             c.name.toLowerCase().includes('shopping') ? '🛍️' :
             c.name.toLowerCase().includes('entertainment') ? '🎬' : '💵',
      icon: 'dollarsign.circle.fill'
    })),
    deliveredTo: null
  }
};
`.trim();

  return {
    stepName: 'Aggregate Spending',
    description: `Aggregate ${period}ly spending from ${source}`,
    code,
    language: 'javascript',
  };
}

function generateAICommentaryStep(
  config: Record<string, unknown>, 
  userValues: Record<string, string>,
  previousStepName?: string
): GeneratedStep {
  const style = config.style as string || 'summary';
  const toneVar = config.toneVar as string || 'ai_tone';
  const tone = userValues[toneVar] || 'helpful';
  
  // Default to 'Aggregate Spending' if no previous step specified
  const prevStepName = previousStepName || 'Aggregate Spending';
  
  const code = `
// AI Commentary Step
const style = "${style}";
const tone = "${tone}";

// Get spending data from the previous step using getStepData()
const previousData = getStepData('${prevStepName}') || {};

const spending = previousData.total || '0';
const categories = previousData.categories || [];

let prompt = '';
if (style === 'roast') {
  prompt = \`You're a hilarious financial advisor who roasts people's spending. Someone spent $\${spending} this week. Categories: \${categories.map(c => c.name + ': $' + c.amount).join(', ')}. Write a short, \${tone} roast of their spending (max 300 chars). Be funny but not mean.\`;
} else {
  prompt = \`Summarize this week's spending of $\${spending}. Categories: \${categories.map(c => c.name + ': $' + c.amount).join(', ')}. Keep it brief and \${tone}.\`;
}

const result = await callAI({ prompt });
const commentaryText = result.text;

return {
  commentary: commentaryText,
  spending,
  style,
  tone,
  // Standard Display Protocol
  _display: {
    type: 'text',
    headline: style === 'roast' ? '🔥 Spending Roast' : '💰 Spending Summary',
    preview: commentaryText.slice(0, 100),
    content: commentaryText,
    deliveredTo: null
  }
};
`.trim();

  return {
    stepName: 'AI Commentary',
    description: `Generate ${style} commentary`,
    code,
    language: 'javascript',
  };
}

function generateWeatherStep(config: Record<string, unknown>, userValues: Record<string, string>): GeneratedStep {
  const locationSourceVar = config.locationSourceVar as string || 'location_source';
  // Get the source - should be 'location-auto' or 'manual', but handle any value safely
  const rawSource = userValues[locationSourceVar] || 'location-auto';
  // Sanitize: only accept known values, default to 'location-auto'
  const source = ['location-auto', 'manual'].includes(rawSource) ? rawSource : 'location-auto';
  
  // For manual location, the city comes from the data_source manual entry
  // Stored as {locationSourceVar}_data JSON array, e.g. [{"city": "Los Gatos, CA"}]
  let manualLocation = 'San Francisco';
  const manualDataKey = `${locationSourceVar}_data`;
  if (userValues[manualDataKey]) {
    try {
      const entries = JSON.parse(userValues[manualDataKey]);
      if (Array.isArray(entries) && entries.length > 0 && entries[0].city) {
        manualLocation = entries[0].city;
      }
    } catch (e) {
      // Fall back to checking old format for backwards compatibility
      manualLocation = userValues['location'] || userValues['city'] || 'San Francisco';
    }
  } else {
    // Fall back to old format for backwards compatibility  
    manualLocation = userValues['location'] || userValues['city'] || 'San Francisco';
  }
  manualLocation = manualLocation.replace(/"/g, '\\"');
  
  const code = `
// Get Weather Step
// Location source: using ${source === 'manual' ? 'manual entry' : 'auto-detect with fallback'}

// Determine location - always use a valid city name
const location = "${source === 'manual' && manualLocation ? manualLocation : 'San Francisco'}";

// Fetch weather from Open-Meteo (free, no API key needed)
const geocodeUrl = \`https://geocoding-api.open-meteo.com/v1/search?name=\${encodeURIComponent(location)}&count=1\`;
const geoResponse = await fetch(geocodeUrl);
const geoData = await geoResponse.json();

if (!geoData.results || geoData.results.length === 0) {
  return {
    error: 'Location not found',
    location,
  };
}

const { latitude, longitude, name } = geoData.results[0];

const weatherUrl = \`https://api.open-meteo.com/v1/forecast?latitude=\${latitude}&longitude=\${longitude}&current=temperature_2m,relative_humidity_2m,weather_code&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&timezone=auto\`;
const weatherResponse = await fetch(weatherUrl);
const weather = await weatherResponse.json();

const current = weather.current;
const daily = weather.daily;

// Map weather code to conditions
const weatherCodes = {
  0: 'Clear', 1: 'Mainly clear', 2: 'Partly cloudy', 3: 'Overcast',
  45: 'Foggy', 48: 'Foggy', 51: 'Light drizzle', 53: 'Drizzle', 55: 'Heavy drizzle',
  61: 'Light rain', 63: 'Rain', 65: 'Heavy rain', 71: 'Light snow', 73: 'Snow', 75: 'Heavy snow',
  80: 'Rain showers', 81: 'Rain showers', 82: 'Heavy rain showers',
  95: 'Thunderstorm', 96: 'Thunderstorm with hail', 99: 'Thunderstorm with hail',
};

const temp = Math.round(current.temperature_2m);
const conditions = weatherCodes[current.weather_code] || 'Unknown';
const high = Math.round(daily.temperature_2m_max[0]);
const low = Math.round(daily.temperature_2m_min[0]);

// Weather emoji based on conditions
const weatherEmoji = conditions.includes('Clear') || conditions.includes('clear') ? '☀️' :
  conditions.includes('cloud') || conditions.includes('Overcast') ? '☁️' :
  conditions.includes('rain') || conditions.includes('Rain') || conditions.includes('drizzle') ? '🌧️' :
  conditions.includes('snow') || conditions.includes('Snow') ? '❄️' :
  conditions.includes('Thunder') ? '⛈️' :
  conditions.includes('Fog') ? '🌫️' : '🌡️';

return {
  location: name,
  temperature: temp,
  conditions,
  high,
  low,
  humidity: current.relative_humidity_2m,
  precipitation: daily.precipitation_probability_max[0],
  // Standard Display Protocol
  _display: {
    type: 'data',
    headline: \`\${weatherEmoji} \${temp}°F in \${name}\`,
    preview: \`\${conditions} • High \${high}° / Low \${low}°\`,
    content: \`Current conditions in \${name}: \${temp}°F, \${conditions}. High of \${high}°F, low of \${low}°F. \${daily.precipitation_probability_max[0]}% chance of precipitation.\`,
    deliveredTo: null
  }
};
`.trim();

  return {
    stepName: 'Get Weather',
    description: 'Fetch current weather conditions',
    code,
    language: 'javascript',
  };
}

function generateOutfitStep(
  config: Record<string, unknown>, 
  userValues: Record<string, string>,
  previousStepName?: string
): GeneratedStep {
  const styleVar = config.styleVar as string || 'style';
  const style = userValues[styleVar] || config.style as string || 'casual';
  
  // Default to 'Get Weather' if no previous step specified
  const prevStepName = previousStepName || 'Get Weather';
  
  const code = `
// AI Outfit Suggestion Step
const style = "${style}";

// Get weather data from the previous step using getStepData()
const weather = getStepData('${prevStepName}') || {};

const temp = weather.temperature || 70;
const conditions = weather.conditions || 'clear';

const result = await callAI({
  prompt: \`Based on today's weather (\${temp}°F, \${conditions}), suggest a \${style} outfit. List 3-4 items. Format as JSON array: [{"name": "item", "emoji": "🧥", "reason": "why"}]\`
});

let outfit = [];
try {
  // Try to parse JSON from the response
  const jsonMatch = result.text.match(/\\[.*\\]/s);
  if (jsonMatch) {
    outfit = JSON.parse(jsonMatch[0]);
  }
} catch {
  outfit = [{ name: 'Check weather and dress appropriately', emoji: '👔', reason: 'AI suggestion' }];
}

return {
  outfit,
  temperature: temp,
  conditions,
  style,
  // Standard Display Protocol
  _display: {
    type: 'items',
    headline: \`👕 Today's \${style} Look\`,
    preview: \`Outfit for \${temp}°F \${conditions}\`,
    items: outfit.map(item => ({
      emoji: item.emoji,
      label: item.name,
      sublabel: item.reason,
      icon: 'tshirt.fill'
    })),
    deliveredTo: null
  }
};
`.trim();

  return {
    stepName: 'Suggest Outfit',
    description: 'AI outfit suggestion based on weather',
    code,
    language: 'javascript',
  };
}

function generateMonitorSocialStep(config: Record<string, unknown>, userValues: Record<string, string>): GeneratedStep {
  const sourceVar = config.sourceVar as string || 'social_source';
  const handleVar = config.handleVar as string || 'ex_handle';
  const source = userValues[sourceVar] || 'twitter';
  const handle = userValues[handleVar] || '';
  
  const code = `
// Monitor Social Step
const platform = "${source}";
const handle = "${handle}";

let newPosts = [];

if (platform === 'twitter') {
  // Twitter/X API integration would go here
  const twitterToken = await getToken('twitter');
  console.log('Twitter monitoring not yet implemented');
  newPosts = [];
} else if (platform === 'instagram') {
  // Instagram API integration would go here
  const igToken = await getToken('instagram');
  console.log('Instagram monitoring not yet implemented');
  newPosts = [];
} else if (platform === 'reddit') {
  // Reddit API - can work without auth for public data
  const redditUrl = \`https://www.reddit.com/user/\${handle}/submitted.json?limit=10\`;
  try {
    const response = await fetch(redditUrl, {
      headers: { 'User-Agent': 'ProphecyStack/1.0' }
    });
    const redditData = await response.json();
    newPosts = redditData.data?.children?.map(c => ({
      title: c.data.title,
      url: \`https://reddit.com\${c.data.permalink}\`,
      created: new Date(c.data.created_utc * 1000).toISOString(),
    })) || [];
  } catch (e) {
    console.log('Reddit fetch failed:', e);
  }
}

const hasNewPosts = newPosts.length > 0;

return {
  hasNewPosts,
  posts: newPosts,
  platform,
  handle,
  // Standard Display Protocol
  _display: {
    type: hasNewPosts ? 'items' : 'text',
    headline: hasNewPosts ? \`👀 New posts from \${handle}\` : \`No new posts from \${handle}\`,
    preview: hasNewPosts ? \`\${newPosts.length} new posts found\` : 'Nothing new yet',
    items: newPosts.map(p => ({
      label: p.title || 'New Post',
      sublabel: p.created,
      icon: 'bubble.left.fill',
      url: p.url
    })),
    deliveredTo: null
  }
};
`.trim();

  return {
    stepName: 'Monitor Social',
    description: `Monitor ${source} for ${handle}`,
    code,
    language: 'javascript',
  };
}

function generateGetStockPriceStep(config: Record<string, unknown>, userValues: Record<string, string>): GeneratedStep {
  const symbolVar = config.symbolVar as string || 'stock_symbol';
  const symbol = userValues[symbolVar] || 'AAPL';
  
  const code = `
// Get Stock Price Step
const symbol = "${symbol}".toUpperCase();

// Use Yahoo Finance API (free, no auth needed)
const url = \`https://query1.finance.yahoo.com/v8/finance/chart/\${symbol}?interval=1d&range=1d\`;

const response = await fetch(url);
const stockResponse = await response.json();

if (!stockResponse.chart?.result?.[0]) {
  return {
    error: \`Could not fetch price for \${symbol}\`,
    symbol,
  };
}

const result = stockResponse.chart.result[0];
const meta = result.meta;
const quote = result.indicators?.quote?.[0];

const currentPrice = meta.regularMarketPrice ?? 0;
const previousClose = meta.previousClose ?? 0;
const change = previousClose > 0 ? currentPrice - previousClose : 0;
const changePercent = previousClose > 0 ? ((change / previousClose) * 100).toFixed(2) : '0.00';

// Handle NaN/Infinity edge cases
const safeChange = isNaN(change) || !isFinite(change) ? 0 : change;
const safeChangePercent = isNaN(parseFloat(changePercent)) ? '0.00' : changePercent;

// Format for display
const isUp = safeChange >= 0;
const arrow = isUp ? '📈' : '📉';
const sign = isUp ? '+' : '';
const currencySymbol = meta.currency === 'USD' ? '$' : (meta.currency || '$');
const safeCurrentPrice = isNaN(currentPrice) || !isFinite(currentPrice) ? 0 : currentPrice;

return {
  symbol,
  price: safeCurrentPrice,
  previousClose: previousClose || 0,
  change: safeChange.toFixed(2),
  changePercent: safeChangePercent,
  currency: meta.currency || 'USD',
  marketState: meta.marketState || 'unknown',
  fetchedAt: new Date().toISOString(),
  // Standard Display Protocol
  _display: {
    type: 'data',
    headline: \`\${arrow} \${symbol}: \${currencySymbol}\${safeCurrentPrice.toFixed(2)}\`,
    preview: previousClose > 0 ? \`\${sign}\${safeChange.toFixed(2)} (\${sign}\${safeChangePercent}%)\` : 'Price data only',
    content: previousClose > 0 
      ? \`\${symbol} is currently trading at \${currencySymbol}\${safeCurrentPrice.toFixed(2)}. Today's change: \${sign}\${safeChange.toFixed(2)} (\${sign}\${safeChangePercent}%).\`
      : \`\${symbol} is currently trading at \${currencySymbol}\${safeCurrentPrice.toFixed(2)}.\`,
    deliveredTo: null
  }
};
`.trim();

  return {
    stepName: 'Get Stock Price',
    description: `Fetch current price for ${symbol}`,
    code,
    language: 'javascript',
  };
}

function generateCheckConditionStep(
  config: Record<string, unknown>, 
  userValues: Record<string, string>,
  previousStepName?: string
): GeneratedStep {
  const conditionVar = config.conditionVar as string || 'alert_type';
  const targetPriceVar = config.targetPriceVar as string || 'target_price';
  const targetPriceAboveVar = config.targetPriceAboveVar as string || 'target_price_above';
  
  const alertType = userValues[conditionVar] || 'drops_below';
  const targetPriceBelow = userValues[targetPriceVar] || '';
  const targetPriceAbove = userValues[targetPriceAboveVar] || '';
  
  // Default to 'Get Stock Price' if no previous step specified
  const prevStepName = previousStepName || 'Get Stock Price';
  
  const code = `
// Check Condition Step
const alertType = "${alertType}";
const targetPriceBelow = ${targetPriceBelow ? parseFloat(targetPriceBelow) : 'null'};
const targetPriceAbove = ${targetPriceAbove ? parseFloat(targetPriceAbove) : 'null'};

// Get stock data from the previous step using getStepData()
const stockData = getStepData('${prevStepName}');

if (!stockData || stockData.error) {
  return {
    conditionMet: false,
    reason: 'Could not fetch stock data',
    stockData,
  };
}

const currentPrice = stockData.price;
let conditionMet = false;
let reason = '';

if (alertType === 'drops_below' && targetPriceBelow !== null) {
  conditionMet = currentPrice <= targetPriceBelow;
  reason = conditionMet 
    ? \`\${stockData.symbol} dropped to $\${currentPrice} (target: $\${targetPriceBelow})\`
    : \`\${stockData.symbol} is at $\${currentPrice} (waiting for $\${targetPriceBelow})\`;
} else if (alertType === 'rises_above' && targetPriceAbove !== null) {
  conditionMet = currentPrice >= targetPriceAbove;
  reason = conditionMet
    ? \`\${stockData.symbol} rose to $\${currentPrice} (target: $\${targetPriceAbove})\`
    : \`\${stockData.symbol} is at $\${currentPrice} (waiting for $\${targetPriceAbove})\`;
} else if (alertType === 'any_change') {
  const changePercent = Math.abs(parseFloat(stockData.changePercent));
  conditionMet = changePercent >= 5;
  reason = conditionMet
    ? \`\${stockData.symbol} moved \${stockData.changePercent}% today!\`
    : \`\${stockData.symbol} only moved \${stockData.changePercent}% (threshold: 5%)\`;
}

return {
  conditionMet,
  alertType,
  currentPrice,
  reason,
  stockData,
  // Standard Display Protocol
  _display: {
    type: conditionMet ? 'message' : 'data',
    headline: conditionMet ? '🔔 Alert triggered!' : '⏳ Monitoring...',
    preview: reason,
    content: reason,
    deliveredTo: conditionMet ? 'notification' : null
  }
};
`.trim();

  return {
    stepName: 'Check Condition',
    description: `Check if ${alertType} condition is met`,
    code,
    language: 'javascript',
  };
}

function generateScrapeTwitterStep(config: Record<string, unknown>, userValues: Record<string, string>): GeneratedStep {
  const query = config.query as string || 'tech news';
  const minEngagement = config.minEngagement as number || 50;
  
  const code = `
// Scrape Twitter/X Step
// Uses AI web search to find recent tweets matching the query
const query = ${JSON.stringify(query)};
const minEngagement = ${minEngagement};

// Use AI with web search to find recent tweets
const result = await callAI({
  prompt: \`Search for recent tweets/posts on X (Twitter) about: \${query}
  
Find the most engaging and interesting posts from the last 24 hours.
Focus on posts with high engagement (likes, retweets, replies).

Return the results as a JSON array with this format:
[
  {
    "author": "username",
    "content": "tweet text",
    "engagement": "likes/retweets count estimate",
    "url": "tweet url if available",
    "timestamp": "approximate time"
  }
]

Return at least 5-10 relevant posts. Focus on drama, hot takes, and controversial opinions.\`,
  webSearch: true,
  temperature: 0.7,
});

let tweets = [];
try {
  // Try to parse JSON from the response
  const jsonMatch = result.text.match(/\\[.*\\]/s);
  if (jsonMatch) {
    tweets = JSON.parse(jsonMatch[0]);
  }
} catch (e) {
  console.log('Could not parse tweets JSON, using raw response');
  tweets = [{ content: result.text, author: 'AI Summary' }];
}

return {
  tweets,
  query,
  count: tweets.length,
  fetchedAt: new Date().toISOString(),
  // Standard Display Protocol
  _display: {
    type: 'items',
    headline: \`🐦 Found \${tweets.length} tweets for "\${query}"\`,
    preview: tweets.slice(0, 2).map(t => t.content).join('\\n'),
    items: tweets.map(t => ({
      label: '@' + (t.author || 'unknown'),
      sublabel: t.content,
      icon: 'bubble.left',
      url: t.url
    })),
    deliveredTo: null
  }
};
`.trim();

  return {
    stepName: 'Scrape Twitter',
    description: `Find tweets about: ${query}`,
    code,
    language: 'javascript',
  };
}

function generateAISummarizeStep(
  config: Record<string, unknown>, 
  userValues: Record<string, string>,
  previousStepName?: string
): GeneratedStep {
  const style = config.style as string || 'digest';
  const maxItems = config.maxItems as number || 5;
  
  // Default to 'Scrape Twitter' if no previous step specified
  const prevStepName = previousStepName || 'Scrape Twitter';
  
  const code = `
// AI Summarize Step
const style = "${style}";
const maxItems = ${maxItems};

// Get data from previous step using getStepData()
const previousData = getStepData('${prevStepName}') || {};
const items = previousData.tweets || previousData.posts || previousData.data || [];

if (items.length === 0) {
  return {
    summary: 'No content found to summarize.',
    style,
    itemCount: 0,
    _display: {
      type: 'text',
      headline: '😢 Nothing to Report',
      preview: 'No content found to summarize.',
      content: 'Check back later for updates!',
      deliveredTo: null
    }
  };
}

// Build content for summarization
const contentToSummarize = items.slice(0, maxItems).map((item, i) => {
  if (item.content) return \`\${i + 1}. @\${item.author || 'unknown'}: \${item.content}\`;
  if (item.text) return \`\${i + 1}. \${item.text}\`;
  return \`\${i + 1}. \${JSON.stringify(item)}\`;
}).join('\\n\\n');

let prompt = '';
let systemPrompt = '';

if (style === 'digest') {
  systemPrompt = \`You create fun, engaging social media digests for a mobile app.

CRITICAL: Return ONLY valid JSON. No markdown, no explanation, just the JSON object.

Return this EXACT format:
{
  "headline": "🔥 Catchy Title Here",
  "stories": [
    {
      "emoji": "🎭",
      "title": "Story Title",
      "summary": "2-3 sentence summary with personality",
      "hotTake": "Your spicy commentary"
    }
  ],
  "tldr": "One sentence TL;DR of the whole digest"
}

RULES:
1. 3-5 stories max, pick the juiciest
2. Each story should be entertaining and mobile-friendly
3. Use relevant emojis for each story
4. Hot takes should be fun and engaging
5. Keep summaries concise (2-3 sentences)
6. Make headlines catchy and clickable\`;

  prompt = \`Create an engaging digest from these posts:

\${contentToSummarize}

Remember: Return ONLY the JSON object, nothing else.\`;
} else if (style === 'summary') {
  prompt = \`Summarize these items concisely:

\${contentToSummarize}

Provide a brief, informative summary.\`;
} else {
  prompt = \`Process these items in a \${style} style:

\${contentToSummarize}\`;
}

const result = await callAI({ 
  prompt, 
  systemPrompt: systemPrompt || undefined,
  temperature: 0.8 
});

// For digest style, try to parse structured response
if (style === 'digest') {
  try {
    // Try to extract JSON from response
    const jsonMatch = result.text.match(/\\{[\\s\\S]*\\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      
      if (parsed.stories && Array.isArray(parsed.stories)) {
        // Format stories nicely for mobile display
        const formattedContent = parsed.stories.map((story, i) => {
          return \`\${story.emoji || '📌'} \${story.title}\\n\${story.summary}\${story.hotTake ? '\\n\\n💭 ' + story.hotTake : ''}\`;
        }).join('\\n\\n---\\n\\n');
        
        return {
          output: result.text,
          summary: parsed.tldr || parsed.headline,
          style,
          itemCount: items.length,
          processedItems: Math.min(items.length, maxItems),
          stories: parsed.stories,
          // Standard Display Protocol - structured items for mobile
          _display: {
            type: 'items',
            headline: parsed.headline || '🔥 Today\\'s Digest',
            preview: parsed.tldr || parsed.stories[0]?.summary?.slice(0, 100) || 'Check out what\\'s trending!',
            items: parsed.stories.map((story, i) => ({
              emoji: story.emoji || '📌',
              label: story.title,
              sublabel: story.summary?.slice(0, 80) + (story.summary?.length > 80 ? '...' : ''),
              icon: 'newspaper.fill'
            })),
            content: formattedContent,
            deliveredTo: null
          }
        };
      }
    }
  } catch (e) {
    console.log('Could not parse digest JSON, falling back to text format');
  }
}

// Fallback: format text nicely for mobile
const lines = result.text.split('\\n').filter(l => l.trim());
const headline = lines[0]?.replace(/^#+\\s*/, '').slice(0, 60) || 'Summary';
const previewLines = lines.slice(1, 4).join('\\n');

return {
  output: result.text,
  summary: result.text,
  style,
  itemCount: items.length,
  processedItems: Math.min(items.length, maxItems),
  // Standard Display Protocol
  _display: {
    type: 'text',
    headline: headline.length > 50 ? headline.slice(0, 47) + '...' : headline,
    preview: previewLines.slice(0, 200) + (previewLines.length > 200 ? '...' : ''),
    content: result.text,
    deliveredTo: null
  }
};
`.trim();

  return {
    stepName: 'AI Summarize',
    description: `Summarize content in ${style} style`,
    code,
    language: 'javascript',
  };
}


function generateAIAnalysisStep(
  config: Record<string, unknown>, 
  userValues: Record<string, string>,
  previousStepName?: string
): GeneratedStep {
  const goal = substituteValue(config.goal || 'Analyze the data', userValues);
  
  // Optional: Allow specifying which context to use, otherwise use all previous step data
  const contextKeys = config.contextKeys as string[] || [];
  
  // Escape the goal string properly for use in JavaScript code
  const escapedGoal = typeof goal === 'string' ? goal.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\${/g, '\\${') : String(goal);
  
  const code = `
// AI Analysis Step
// Goal: ${escapedGoal}

// Get current date for "today's date" replacement
const today = new Date();
const todayFormatted = today.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
const todayMonth = today.getMonth() + 1;
const todayDay = today.getDate();

// Gather analysis context from previous steps
// Note: 'analysisContext' is used to avoid conflict with reserved 'context' variable
let analysisContext = {};
${contextKeys.length > 0 
  ? contextKeys.map(k => `analysisContext['${k}'] = getStepData('${k}');`).join('\n')
  : `// Use specific step data if available, or just pass empty object and let AI use implicit context
   // In a real generic implementation, we might want to pass all previous steps
   const prevData = ${previousStepName ? `getStepData('${previousStepName}')` : '{}'};
   analysisContext = prevData;`
}

// Replace "today's date" or "today" with actual current date in the goal
let promptGoal = \`${escapedGoal}\`;
promptGoal = promptGoal.replace(/today'?s?\\s+date/gi, todayFormatted);
promptGoal = promptGoal.replace(/today'?s?\\s+date/gi, todayFormatted); // Also handle "todays date" (no apostrophe)

const prompt = \`\${promptGoal}

Context Data:
\${JSON.stringify(analysisContext, null, 2)}\`;

const systemPrompt = \`You are an intelligent assistant for a mobile app.
Your goal is to analyze the provided data and present it to the user.

CRITICAL: Return ONLY a JSON object. No markdown. No explanation. Just the JSON.

For outfit/clothing suggestions, YOU MUST use this EXACT format:
{
  "_display": {
    "type": "items",
    "headline": "🌤️ 65°F in San Francisco - Casual Outfit",
    "preview": "Perfect for today's weather",
    "items": [
      { "emoji": "🧥", "label": "Light jacket", "sublabel": "For the breeze" },
      { "emoji": "👕", "label": "T-shirt", "sublabel": "Breathable cotton" },
      { "emoji": "👖", "label": "Jeans", "sublabel": "Classic fit" },
      { "emoji": "👟", "label": "Sneakers", "sublabel": "Comfortable walking shoes" }
    ]
  }
}

For text summaries:
{
  "_display": {
    "type": "text",
    "headline": "Brief title here",
    "preview": "Summary text\\nWith line breaks",
    "content": "Full detailed content here"
  }
}

RULES:
1. ALWAYS use "items" type for outfit suggestions, lists, or recommendations
2. Each item MUST have emoji, label, and sublabel
3. Include 3-4 items for outfits
4. For outfit suggestions, headline MUST include: weather emoji, temperature, city name, and style (e.g., "🌤️ 65°F in San Francisco - Casual Outfit")
5. If weather data is provided in Context Data, use the location and temperature from it
6. Return ONLY the JSON object, nothing else
\`;

console.log('Calling AI with goal:', ${JSON.stringify(escapedGoal)});

const result = await callAI({
  prompt,
  systemPrompt,
  temperature: 0.7,
});

let parsedResult;
try {
  // Try to parse the JSON response
  let responseText = result.text || '';
  
  // Strip markdown code blocks if present
  if (responseText.includes('\`\`\`')) {
    responseText = responseText.replace(/\`\`\`json?\\s*/gi, '').replace(/\`\`\`/g, '');
  }
  
  // Try to find and parse JSON object
  // Use regex that matches across newlines
  const jsonMatch = responseText.match(/\\{[\\s\\S]*\\}/);
  if (jsonMatch) {
    parsedResult = JSON.parse(jsonMatch[0]);
  } else {
    // Try parsing the whole response
    parsedResult = JSON.parse(responseText.trim());
  }
  
  // Check for weather data in analysisContext BEFORE processing display
  // This allows us to enhance the output regardless of what the AI returns
  let weatherData = null;
  
  // First check if weather data is under a key (e.g., 'Get Weather') - this is the format when contextKeys is used
  for (const key in analysisContext) {
    const stepData = analysisContext[key];
    if (stepData && typeof stepData === 'object' && stepData.location && typeof stepData.temperature === 'number') {
      weatherData = stepData;
      console.log('Found weather data in analysisContext[' + key + ']:', { location: stepData.location, temp: stepData.temperature, high: stepData.high });
      break;
    }
  }
  
  // Fallback: check if weather data is directly in analysisContext
  if (!weatherData && analysisContext.location && typeof analysisContext.temperature === 'number') {
    weatherData = analysisContext;
    console.log('Found weather data directly in analysisContext');
  }
  
  // Ensure _display exists at top level for the parser
  if (!parsedResult._display) {
    if (parsedResult.headline || parsedResult.items || parsedResult.type) {
      // AI returned display fields at root level - wrap them
      parsedResult = {
        _display: {
          type: parsedResult.type || (parsedResult.items ? 'items' : 'text'),
          headline: parsedResult.headline,
          preview: parsedResult.preview,
          content: parsedResult.content,
          items: parsedResult.items,
          deliveredTo: null
        },
        ...parsedResult
      };
    } else {
      // No _display and no root-level fields - create basic structure
      parsedResult._display = {
        type: 'text',
        headline: 'Analysis Complete',
        preview: '',
        content: result.text || ''
      };
    }
  }
  
  // Always enhance with weather data if available (for "What to Wear" and similar templates)
  if (weatherData) {
    const weatherTemp = weatherData.temperature;
    const weatherHigh = weatherData.high || weatherTemp; // Use max temp for the day, fallback to current temp
    const weatherCity = weatherData.location;
    const currentHeadline = parsedResult._display.headline || '';
    const currentPreview = parsedResult._display.preview || '';
    
    // For outfit suggestions (type === 'items'), enhance headline
    if (parsedResult._display.type === 'items') {
      // Always enhance headline to ensure city and temperature are included
      // Extract emoji and style from existing headline if present
      const emojiMatch = currentHeadline.match(/^[🌤️☀️☁️🌧️❄️⛈️🌫️🌡️]/);
      const headlineEmoji = emojiMatch ? emojiMatch[0] : '🌤️';
      const styleMatch = currentHeadline.match(/-\\s*([^-]+)$/);
      const outfitStyle = styleMatch ? styleMatch[1].trim() : (currentHeadline.includes('Casual') ? 'Casual Outfit' : 
                                                               currentHeadline.includes('Professional') ? 'Professional Outfit' :
                                                               currentHeadline.includes('Business') ? 'Business Casual Outfit' :
                                                               currentHeadline.includes('Streetwear') ? 'Streetwear Outfit' :
                                                               currentHeadline.includes('Minimalist') ? 'Minimalist Outfit' :
                                                               currentHeadline.includes('Sporty') ? 'Sporty Outfit' : 'Outfit');
      
      // Build enhanced headline with city and temperature
      parsedResult._display.headline = \`\${headlineEmoji} \${weatherTemp}°F in \${weatherCity} - \${outfitStyle}\`;
    }
    
    // ALWAYS enhance preview/summary to include city and max temperature
    // This ensures the result card always shows the weather context in the summary
    const weatherSummary = \`\${weatherCity}: High \${weatherHigh}°F today\`;
    // Always prepend weather summary to preview, then add AI-generated content
    if (currentPreview && !currentPreview.includes(weatherCity)) {
      parsedResult._display.preview = \`\${weatherSummary}. \${currentPreview}\`;
    } else if (!currentPreview) {
      parsedResult._display.preview = \`\${weatherSummary}. Perfect outfit suggestions for the weather.\`;
    } else {
      // Preview already has city, but ensure max temp is shown
      if (!currentPreview.includes('High') || !currentPreview.includes(weatherHigh + '°F')) {
        parsedResult._display.preview = \`\${weatherSummary}. \${currentPreview}\`;
      }
    }
    
    console.log('Enhanced display with weather:', { headline: parsedResult._display.headline, preview: parsedResult._display.preview });
  }
} catch (e) {
  console.error('Failed to parse AI response as JSON:', e, 'Response:', result.text);
  // Fallback if JSON parsing fails
  parsedResult = {
    _display: {
      type: 'text',
      headline: 'Analysis Complete',
      preview: result.text ? result.text.slice(0, 100) : 'No response',
      content: result.text
    }
  };
}

return parsedResult;
`.trim();

  return {
    stepName: 'AI Analysis',
    description: `AI: ${goal}`,
    code,
    language: 'javascript',
  };
}

function generateGenericStep(step: StepConfig, userValues: Record<string, string>): GeneratedStep {
  const code = `
// ${step.type} Step
const config = ${JSON.stringify(step.config, null, 2)};
const userValues = ${JSON.stringify(userValues, null, 2)};

// Execute based on step type
console.log('Executing step: ${step.type}');
console.log('Config:', config);

return {
  executed: true,
  stepType: '${step.type}',
  timestamp: new Date().toISOString(),
};
`.trim();

  return {
    stepName: step.type.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase()),
    description: `Execute ${step.type}`,
    code,
    language: 'javascript',
  };
}
