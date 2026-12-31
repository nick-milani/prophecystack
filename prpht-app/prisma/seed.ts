/**
 * Simplified seed data script
 * Run with: npx tsx prisma/seed.ts
 * 
 * Creates:
 * - 1 user (admin)
 * - 1 organization (ACME Corp)
 * - 1 workspace (Demo Workspace)
 * - 2 integrations (Gemini, Stripe)
 * - 2 prophecies (Daily Top 5 News Digest, Annual Revenue Report)
 * - Sample run history for dashboard/monitoring
 */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';
import { encryptCredential } from '../src/lib/crypto';

const prisma = new PrismaClient();

// Configuration
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'admin@example.com';
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || '';
if (!ADMIN_PASSWORD) throw new Error('Set SEED_ADMIN_PASSWORD before seeding');

async function main() {
  console.log('🌱 Seeding simplified demo data...\n');

  // ============================================
  // 1. Create Agent Persona
  // ============================================
  console.log('📦 Creating agent persona...');
  
  const prphtPersona = await prisma.agentPersona.upsert({
    where: { key: 'prpht_mascot' },
    update: {},
    create: {
      key: 'prpht_mascot',
      displayName: 'prpht',
      description: 'The main AI assistant',
      avatarStyle: '3d_head',
      systemPromptRef: 'prpht_mascot_prompt',
    },
  });

  console.log('  ✓ Created persona: prpht');

  // ============================================
  // 2. Create Admin User
  // ============================================
  console.log('\n👤 Creating admin user...');
  
  const passwordHash = await bcrypt.hash(ADMIN_PASSWORD, 10);
  
  const adminUser = await prisma.user.upsert({
    where: { email: ADMIN_EMAIL },
    update: { passwordHash: passwordHash },
    create: {
      email: ADMIN_EMAIL,
      passwordHash: passwordHash,
      emailVerified: true,
      isOnboarded: true,
      isSystemAdmin: true,
    },
  });

  console.log(`  ✓ Admin user: ${adminUser.email}`);

  // ============================================
  // 3. Create Organization
  // ============================================
  console.log('\n🏢 Creating organization...');

  const acmeOrg = await prisma.organization.upsert({
    where: { slug: 'acme-corp' },
    update: {},
    create: {
      name: 'ACME Corp',
      slug: 'acme-corp',
      billingPlan: 'pro',
      billingEmail: adminUser.email,
      isActive: true,
    },
  });

  // Add admin to org as owner
  const existingOrgMembership = await prisma.orgMembership.findFirst({
    where: { organizationId: acmeOrg.id, userId: adminUser.id },
  });
  if (existingOrgMembership) {
    await prisma.orgMembership.update({
      where: { id: existingOrgMembership.id },
      data: { role: 'owner' },
    });
  } else {
    await prisma.orgMembership.create({
      data: {
        organizationId: acmeOrg.id,
        userId: adminUser.id,
        role: 'owner',
      },
  });
  }

  console.log('  ✓ Organization: ACME Corp');

  // ============================================
  // 4. Create Workspace
  // ============================================
  console.log('\n📁 Creating workspace...');

  const demoWorkspace = await prisma.workspace.upsert({
    where: { 
      organizationId_slug: {
        organizationId: acmeOrg.id,
        slug: 'demo-workspace',
      }
    },
    update: {},
    create: {
      name: 'Demo Workspace',
      slug: 'demo-workspace',
      description: 'Demo workspace with sample prophecies',
      organizationId: acmeOrg.id,
      isActive: true,
    },
  });

  // Add admin to workspace as owner
  const existingWorkspaceMembership = await prisma.workspaceMembership.findFirst({
    where: { workspaceId: demoWorkspace.id, userId: adminUser.id },
  });
  if (existingWorkspaceMembership) {
    await prisma.workspaceMembership.update({
      where: { id: existingWorkspaceMembership.id },
      data: { role: 'owner' },
    });
  } else {
    await prisma.workspaceMembership.create({
      data: {
        workspaceId: demoWorkspace.id,
        userId: adminUser.id,
        role: 'owner',
      },
  });
  }

  console.log('  ✓ Workspace: Demo Workspace');

  // ============================================
  // 5. Create Environments
  // ============================================
  console.log('\n🌍 Creating environments...');

  const envConfigs = [
    { name: 'Development', slug: 'dev', sortOrder: 1, isProduction: false },
    { name: 'Production', slug: 'prod', sortOrder: 2, isProduction: true },
  ];

  const environments: Record<string, any> = {};

  for (const env of envConfigs) {
    const created = await prisma.environment.upsert({
      where: { workspaceId_slug: { workspaceId: demoWorkspace.id, slug: env.slug } },
      update: {},
      create: {
        workspaceId: demoWorkspace.id,
        name: env.name,
        slug: env.slug,
        description: `${env.name} environment`,
        sortOrder: env.sortOrder,
        isProduction: env.isProduction,
        variables: {
          API_BASE_URL: `https://api.${env.slug}.example.com`,
          LOG_LEVEL: env.isProduction ? 'error' : 'debug',
        },
        secrets: {},
        settings: { timeout: env.isProduction ? 60 : 300 },
      },
    });
    environments[env.slug] = created;
  }

  console.log('  ✓ Environments: dev, prod');

  // ============================================
  // 6. Seed Integration Providers (global registry)
  // ============================================
  console.log('\n🔌 Seeding integration providers...');
  
  // These are STARTER providers - agent can create more dynamically
  // All start as UNVERIFIED (verifiedAt = NULL) until proven to work
  const providers = [
    {
      slug: 'gmail',
      name: 'Gmail',
      description: 'Send and read emails via Gmail',
      icon: '📧',
      sfSymbol: 'envelope.fill',
      category: 'email',
      connectionMethod: 'oauth',
      oauthConfig: {
        authEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenEndpoint: 'https://oauth2.googleapis.com/token',
        userInfoEndpoint: 'https://www.googleapis.com/oauth2/v2/userinfo',
        scopes: ['https://www.googleapis.com/auth/gmail.send', 'https://www.googleapis.com/auth/gmail.readonly'],
        clientIdEnvVar: 'GOOGLE_CLIENT_ID',
        clientSecretEnvVar: 'GOOGLE_CLIENT_SECRET',
        authParams: { access_type: 'offline', prompt: 'consent' },
      },
      testConfig: {
        endpoint: 'https://www.googleapis.com/gmail/v1/users/me/profile',
        authHeader: 'Bearer {{access_token}}',
      },
      capabilities: ['send_email', 'read_email'],
      dataTypes: ['emails'],
    },
    {
      slug: 'google-contacts',
      name: 'Google Contacts',
      description: 'Access contacts and birthdays from Google',
      icon: '👥',
      sfSymbol: 'person.crop.circle.fill',
      category: 'contacts',
      connectionMethod: 'oauth',
      oauthConfig: {
        authEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenEndpoint: 'https://oauth2.googleapis.com/token',
        userInfoEndpoint: 'https://www.googleapis.com/oauth2/v2/userinfo',
        scopes: ['https://www.googleapis.com/auth/contacts.readonly'],
        clientIdEnvVar: 'GOOGLE_CLIENT_ID',
        clientSecretEnvVar: 'GOOGLE_CLIENT_SECRET',
        authParams: { access_type: 'offline', prompt: 'consent' },
      },
      testConfig: {
        endpoint: 'https://people.googleapis.com/v1/people/me?personFields=names',
        authHeader: 'Bearer {{access_token}}',
      },
      capabilities: ['read_contacts'],
      dataTypes: ['contacts', 'birthdays'],
    },
    {
      slug: 'google-calendar',
      name: 'Google Calendar',
      description: 'Read and create calendar events',
      icon: '📅',
      sfSymbol: 'calendar',
      category: 'calendar',
      connectionMethod: 'oauth',
      oauthConfig: {
        authEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
        tokenEndpoint: 'https://oauth2.googleapis.com/token',
        userInfoEndpoint: 'https://www.googleapis.com/oauth2/v2/userinfo',
        scopes: ['https://www.googleapis.com/auth/calendar'],
        clientIdEnvVar: 'GOOGLE_CLIENT_ID',
        clientSecretEnvVar: 'GOOGLE_CLIENT_SECRET',
        authParams: { access_type: 'offline', prompt: 'consent' },
      },
      testConfig: {
        endpoint: 'https://www.googleapis.com/calendar/v3/users/me/calendarList',
        authHeader: 'Bearer {{access_token}}',
      },
      capabilities: ['read_calendar', 'write_calendar'],
      dataTypes: ['calendar_events'],
    },
    {
      slug: 'slack',
      name: 'Slack',
      description: 'Send messages and read channels',
      icon: '💬',
      sfSymbol: 'message.fill',
      category: 'messaging',
      connectionMethod: 'oauth',
      oauthConfig: {
        authEndpoint: 'https://slack.com/oauth/v2/authorize',
        tokenEndpoint: 'https://slack.com/api/oauth.v2.access',
        userInfoEndpoint: 'https://slack.com/api/auth.test',
        scopes: ['chat:write', 'channels:read', 'users:read'],
        clientIdEnvVar: 'SLACK_CLIENT_ID',
        clientSecretEnvVar: 'SLACK_CLIENT_SECRET',
      },
      testConfig: {
        endpoint: 'https://slack.com/api/auth.test',
        method: 'POST',
        authHeader: 'Bearer {{bot_token}}',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        successPath: 'ok',
        errorPath: 'error',
      },
      capabilities: ['send_message', 'read_channels'],
      dataTypes: ['messages'],
    },
    {
      slug: 'notion',
      name: 'Notion',
      description: 'Read and write Notion pages and databases',
      icon: '📝',
      sfSymbol: 'doc.text.fill',
      category: 'productivity',
      connectionMethod: 'oauth',
      oauthConfig: {
        authEndpoint: 'https://api.notion.com/v1/oauth/authorize',
        tokenEndpoint: 'https://api.notion.com/v1/oauth/token',
        scopes: [],
        clientIdEnvVar: 'NOTION_CLIENT_ID',
        clientSecretEnvVar: 'NOTION_CLIENT_SECRET',
        authParams: { owner: 'user' },
      },
      testConfig: {
        endpoint: 'https://api.notion.com/v1/users/me',
        authHeader: 'Bearer {{api_key}}',
        headers: { 'Notion-Version': '2022-06-28' },
      },
      capabilities: ['read_pages', 'write_pages'],
      dataTypes: ['documents'],
    },
    {
      slug: 'github',
      name: 'GitHub',
      description: 'Access repositories and issues',
      icon: '🐙',
      sfSymbol: 'chevron.left.forwardslash.chevron.right',
      category: 'development',
      connectionMethod: 'oauth',
      oauthConfig: {
        authEndpoint: 'https://github.com/login/oauth/authorize',
        tokenEndpoint: 'https://github.com/login/oauth/access_token',
        userInfoEndpoint: 'https://api.github.com/user',
        scopes: ['repo', 'user:email'],
        clientIdEnvVar: 'GITHUB_CLIENT_ID',
        clientSecretEnvVar: 'GITHUB_CLIENT_SECRET',
      },
      testConfig: {
        endpoint: 'https://api.github.com/user',
        authHeader: 'Bearer {{token}}',
        headers: { 'Accept': 'application/vnd.github+json' },
      },
      capabilities: ['read_repos', 'write_repos', 'read_issues'],
      dataTypes: ['repositories', 'issues'],
    },
    {
      slug: 'stripe',
      name: 'Stripe',
      description: 'Access payment and billing data',
      icon: '💳',
      sfSymbol: 'creditcard.fill',
      category: 'finance',
      connectionMethod: 'api_key',
      apiKeyFields: [{ id: 'api_key', label: 'Secret Key', type: 'password', placeholder: 'sk_...' }],
      testConfig: {
        endpoint: 'https://api.stripe.com/v1/balance',
        authHeader: 'Bearer {{api_key}}',
        successPath: 'object',
      },
      capabilities: ['read_transactions', 'read_customers'],
      dataTypes: ['transactions', 'customers'],
    },
    {
      slug: 'openai',
      name: 'OpenAI',
      description: 'AI text generation and analysis',
      icon: '🤖',
      sfSymbol: 'brain',
      category: 'ai',
      connectionMethod: 'api_key',
      apiKeyFields: [{ id: 'api_key', label: 'API Key', type: 'password', placeholder: 'sk-...' }],
      testConfig: {
        endpoint: 'https://api.openai.com/v1/models',
        authHeader: 'Bearer {{api_key}}',
      },
      capabilities: ['generate_text', 'analyze_text'],
      dataTypes: [],
    },
    {
      slug: 'linear',
      name: 'Linear',
      description: 'Issue tracking and project management',
      icon: '📋',
      sfSymbol: 'list.bullet.rectangle',
      category: 'productivity',
      connectionMethod: 'api_key',
      apiKeyFields: [{ id: 'api_key', label: 'API Key', type: 'password', placeholder: 'lin_api_...', description: 'From Linear Settings → API → Personal API Keys' }],
      testConfig: {
        endpoint: 'https://api.linear.app/graphql',
        method: 'POST',
        authHeader: '{{api_key}}', // Linear doesn't use Bearer prefix
        headers: { 'Content-Type': 'application/json' },
        body: '{"query":"{ viewer { id name email } }"}',
        successPath: 'data.viewer.id',
      },
      capabilities: ['create_issues', 'read_issues', 'update_issues'],
      dataTypes: ['issues', 'projects'],
    },
  ];

  for (const provider of providers) {
    await prisma.integrationProvider.upsert({
      where: { slug: provider.slug },
      update: {
        name: provider.name,
        description: provider.description,
        icon: provider.icon,
        sfSymbol: provider.sfSymbol,
        category: provider.category,
        connectionMethod: provider.connectionMethod,
        oauthConfig: provider.oauthConfig || undefined,
        apiKeyFields: provider.apiKeyFields || undefined,
        testConfig: provider.testConfig || undefined,
        capabilities: provider.capabilities,
        dataTypes: provider.dataTypes,
      },
      create: {
        slug: provider.slug,
        name: provider.name,
        description: provider.description,
        icon: provider.icon,
        sfSymbol: provider.sfSymbol,
        category: provider.category,
        connectionMethod: provider.connectionMethod,
        oauthConfig: provider.oauthConfig || undefined,
        apiKeyFields: provider.apiKeyFields || undefined,
        testConfig: provider.testConfig || undefined,
        capabilities: provider.capabilities,
        dataTypes: provider.dataTypes,
        createdBy: 'system',
        // verifiedAt is NULL - will be set when first successful run happens
      },
    });
  }

  console.log(`  ✓ Seeded ${providers.length} integration providers (unverified)`);

  // ============================================
  // 7. Create Workspace Integrations
  // ============================================
  console.log('\n🔌 Creating workspace integrations...');

  // Gemini Integration
  const geminiIntegration = await prisma.integrationAccount.upsert({
    where: { id: 'int-gemini-001' },
    update: {},
    create: {
      id: 'int-gemini-001',
      workspaceId: demoWorkspace.id,
      provider: 'gemini',
      displayName: 'Gemini',
      description: 'Google Gemini AI for content generation',
      connectionMethod: 'api_key',
      isActive: true,
    },
  });

  // Stripe Integration
  const stripeIntegration = await prisma.integrationAccount.upsert({
    where: { id: 'int-stripe-001' },
    update: {},
    create: {
      id: 'int-stripe-001',
      workspaceId: demoWorkspace.id,
      provider: 'stripe',
      displayName: 'Stripe',
      description: 'Payment processing and billing',
      connectionMethod: 'api_key',
      isActive: true,
    },
  });

  console.log('  ✓ Integrations: Gemini, Stripe');

  // Create credentials for integrations
  // Note: These use placeholder values - user should update with real keys
  // Ensure we have a fallback encryption key for seeding
  // In production, CREDENTIAL_ENCRYPTION_KEY or NEXTAUTH_SECRET should be set
  if (!process.env.CREDENTIAL_ENCRYPTION_KEY && !process.env.NEXTAUTH_SECRET && !process.env.AUTH_SECRET) {
    // Generate a temporary key for seeding (not secure, but fine for seed data)
    const crypto = await import('crypto');
    process.env.NEXTAUTH_SECRET = crypto.randomBytes(32).toString('base64');
    console.log('  ⚠️  Generated temporary encryption key for seeding (set NEXTAUTH_SECRET in .env for production)');
  }
  
  const geminiApiKey = process.env.GEMINI_API_KEY || 'GEMINI_API_KEY_PLACEHOLDER';
  const stripeApiKey = process.env.STRIPE_SECRET_KEY || 'sk_test_PLACEHOLDER';

  // Gemini credentials (dev environment)
  const existingGeminiCred = await prisma.integrationCredential.findFirst({
    where: {
      integrationAccountId: geminiIntegration.id,
      environmentId: environments.dev.id,
      },
  });
  if (existingGeminiCred) {
    await prisma.integrationCredential.update({
      where: { id: existingGeminiCred.id },
      data: {
        credentialsRef: encryptCredential(geminiApiKey),
        status: 'active',
        lastTestResult: geminiApiKey !== 'GEMINI_API_KEY_PLACEHOLDER' ? 'success' : 'pending',
      },
    });
  } else {
    await prisma.integrationCredential.create({
      data: {
        integrationAccountId: geminiIntegration.id,
        environmentId: environments.dev.id,
        workspaceId: demoWorkspace.id,
        connectionMethod: 'api_key',
        credentialsRef: encryptCredential(geminiApiKey),
      status: 'active',
        lastTestResult: geminiApiKey !== 'GEMINI_API_KEY_PLACEHOLDER' ? 'success' : 'pending',
    },
  });
  }

  // Stripe credentials (dev and prod)
  for (const envSlug of ['dev', 'prod']) {
    const existingStripeCred = await prisma.integrationCredential.findFirst({
      where: {
        integrationAccountId: stripeIntegration.id,
        environmentId: environments[envSlug].id,
        },
    });
    if (existingStripeCred) {
      await prisma.integrationCredential.update({
        where: { id: existingStripeCred.id },
        data: {
          credentialsRef: encryptCredential(stripeApiKey),
          status: 'active',
          lastTestResult: stripeApiKey !== 'sk_test_PLACEHOLDER' ? 'success' : 'pending',
        },
      });
    } else {
      await prisma.integrationCredential.create({
        data: {
          integrationAccountId: stripeIntegration.id,
          environmentId: environments[envSlug].id,
          workspaceId: demoWorkspace.id,
          connectionMethod: 'api_key',
          credentialsRef: encryptCredential(stripeApiKey),
        status: 'active',
          lastTestResult: stripeApiKey !== 'sk_test_PLACEHOLDER' ? 'success' : 'pending',
      },
    });
    }
  }

  console.log('  ✓ Credentials created (update with real keys in /integrations)');

  // ============================================
  // 7. Create Prophecies
  // ============================================
  console.log('\n🔮 Creating prophecies...');

  // Prophecy 1: Daily Top 5 News Digest
  const newsProphecy = await prisma.prophecy.create({
    data: {
      workspaceId: demoWorkspace.id,
      name: 'Daily Top 5 News Digest',
      description: 'Fetches top 5 news stories daily and generates a summary using Gemini AI',
      status: 'active',
      createdByUserId: adminUser.id,
      currentVersion: '1.0.0',
    },
  });

  // Steps for News Digest
  await prisma.prophecyStep.createMany({
    data: [
      {
        prophecyId: newsProphecy.id,
        stepName: 'Fetch Top News',
        description: 'Get top 5 news stories from a news API',
        stepOrder: 0,
        language: 'javascript',
        code: `// Fetch top news stories
// In production, you'd use a real news API like NewsAPI.org
const newsStories = [
  {
    title: 'Tech Industry Sees Record Growth',
    source: 'Tech News',
    publishedAt: new Date().toISOString(),
    url: 'https://example.com/news/1',
    summary: 'Technology companies report unprecedented growth this quarter.',
  },
  {
    title: 'AI Breakthrough in Healthcare',
    source: 'Health Daily',
    publishedAt: new Date().toISOString(),
    url: 'https://example.com/news/2',
    summary: 'New AI system improves diagnostic accuracy by 40%.',
  },
  {
    title: 'Renewable Energy Milestone',
    source: 'Green Tech',
    publishedAt: new Date().toISOString(),
    url: 'https://example.com/news/3',
    summary: 'Solar power now accounts for 30% of national grid.',
  },
  {
    title: 'Space Exploration Advances',
    source: 'Space Weekly',
    publishedAt: new Date().toISOString(),
    url: 'https://example.com/news/4',
    summary: 'New Mars rover discovers evidence of ancient water.',
  },
  {
    title: 'Quantum Computing Progress',
    source: 'Science Today',
    publishedAt: new Date().toISOString(),
    url: 'https://example.com/news/5',
    summary: 'Researchers achieve quantum supremacy milestone.',
  },
];

console.log(\`Fetched \${newsStories.length} top news stories\`);

return { stories: newsStories, fetchedAt: new Date().toISOString() };`,
        isEnabled: true,
        validationStatus: 'untested',
      },
      {
        prophecyId: newsProphecy.id,
        stepName: 'Generate Summary with Gemini',
        description: 'Use Gemini AI to create a digest summary',
        stepOrder: 1,
        language: 'javascript',
        code: `// Generate summary using Gemini AI
const data = getStepData('Fetch Top News');
const stories = data.stories;

const geminiApiKey = await getCredential('gemini');
if (!geminiApiKey) {
  throw new Error('Gemini API key not configured');
}

// Create prompt for Gemini
const prompt = \`Create a concise daily news digest from these top 5 stories:

\${stories.map((s, i) => \`\${i + 1}. \${s.title} - \${s.summary}\`).join('\\n')}

Format as a brief, engaging summary (2-3 paragraphs) that highlights the key points.\`;

// Call Gemini API
const response = await fetch(
  \`https://generativelanguage.googleapis.com/v1/models/gemini-pro:generateContent?key=\${geminiApiKey}\`,
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
    }),
  }
);

if (!response.ok) {
  const error = await response.text();
  throw new Error(\`Gemini API error: \${error}\`);
}

const result = await response.json();
const summary = result.candidates?.[0]?.content?.parts?.[0]?.text || 'Summary generation failed';

console.log('Generated news digest summary');

const storyItems = stories.map(s => ({ title: s.title, source: s.source, url: s.url }));

return {
  summary,
  stories: storyItems,
  generatedAt: new Date().toISOString(),
  // Mobile Display Protocol - makes it look great on mobile!
  _display: {
    type: 'items',
    headline: '📰 Daily News Digest',
    preview: summary.slice(0, 100) + '...',
    content: summary,
    items: storyItems.map(s => ({
      label: s.title,
      sublabel: s.source,
      emoji: '📄',
      icon: 'newspaper.fill'
    })),
    deliveredTo: null
  }
};`,
        isEnabled: true,
        validationStatus: 'untested',
      },
    ],
  });

  console.log('  ✓ Daily Top 5 News Digest (2 steps)');

  // Prophecy 2: Annual Revenue Report
  const revenueProphecy = await prisma.prophecy.create({
    data: {
      workspaceId: demoWorkspace.id,
      name: 'Annual Revenue Report',
      description: 'Fetches Stripe transactions from the last 365 days and generates an annual revenue report',
      status: 'active',
      createdByUserId: adminUser.id,
      currentVersion: '1.0.0',
    },
  });

  // Steps for Annual Revenue Report
  await prisma.prophecyStep.createMany({
    data: [
      {
        prophecyId: revenueProphecy.id,
        stepName: 'Fetch Annual Transactions',
        description: 'Get all successful charges from the last 365 days',
        stepOrder: 0,
        language: 'javascript',
        code: `// Fetch transactions from last 365 days
const stripeApiKey = await getCredential('stripe');
if (!stripeApiKey) {
  throw new Error('Stripe API key not configured');
}

// Calculate date range (last 365 days)
const oneYearAgo = Math.floor(Date.now() / 1000) - (365 * 24 * 60 * 60);
const now = Math.floor(Date.now() / 1000);

console.log('Fetching Stripe charges from last 365 days...');
console.log(\`Date range: \${new Date(oneYearAgo * 1000).toISOString()} to \${new Date(now * 1000).toISOString()}\`);

// Fetch all charges (Stripe API paginates, so we'll fetch in batches)
let allCharges = [];
let hasMore = true;
let startingAfter = null;

while (hasMore) {
  let url = \`https://api.stripe.com/v1/charges?created[gte]=\${oneYearAgo}&limit=100\`;
  if (startingAfter) {
    url += \`&starting_after=\${startingAfter}\`;
  }

  const response = await fetch(url, {
    headers: {
      'Authorization': \`Bearer \${stripeApiKey}\`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
  });

  if (!response.ok) {
    const error = await response.text();
    throw new Error(\`Stripe API error: \${error}\`);
  }

  const data = await response.json();
  const charges = data.data || [];
  
  // Filter to successful charges only
  const successfulCharges = charges.filter(c => c.status === 'succeeded');
  allCharges = allCharges.concat(successfulCharges);
  
  hasMore = data.has_more;
  if (hasMore && charges.length > 0) {
    startingAfter = charges[charges.length - 1].id;
  }
}

console.log(\`Fetched \${allCharges.length} successful charges from last year\`);

return {
  charges: allCharges,
  period: {
    start: new Date(oneYearAgo * 1000).toISOString(),
    end: new Date(now * 1000).toISOString(),
    days: 365,
  },
  fetchedAt: new Date().toISOString(),
};`,
        isEnabled: true,
        validationStatus: 'untested',
      },
      {
        prophecyId: revenueProphecy.id,
        stepName: 'Calculate Annual Metrics',
        description: 'Compute revenue totals, averages, and trends',
        stepOrder: 1,
        language: 'javascript',
        code: `// Calculate annual revenue metrics
const data = getStepData('Fetch Annual Transactions');
const { charges, period } = data;

if (!charges || charges.length === 0) {
  console.log('No charges found for the period');
  return {
    totalRevenue: 0,
    transactionCount: 0,
    avgTransaction: 0,
    period,
    message: 'No transactions found for the last 365 days',
  };
}

// Calculate total revenue (amounts are in cents)
const totalRevenueCents = charges.reduce((sum, c) => sum + c.amount, 0);
const totalRevenue = totalRevenueCents / 100;

// Calculate fees (if available)
const totalFeesCents = charges.reduce((sum, c) => {
  const fee = c.balance_transaction?.fee || 0;
  return sum + fee;
}, 0);
const totalFees = totalFeesCents / 100;
const netRevenue = totalRevenue - totalFees;

// Average transaction
const avgTransaction = totalRevenue / charges.length;

// Group by month for trend analysis
const byMonth = {};
charges.forEach(c => {
  const date = new Date(c.created * 1000);
  const monthKey = \`\${date.getFullYear()}-\${String(date.getMonth() + 1).padStart(2, '0')}\`;
  if (!byMonth[monthKey]) {
    byMonth[monthKey] = { count: 0, revenue: 0 };
  }
  byMonth[monthKey].count++;
  byMonth[monthKey].revenue += c.amount / 100;
});

// Find high-value transactions (> $500)
const highValueCharges = charges.filter(c => c.amount >= 50000);
const highValueRevenue = highValueCharges.reduce((sum, c) => sum + c.amount / 100, 0);

// Group by currency
const byCurrency = {};
charges.forEach(c => {
  const curr = c.currency.toUpperCase();
  if (!byCurrency[curr]) {
    byCurrency[curr] = { count: 0, total: 0 };
  }
  byCurrency[curr].count++;
  byCurrency[curr].total += c.amount / 100;
});

console.log('\\n' + '='.repeat(50));
console.log('📊 ANNUAL REVENUE REPORT');
console.log('='.repeat(50));
console.log(\`Period: \${period.start} to \${period.end}\`);
console.log(\`Total Revenue: $\${totalRevenue.toFixed(2)}\`);
console.log(\`Total Fees: $\${totalFees.toFixed(2)}\`);
console.log(\`Net Revenue: $\${netRevenue.toFixed(2)}\`);
console.log(\`Transactions: \${charges.length}\`);
console.log(\`Average Transaction: $\${avgTransaction.toFixed(2)}\`);
console.log(\`High-Value Transactions (>$500): \${highValueCharges.length} ($\${highValueRevenue.toFixed(2)})\`);
console.log('='.repeat(50));

return {
  totalRevenue,
  totalFees,
  netRevenue,
  transactionCount: charges.length,
  avgTransaction,
  highValueCount: highValueCharges.length,
  highValueRevenue,
  byMonth,
  byCurrency,
  period,
  generatedAt: new Date().toISOString(),
};`,
        isEnabled: true,
        validationStatus: 'untested',
      },
      {
        prophecyId: revenueProphecy.id,
        stepName: 'Format Annual Report',
        description: 'Format the metrics into a readable report',
        stepOrder: 2,
        language: 'javascript',
        code: `// Format annual revenue report
const metrics = getStepData('Calculate Annual Metrics');

const report = {
  title: '📊 Annual Revenue Report',
  subtitle: \`\${metrics.period.days}-Day Summary\`,
  generatedAt: new Date().toISOString(),
  period: metrics.period,
  summary: {
    totalRevenue: \`$\${metrics.totalRevenue.toFixed(2)}\`,
    netRevenue: \`$\${metrics.netRevenue.toFixed(2)}\`,
    totalFees: \`$\${metrics.totalFees.toFixed(2)}\`,
    transactionCount: metrics.transactionCount,
    avgTransaction: \`$\${metrics.avgTransaction.toFixed(2)}\`,
  },
  highlights: {
    highValueTransactions: metrics.highValueCount,
    highValueRevenue: \`$\${metrics.highValueRevenue.toFixed(2)}\`,
  },
  breakdown: {
    byMonth: metrics.byMonth,
    byCurrency: metrics.byCurrency,
  },
};

// Format monthly breakdown
const monthlyBreakdown = Object.entries(metrics.byMonth)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([month, data]) => ({
    month,
    transactions: data.count,
    revenue: \`$\${data.revenue.toFixed(2)}\`,
  }));

console.log('\\n📅 Monthly Breakdown:');
monthlyBreakdown.forEach(m => {
  console.log(\`  \${m.month}: \${m.transactions} transactions, \${m.revenue}\`);
});

console.log('\\n💱 Currency Breakdown:');
Object.entries(metrics.byCurrency).forEach(([currency, data]) => {
  console.log(\`  \${currency}: \${data.count} transactions, $\${data.total.toFixed(2)}\`);
});

// Mobile Display Protocol - makes it look great on mobile!
report._display = {
  type: 'data',
  headline: \`💰 $\${metrics.totalRevenue.toFixed(0).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',')} Revenue\`,
  preview: \`\${metrics.transactionCount.toLocaleString()} transactions • Net: $\${metrics.netRevenue.toFixed(2)}\`,
  items: [
    { label: \`$\${metrics.totalRevenue.toFixed(2).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',')}\`, sublabel: 'Total Revenue', emoji: '💰', icon: 'dollarsign.circle.fill' },
    { label: \`$\${metrics.netRevenue.toFixed(2).replace(/\\B(?=(\\d{3})+(?!\\d))/g, ',')}\`, sublabel: 'Net Revenue', emoji: '✅', icon: 'checkmark.circle.fill' },
    { label: metrics.transactionCount.toLocaleString(), sublabel: 'Transactions', emoji: '📊', icon: 'chart.bar.fill' },
    { label: \`$\${metrics.avgTransaction.toFixed(2)}\`, sublabel: 'Avg Transaction', emoji: '📈', icon: 'arrow.up.right' },
    { label: metrics.highValueCount.toString(), sublabel: 'High-Value (>$500)', emoji: '💎', icon: 'star.fill' },
  ],
  deliveredTo: null
};

return report;`,
        isEnabled: true,
        validationStatus: 'untested',
      },
    ],
  });

  console.log('  ✓ Annual Revenue Report (3 steps)');

  // ============================================
  // 8. Create Sample Run History
  // ============================================
  console.log('\n📊 Creating sample run history...');

  const now = Date.now();
  const runStatuses = ['success', 'success', 'failed', 'success', 'success', 'success', 'partial', 'success'];
  
  // Create runs for News Digest
  for (let i = 0; i < 4; i++) {
    const daysAgo = i;
    const startedAt = new Date(now - daysAgo * 24 * 3600000);
    const completedAt = new Date(startedAt.getTime() + 2000 + Math.random() * 1000);
    const status = runStatuses[i];

    const run = await prisma.prophecyRun.create({
      data: {
        prophecyId: newsProphecy.id,
        workspaceId: demoWorkspace.id,
        environmentId: environments.dev.id,
        createdByUserId: adminUser.id,
        triggerType: i === 0 ? 'manual' : 'schedule',
        isTestRun: false,
        startedAt: startedAt,
        completedAt: completedAt,
        status,
        errorMessage: status === 'failed' ? 'Gemini API rate limit exceeded' : null,
        outputs: status === 'success' ? {
          summary: 'Today\'s top stories include major tech developments and breaking news from around the world.',
          storiesCount: 5,
          stories: [
            { title: 'Tech Giants Report Record Earnings', source: 'Reuters' },
            { title: 'Climate Summit Reaches Historic Agreement', source: 'AP News' },
            { title: 'New AI Breakthrough in Healthcare', source: 'Nature' },
            { title: 'Sports: Championship Finals Preview', source: 'ESPN' },
            { title: 'Markets Close Higher on Jobs Report', source: 'Bloomberg' },
          ],
          // Mobile Display Protocol
          _display: {
            type: 'items',
            headline: '📰 Daily News Digest',
            preview: 'Top 5 stories for today',
            items: [
              { label: 'Tech Giants Report Record Earnings', sublabel: 'Reuters', emoji: '📈', icon: 'chart.line.uptrend.xyaxis' },
              { label: 'Climate Summit Reaches Historic Agreement', sublabel: 'AP News', emoji: '🌍', icon: 'globe.americas.fill' },
              { label: 'New AI Breakthrough in Healthcare', sublabel: 'Nature', emoji: '🏥', icon: 'cross.fill' },
              { label: 'Sports: Championship Finals Preview', sublabel: 'ESPN', emoji: '🏆', icon: 'trophy.fill' },
              { label: 'Markets Close Higher on Jobs Report', sublabel: 'Bloomberg', emoji: '💹', icon: 'arrow.up.right' },
            ],
            deliveredTo: null
          }
        } : undefined,
      },
    });

    // Create run steps
    const steps = ['Fetch Top News', 'Generate Summary with Gemini'];
    for (let j = 0; j < steps.length; j++) {
      const stepStatus = status === 'failed' && j === 1 ? 'failed' : 'success';
      await prisma.prophecyRunStep.create({
        data: {
          prophecyRunId: run.id,
          stepOrder: j,
          stepName: steps[j],
          status: stepStatus,
          startedAt: new Date(startedAt.getTime() + j * 800),
          completedAt: new Date(startedAt.getTime() + j * 800 + 600),
          durationMs: 400 + Math.random() * 300,
          errorMessage: stepStatus === 'failed' ? 'API request failed' : null,
        },
      });
    }
  }

  // Create runs for Revenue Report (less frequent - monthly)
  for (let i = 0; i < 4; i++) {
    const monthsAgo = i;
    const startedAt = new Date(now - monthsAgo * 30 * 24 * 3600000);
    const completedAt = new Date(startedAt.getTime() + 5000 + Math.random() * 2000);
    const status = runStatuses[i + 4];

    const run = await prisma.prophecyRun.create({
      data: {
        prophecyId: revenueProphecy.id,
        workspaceId: demoWorkspace.id,
        environmentId: environments.prod.id,
        createdByUserId: adminUser.id,
        triggerType: 'schedule',
        isTestRun: false,
        startedAt: startedAt,
        completedAt: completedAt,
        status,
        errorMessage: status === 'failed' ? 'Stripe API timeout' : status === 'partial' ? 'Some transactions failed to fetch' : null,
        outputs: status === 'success' || status === 'partial' ? (() => {
          const totalRevenue = Math.random() * 500000 + 100000;
          const transactionCount = Math.floor(Math.random() * 5000 + 1000);
          const avgTransaction = totalRevenue / transactionCount;
          return {
            totalRevenue,
            transactionCount,
            avgTransaction,
            // Mobile Display Protocol - makes it look great on mobile!
            _display: {
              type: 'data',
              headline: `💰 $${totalRevenue.toFixed(0).replace(/\B(?=(\d{3})+(?!\d))/g, ',')} Revenue`,
              preview: `${transactionCount.toLocaleString()} transactions • $${avgTransaction.toFixed(2)} avg`,
              items: [
                { label: `$${totalRevenue.toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ',')}`, sublabel: 'Total Revenue', emoji: '💰', icon: 'dollarsign.circle.fill' },
                { label: transactionCount.toLocaleString(), sublabel: 'Transactions', emoji: '📊', icon: 'chart.bar.fill' },
                { label: `$${avgTransaction.toFixed(2)}`, sublabel: 'Avg Transaction', emoji: '📈', icon: 'arrow.up.right' },
              ],
              deliveredTo: null
            }
          };
        })() : undefined,
      },
    });

    // Create run steps
    const steps = ['Fetch Annual Transactions', 'Calculate Annual Metrics', 'Format Annual Report'];
    for (let j = 0; j < steps.length; j++) {
      let stepStatus = 'success';
      if (status === 'failed' && j === 0) stepStatus = 'failed';
      if (status === 'partial' && j === 0) stepStatus = 'success'; // Partial means some data fetched
      
      await prisma.prophecyRunStep.create({
        data: {
          prophecyRunId: run.id,
          stepOrder: j,
          stepName: steps[j],
          status: stepStatus,
          startedAt: new Date(startedAt.getTime() + j * 1500),
          completedAt: new Date(startedAt.getTime() + j * 1500 + 1200),
          durationMs: 800 + Math.random() * 500,
          errorMessage: stepStatus === 'failed' ? 'API request failed' : null,
        },
      });
    }
  }

  console.log('  ✓ Created 8 sample runs (4 news, 4 revenue)');

  // ============================================
  // 9. Create Schedule Triggers
  // ============================================
  console.log('\n⏰ Creating schedule triggers...');

  // Daily trigger for News Digest
  const existingNewsTrigger = await prisma.prophecyTrigger.findFirst({
    where: {
      prophecyId: newsProphecy.id,
      environmentId: environments.dev.id,
      triggerType: 'schedule',
      },
  });
  if (existingNewsTrigger) {
    await prisma.prophecyTrigger.update({
      where: { id: existingNewsTrigger.id },
      data: {
        name: 'Daily at 9 AM',
        isEnabled: true,
        cronExpression: '0 9 * * *',
        timezone: 'UTC',
      },
    });
  } else {
    await prisma.prophecyTrigger.create({
      data: {
        prophecyId: newsProphecy.id,
        workspaceId: demoWorkspace.id,
        environmentId: environments.dev.id,
        triggerType: 'schedule',
      name: 'Daily at 9 AM',
        isEnabled: true,
        cronExpression: '0 9 * * *',
      timezone: 'UTC',
    },
  });
  }

  // Monthly trigger for Revenue Report
  const existingRevenueTrigger = await prisma.prophecyTrigger.findFirst({
    where: {
      prophecyId: revenueProphecy.id,
      environmentId: environments.prod.id,
      triggerType: 'schedule',
      },
  });
  if (existingRevenueTrigger) {
    await prisma.prophecyTrigger.update({
      where: { id: existingRevenueTrigger.id },
      data: {
        name: 'Monthly on 1st',
        isEnabled: true,
        cronExpression: '0 0 1 * *',
        timezone: 'UTC',
      },
    });
  } else {
    await prisma.prophecyTrigger.create({
      data: {
        prophecyId: revenueProphecy.id,
        workspaceId: demoWorkspace.id,
        environmentId: environments.prod.id,
        triggerType: 'schedule',
      name: 'Monthly on 1st',
        isEnabled: true,
        cronExpression: '0 0 1 * *',
      timezone: 'UTC',
    },
  });
  }

  console.log('  ✓ Created schedule triggers');

  // ============================================
  // Summary
  // ============================================
  console.log('\n✅ Seed data created successfully!');
  console.log('\n📋 Summary:');
  console.log(`  • User: ${adminUser.email}`);
  console.log(`  • Organization: ${acmeOrg.name}`);
  console.log(`  • Workspace: ${demoWorkspace.name}`);
  console.log(`  • Integrations: Gemini, Stripe`);
  console.log(`  • Prophecies: Daily Top 5 News Digest, Annual Revenue Report`);
  console.log(`  • Runs: 8 sample runs created`);
  console.log('\n⚠️  Note: Update integration credentials with real API keys in /integrations');
}

main()
  .catch((e) => {
    console.error('Error seeding data:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
