/**
 * Utility to seed demo data for a specific user
 * Creates: ACME Corp org, Demo Workspace, Gemini + Stripe integrations,
 * and Daily Top 5 News Digest + Stripe Revenue Report prophecies
 */

import { randomUUID } from 'crypto';
import { prisma } from '@/lib/db/prisma';
import { encryptCredential } from '@/lib/crypto';

interface SeedResult {
  success: boolean;
  message: string;
  data?: {
    workspaces: number;
    prophecies: number;
    integrations: number;
    runs: number;
  };
}

export async function seedUserData(userId: string, isRefresh: boolean = false): Promise<SeedResult> {
  try {
    const user = await prisma.user.findUnique({
      where: { id: userId },
    });

    if (!user) {
      return { success: false, message: 'User not found' };
    }

    // If refreshing, clear existing user data first
    if (isRefresh) {
      await clearUserData(userId);
    }

    // Get or create prpht agent persona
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

    // Create ACME Corp organization
    const organization = await prisma.organization.upsert({
      where: { slug: 'acme-corp' },
      update: {},
      create: {
        name: 'ACME Corp',
        slug: 'acme-corp',
        billingPlan: 'pro',
        billingEmail: user.email,
        isActive: true,
      },
    });

    // Add user as org owner
    const existingOrgMembership = await prisma.orgMembership.findFirst({
      where: { organizationId: organization.id, userId },
    });
    if (existingOrgMembership) {
      await prisma.orgMembership.update({
        where: { id: existingOrgMembership.id },
        data: { role: 'owner' },
      });
    } else {
      await prisma.orgMembership.create({
        data: { organizationId: organization.id, userId, role: 'owner' },
      });
    }

    // Create Demo Workspace
    const workspace = await prisma.workspace.upsert({
      where: { organizationId_slug: { organizationId: organization.id, slug: 'demo-workspace' } },
      update: {},
      create: {
        name: 'Demo Workspace',
        slug: 'demo-workspace',
        description: 'Your demo workspace with sample prophecies',
        organizationId: organization.id,
        isActive: true,
      },
    });

    // Add user as workspace owner
    const existingWorkspaceMembership = await prisma.workspaceMembership.findFirst({
      where: { workspaceId: workspace.id, userId },
    });
    if (existingWorkspaceMembership) {
      await prisma.workspaceMembership.update({
        where: { id: existingWorkspaceMembership.id },
        data: { role: 'owner' },
      });
    } else {
      await prisma.workspaceMembership.create({
        data: { workspaceId: workspace.id, userId, role: 'owner' },
      });
    }

    // Create environments (dev and prod)
    const envConfigs = [
      { name: 'Development', slug: 'dev', sortOrder: 1, isProduction: false },
      { name: 'Production', slug: 'prod', sortOrder: 2, isProduction: true },
    ];

    const environments: Record<string, any> = {};
    for (const env of envConfigs) {
      const created = await prisma.environment.upsert({
        where: { workspaceId_slug: { workspaceId: workspace.id, slug: env.slug } },
        update: {},
        create: {
          workspaceId: workspace.id,
          name: env.name,
          slug: env.slug,
          description: `${env.name} environment`,
          sortOrder: env.sortOrder,
          isProduction: env.isProduction,
        },
      });
      environments[env.slug] = created;
    }

    // Timestamp for sample run data
    const now = Date.now();

    // Create Stripe integration
    const stripeIntegration = await prisma.integrationAccount.upsert({
      where: { id: 'int-stripe-001' },
      update: {},
      create: {
        id: 'int-stripe-001',
        workspaceId: workspace.id,
        provider: 'stripe',
        displayName: 'Stripe',
        description: 'Payment processing and revenue tracking',
        connectionMethod: 'api_key',
        isActive: true,
      },
    });

    // Create Stripe credentials (dev and prod) if API key is available
    const stripeApiKey = process.env.STRIPE_SECRET_KEY || '';
    if (stripeApiKey) {
      for (const envSlug of ['dev', 'prod']) {
        const existingStripeCred = await prisma.integrationCredential.findUnique({
          where: {
            integrationAccountId_environmentId: {
              integrationAccountId: stripeIntegration.id,
              environmentId: environments[envSlug].id,
            },
          },
        });
        if (!existingStripeCred) {
          await prisma.integrationCredential.create({
            data: {
              integrationAccountId: stripeIntegration.id,
              environmentId: environments[envSlug].id,
              workspaceId: workspace.id,
              connectionMethod: 'api_key',
              credentialsRef: encryptCredential(stripeApiKey),
              status: 'active',
              lastTestResult: 'success',
            },
          });
        }
      }
    }

    // Create Gemini integration
    const geminiIntegration = await prisma.integrationAccount.upsert({
      where: { id: 'int-gemini-001' },
      update: {},
      create: {
        id: 'int-gemini-001',
        workspaceId: workspace.id,
        provider: 'gemini',
        displayName: 'Google Gemini',
        description: 'AI language model for text generation and analysis',
        connectionMethod: 'api_key',
        isActive: true,
      },
    });

    // Create Gemini credentials if API key is available
    const geminiApiKey = process.env.GEMINI_API_KEY || '';
    if (geminiApiKey) {
      for (const envSlug of ['dev', 'prod']) {
        const existingGeminiCred = await prisma.integrationCredential.findUnique({
          where: {
            integrationAccountId_environmentId: {
              integrationAccountId: geminiIntegration.id,
              environmentId: environments[envSlug].id,
            },
          },
        });
        if (!existingGeminiCred) {
          await prisma.integrationCredential.create({
            data: {
              integrationAccountId: geminiIntegration.id,
              environmentId: environments[envSlug].id,
              workspaceId: workspace.id,
              connectionMethod: 'api_key',
              credentialsRef: encryptCredential(geminiApiKey),
              status: 'active',
              lastTestResult: 'success',
            },
          });
        }
      }
    }

    // ===== PROPHECY 1: Daily Top 5 News Digest =====
    const newsProphecy = await prisma.prophecy.create({
      data: {
        id: randomUUID(),
        workspaceId: workspace.id,
        name: 'Daily Top 5 News Digest',
        description: 'Fetches top tech news and uses Gemini AI to generate a summarized digest',
        status: 'active',
        createdByUserId: userId,
        currentVersion: '1.0.0',
      },
    });

    // Steps for Daily News Digest
    await prisma.prophecyStep.createMany({
      data: [
        {
          id: randomUUID(),
          prophecyId: newsProphecy.id,
          stepName: 'Fetch News Headlines',
          description: 'Get top tech news from HackerNews API',
          stepOrder: 0,
          language: 'javascript',
          code: `// Fetch top stories from HackerNews
console.log('Fetching top tech news...');

const topStoriesRes = await fetch('https://hacker-news.firebaseio.com/v0/topstories.json');
if (!topStoriesRes.ok) {
  throw new Error('Failed to fetch top stories');
}

const storyIds = await topStoriesRes.json();
const top5Ids = storyIds.slice(0, 5);

console.log(\`Found \${storyIds.length} stories, fetching top 5...\`);

const stories = [];
for (const id of top5Ids) {
  const storyRes = await fetch(\`https://hacker-news.firebaseio.com/v0/item/\${id}.json\`);
  if (storyRes.ok) {
    const story = await storyRes.json();
    stories.push({
      title: story.title,
      url: story.url || \`https://news.ycombinator.com/item?id=\${id}\`,
      score: story.score,
      by: story.by,
      time: new Date(story.time * 1000).toISOString(),
    });
  }
}

console.log(\`✓ Fetched \${stories.length} stories\`);
stories.forEach((s, i) => {
  console.log(\`  \${i + 1}. \${s.title} (score: \${s.score})\`);
});

return { stories, fetchedAt: new Date().toISOString() };`,
          isEnabled: true,
          validationStatus: 'untested',
          updatedAt: new Date(),
        },
        {
          id: randomUUID(),
          prophecyId: newsProphecy.id,
          stepName: 'Generate AI Summary',
          description: 'Use Gemini to create a digest summary',
          stepOrder: 1,
          language: 'javascript',
          code: `// Generate summary using Gemini
const geminiApiKey = await getCredential('gemini');
if (!geminiApiKey) {
  throw new Error('Gemini API key not configured. Add your API key in Integrations.');
}

const newsData = getStepData('Fetch News Headlines');
const { stories } = newsData;

if (!stories || stories.length === 0) {
  return { summary: 'No news stories available to summarize.' };
}

const storyList = stories.map((s, i) => 
  \`\${i + 1}. "\${s.title}" (Score: \${s.score})\`
).join('\\n');

const prompt = \`You are a tech news analyst. Summarize these top HackerNews stories in a brief, engaging digest format. Include key insights and why each story matters:

\${storyList}

Write a concise 2-3 paragraph summary highlighting the main themes and notable stories.\`;

console.log('Generating AI summary with Gemini...');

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

console.log('✓ Generated news digest summary');
console.log('');
console.log('═'.repeat(50));
console.log('📰 DAILY TECH NEWS DIGEST');
console.log('═'.repeat(50));
console.log(summary);
console.log('═'.repeat(50));

return {
  summary,
  stories: stories.map(s => ({ title: s.title, score: s.score, url: s.url })),
  generatedAt: new Date().toISOString(),
};`,
          isEnabled: true,
          validationStatus: 'untested',
          updatedAt: new Date(),
        },
      ],
    });

    // Create sample runs for news prophecy
    for (let i = 0; i < 3; i++) {
      const daysAgo = i;
      const startedAt = new Date(now - daysAgo * 24 * 3600000 - 8 * 3600000); // 8am each day
      const completedAt = new Date(startedAt.getTime() + 2000 + Math.random() * 1000);

      const run = await prisma.prophecyRun.create({
        data: {
          id: randomUUID(),
          prophecyId: newsProphecy.id,
          workspaceId: workspace.id,
          environmentId: environments.dev.id,
          createdByUserId: userId,
          triggerType: 'schedule',
          isTestRun: false,
          startedAt,
          completedAt,
          status: 'success',
          outputs: { storiesCount: 5, summaryLength: 500 + Math.floor(Math.random() * 200) },
        },
      });

      const newsSteps = ['Fetch News Headlines', 'Generate AI Summary'];
      for (let j = 0; j < newsSteps.length; j++) {
        await prisma.prophecyRunStep.create({
          data: {
            id: randomUUID(),
            prophecyRunId: run.id,
            stepOrder: j,
            stepName: newsSteps[j],
            status: 'success',
            startedAt: new Date(startedAt.getTime() + j * 800),
            completedAt: new Date(startedAt.getTime() + j * 800 + 600),
            durationMs: 400 + Math.random() * 400,
          },
        });
      }
    }

    // Create daily schedule trigger for news
    await prisma.prophecyTrigger.upsert({
      where: {
        prophecyId_environmentId_triggerType: {
          prophecyId: newsProphecy.id,
          environmentId: environments.dev.id,
          triggerType: 'schedule',
        },
      },
      update: {},
      create: {
        id: randomUUID(),
        prophecyId: newsProphecy.id,
        workspaceId: workspace.id,
        environmentId: environments.dev.id,
        triggerType: 'schedule',
        name: 'Daily Digest',
        isEnabled: true,
        cronExpression: '0 8 * * *', // Every day at 8 AM
        timezone: 'UTC',
      },
    });

    // ===== PROPHECY 2: Stripe Revenue Report =====
    const revenueProphecy = await prisma.prophecy.create({
      data: {
        id: randomUUID(),
        workspaceId: workspace.id,
        name: 'Stripe Revenue Report',
        description: 'Fetches Stripe transactions and generates a comprehensive revenue report with metrics and trends',
        status: 'active',
        createdByUserId: userId,
        currentVersion: '1.0.0',
      },
    });

    // Steps for Stripe Revenue Report
    await prisma.prophecyStep.createMany({
      data: [
        {
          id: randomUUID(),
          prophecyId: revenueProphecy.id,
          stepName: 'Fetch Stripe Transactions',
          description: 'Get all successful charges from Stripe',
          stepOrder: 0,
          language: 'javascript',
          code: `// Fetch transactions from Stripe
const stripeApiKey = await getCredential('stripe');
if (!stripeApiKey) {
  throw new Error('Stripe API key not configured. Add your API key in Integrations.');
}

// Calculate date range (last 365 days)
const oneYearAgo = Math.floor(Date.now() / 1000) - (365 * 24 * 60 * 60);
const now = Math.floor(Date.now() / 1000);

console.log('Fetching Stripe charges...');
console.log(\`Date range: \${new Date(oneYearAgo * 1000).toLocaleDateString()} to \${new Date(now * 1000).toLocaleDateString()}\`);

// Fetch charges with pagination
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

  const stripeResponse = await response.json();
  const charges = stripeResponse.data || [];
  
  // Filter to successful charges only
  const successfulCharges = charges.filter(c => c.status === 'succeeded');
  allCharges = allCharges.concat(successfulCharges);
  
  hasMore = stripeResponse.has_more;
  if (hasMore && charges.length > 0) {
    startingAfter = charges[charges.length - 1].id;
  }
}

console.log(\`✓ Fetched \${allCharges.length} successful charges\`);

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
          updatedAt: new Date(),
        },
        {
          id: randomUUID(),
          prophecyId: revenueProphecy.id,
          stepName: 'Calculate Revenue Metrics',
          description: 'Compute revenue totals, averages, and trends',
          stepOrder: 1,
          language: 'javascript',
          code: `// Calculate revenue metrics
const stripeData = getStepData('Fetch Stripe Transactions');
const { charges, period } = stripeData;

if (!charges || charges.length === 0) {
  console.log('No charges found for the period');
  return {
    totalRevenue: 0,
    transactionCount: 0,
    avgTransaction: 0,
    period,
    message: 'No transactions found',
  };
}

// Calculate totals (amounts are in cents)
const totalRevenueCents = charges.reduce((sum, c) => sum + c.amount, 0);
const totalRevenue = totalRevenueCents / 100;

// Calculate fees
const totalFeesCents = charges.reduce((sum, c) => {
  const fee = c.balance_transaction?.fee || 0;
  return sum + fee;
}, 0);
const totalFees = totalFeesCents / 100;
const netRevenue = totalRevenue - totalFees;

// Average transaction
const avgTransaction = totalRevenue / charges.length;

// Group by month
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

// High-value transactions (> $500)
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

console.log('');
console.log('═'.repeat(50));
console.log('📊 REVENUE METRICS');
console.log('═'.repeat(50));
console.log(\`Total Revenue:    $\${totalRevenue.toLocaleString('en-US', {minimumFractionDigits: 2})}\`);
console.log(\`Total Fees:       $\${totalFees.toLocaleString('en-US', {minimumFractionDigits: 2})}\`);
console.log(\`Net Revenue:      $\${netRevenue.toLocaleString('en-US', {minimumFractionDigits: 2})}\`);
console.log(\`Transactions:     \${charges.length}\`);
console.log(\`Avg Transaction:  $\${avgTransaction.toLocaleString('en-US', {minimumFractionDigits: 2})}\`);
console.log(\`High-Value (>$500): \${highValueCharges.length} totaling $\${highValueRevenue.toLocaleString('en-US', {minimumFractionDigits: 2})}\`);
console.log('═'.repeat(50));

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
          updatedAt: new Date(),
        },
        {
          id: randomUUID(),
          prophecyId: revenueProphecy.id,
          stepName: 'Generate Report',
          description: 'Format the metrics into a comprehensive report',
          stepOrder: 2,
          language: 'javascript',
          code: `// Generate formatted revenue report
const metrics = getStepData('Calculate Revenue Metrics');

const report = {
  title: '📊 Stripe Revenue Report',
  subtitle: \`\${metrics.period.days}-Day Summary\`,
  generatedAt: new Date().toISOString(),
  period: metrics.period,
  summary: {
    totalRevenue: \`$\${metrics.totalRevenue.toLocaleString('en-US', {minimumFractionDigits: 2})}\`,
    netRevenue: \`$\${metrics.netRevenue.toLocaleString('en-US', {minimumFractionDigits: 2})}\`,
    totalFees: \`$\${metrics.totalFees.toLocaleString('en-US', {minimumFractionDigits: 2})}\`,
    transactionCount: metrics.transactionCount,
    avgTransaction: \`$\${metrics.avgTransaction.toLocaleString('en-US', {minimumFractionDigits: 2})}\`,
  },
  highlights: {
    highValueTransactions: metrics.highValueCount,
    highValueRevenue: \`$\${metrics.highValueRevenue.toLocaleString('en-US', {minimumFractionDigits: 2})}\`,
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
    revenue: \`$\${data.revenue.toLocaleString('en-US', {minimumFractionDigits: 2})}\`,
  }));

console.log('');
console.log('📅 Monthly Breakdown:');
monthlyBreakdown.forEach(m => {
  console.log(\`  \${m.month}: \${m.transactions} transactions, \${m.revenue}\`);
});

console.log('');
console.log('💱 Currency Breakdown:');
Object.entries(metrics.byCurrency).forEach(([currency, data]) => {
  console.log(\`  \${currency}: \${data.count} transactions, $\${data.total.toLocaleString('en-US', {minimumFractionDigits: 2})}\`);
});

console.log('');
console.log('✅ Report generated successfully');

return report;`,
          isEnabled: true,
          validationStatus: 'untested',
          updatedAt: new Date(),
        },
      ],
    });

    // Create sample run history for Stripe prophecy
    const runStatuses = ['success', 'success', 'failed', 'success'];

    for (let i = 0; i < 4; i++) {
      const daysAgo = i * 7; // Weekly runs
      const startedAt = new Date(now - daysAgo * 24 * 3600000);
      const completedAt = new Date(startedAt.getTime() + 3000 + Math.random() * 2000);
      const status = runStatuses[i];

      const run = await prisma.prophecyRun.create({
        data: {
          id: randomUUID(),
          prophecyId: revenueProphecy.id,
          workspaceId: workspace.id,
          environmentId: environments.dev.id,
          createdByUserId: userId,
          triggerType: i === 0 ? 'manual' : 'schedule',
          isTestRun: false,
          startedAt,
          completedAt,
          status,
          errorMessage: status === 'failed' ? 'Stripe API rate limit exceeded' : null,
          outputs: status === 'success' ? {
            totalRevenue: Math.random() * 100000 + 10000,
            transactionCount: Math.floor(Math.random() * 500 + 100),
          } : undefined,
        },
      });

      // Create run steps
      const steps = ['Fetch Stripe Transactions', 'Calculate Revenue Metrics', 'Generate Report'];
      for (let j = 0; j < steps.length; j++) {
        const stepStatus = status === 'failed' && j === 0 ? 'failed' : 'success';
        await prisma.prophecyRunStep.create({
          data: {
            id: randomUUID(),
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

    // Create schedule trigger
    await prisma.prophecyTrigger.upsert({
      where: {
        prophecyId_environmentId_triggerType: {
          prophecyId: revenueProphecy.id,
          environmentId: environments.dev.id,
          triggerType: 'schedule',
        },
      },
      update: {},
      create: {
        id: randomUUID(),
        prophecyId: revenueProphecy.id,
        workspaceId: workspace.id,
        environmentId: environments.dev.id,
        triggerType: 'schedule',
        name: 'Weekly Report',
        isEnabled: true,
        cronExpression: '0 9 * * 1', // Every Monday at 9 AM
        timezone: 'UTC',
      },
    });

    // Update user's last seeded timestamp
    await prisma.user.update({
      where: { id: userId },
      data: { lastSeededAt: new Date() },
    });

    return {
      success: true,
      message: isRefresh ? 'Seed data refreshed successfully' : 'Seed data created successfully',
      data: {
        workspaces: 1,
        prophecies: 2,
        integrations: 2,
        runs: 7, // 4 for Stripe + 3 for News
      },
    };
  } catch (error: any) {
    console.error('Error seeding user data:', error);
    return {
      success: false,
      message: error.message || 'Failed to seed user data',
    };
  }
}

async function clearUserData(userId: string): Promise<void> {
  // Find workspaces owned by user
  const memberships = await prisma.workspaceMembership.findMany({
    where: { userId, role: 'owner' },
    include: { workspace: true },
  });

  for (const membership of memberships) {
    const workspaceId = membership.workspaceId;

    // Delete in order to respect foreign keys
    // Prophecy runs and steps
    const prophecies = await prisma.prophecy.findMany({
      where: { workspaceId },
      select: { id: true },
    });
    const prophecyIds = prophecies.map((p) => p.id);

    await prisma.prophecyRunStep.deleteMany({
      where: { run: { prophecyId: { in: prophecyIds } } },
    });
    await prisma.prophecyRun.deleteMany({
      where: { prophecyId: { in: prophecyIds } },
    });

    // Prophecy triggers, versions, edits
    await prisma.prophecyTrigger.deleteMany({ where: { workspaceId } });
    await prisma.prophecyVersionDeployment.deleteMany({
      where: { prophecyId: { in: prophecyIds } },
    });
    await prisma.prophecyVersion.deleteMany({
      where: { prophecyId: { in: prophecyIds } },
    });
    await prisma.prophecyEdit.deleteMany({
      where: { prophecyId: { in: prophecyIds } },
    });
    await prisma.prophecyEvent.deleteMany({ where: { workspaceId } });

    // Workflow steps and prophecies
    await prisma.prophecyStep.deleteMany({
      where: { prophecyId: { in: prophecyIds } },
    });
    await prisma.prophecy.deleteMany({ where: { workspaceId } });

    // AI conversations
    const conversations = await prisma.aIConversation.findMany({
      where: { workspaceId },
      select: { id: true },
    });
    await prisma.aIMessage.deleteMany({
      where: { conversationId: { in: conversations.map((c) => c.id) } },
    });
    await prisma.aIConversation.deleteMany({ where: { workspaceId } });

    // Integrations
    await prisma.integrationCredential.deleteMany({ where: { workspaceId } });
    await prisma.integrationAccount.deleteMany({ where: { workspaceId } });

    // Don't delete environments, workspace, or org - just the data
  }
}
