/**
 * Seed script to create a sample Stripe prophecy
 * Run with: npx ts-node prisma/seed-stripe-prophecy.ts
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('Creating sample Stripe prophecy...');

  // Get the first workspace and user
  const workspace = await prisma.workspace.findFirst({
    include: { memberships: { include: { user: true } } },
  });

  if (!workspace) {
    console.error('No workspace found. Please create a workspace first.');
    process.exit(1);
  }

  const user = workspace.memberships[0]?.user;
  if (!user) {
    console.error('No user found in workspace.');
    process.exit(1);
  }

  console.log(`Using workspace: ${workspace.name} (${workspace.id})`);
  console.log(`Using user: ${user.email}`);

  // Check if Stripe integration exists, create if not
  let stripeIntegration = await prisma.integrationAccount.findFirst({
    where: {
      workspaceId: workspace.id,
      provider: 'stripe',
    },
  });

  if (!stripeIntegration) {
    stripeIntegration = await prisma.integrationAccount.create({
      data: {
        workspaceId: workspace.id,
        provider: 'stripe',
        displayName: 'Stripe',
        description: 'Payment processing and billing',
        connectionMethod: 'api_key',
        isActive: true,
      },
    });
    console.log('Created Stripe integration');
  }

  // Check if prophecy already exists
  let prophecy = await prisma.prophecy.findFirst({
    where: {
      workspaceId: workspace.id,
      name: 'Stripe Recent Charges',
    },
  });

  if (!prophecy) {
    prophecy = await prisma.prophecy.create({
      data: {
        workspaceId: workspace.id,
        createdByUserId: user.id,
        name: 'Stripe Recent Charges',
        description: 'Fetches recent charges from Stripe and summarizes the data',
        status: 'draft',
      },
    });
  }

  console.log(`Created/updated prophecy: ${prophecy.name} (${prophecy.id})`);

  // Create the workflow steps
  const steps = [
    {
      stepName: 'Fetch Recent Charges',
      stepOrder: 1,
      language: 'javascript',
      code: `// Fetch recent charges from Stripe
const apiKey = await getCredential('stripe');

if (!apiKey) {
  throw new Error('Stripe API key not configured. Please add your Stripe credentials.');
}

console.log('Fetching recent charges from Stripe...');

const response = await fetch('https://api.stripe.com/v1/charges?limit=10', {
  headers: {
    'Authorization': \`Bearer \${apiKey}\`,
    'Content-Type': 'application/x-www-form-urlencoded',
  },
});

if (!response.ok) {
  const error = await response.json();
  throw new Error(\`Stripe API error: \${error.error?.message || response.statusText}\`);
}

const data = await response.json();
console.log(\`Found \${data.data.length} recent charges\`);

return data.data;`,
      isEnabled: true,
    },
    {
      stepName: 'Summarize Charges',
      stepOrder: 2,
      language: 'javascript',
      code: `// Summarize the charges from the previous step
const charges = getStepData('Fetch Recent Charges');

if (!charges || charges.length === 0) {
  console.log('No charges to summarize');
  return { totalCharges: 0, totalAmount: 0, currency: 'usd', charges: [] };
}

// Calculate totals
const totalAmount = charges.reduce((sum, charge) => sum + charge.amount, 0);
const successfulCharges = charges.filter(c => c.status === 'succeeded');
const failedCharges = charges.filter(c => c.status === 'failed');

const summary = {
  totalCharges: charges.length,
  successfulCharges: successfulCharges.length,
  failedCharges: failedCharges.length,
  totalAmount: totalAmount / 100, // Convert from cents
  currency: charges[0]?.currency?.toUpperCase() || 'USD',
  charges: charges.map(c => ({
    id: c.id,
    amount: c.amount / 100,
    status: c.status,
    customer: c.customer,
    description: c.description,
    created: new Date(c.created * 1000).toISOString(),
  })),
};

console.log(\`Summary: \${summary.successfulCharges} successful, \${summary.failedCharges} failed\`);
console.log(\`Total amount: \${summary.currency} \${summary.totalAmount.toFixed(2)}\`);

return summary;`,
      isEnabled: true,
    },
  ];

  for (const step of steps) {
    // Check if step already exists
    const existingStep = await prisma.prophecyStep.findFirst({
      where: {
        prophecyId: prophecy.id,
        stepOrder: step.stepOrder,
      },
    });

    if (existingStep) {
      await prisma.prophecyStep.update({
        where: { id: existingStep.id },
        data: {
          stepName: step.stepName,
          language: step.language,
          code: step.code,
          isEnabled: step.isEnabled,
        },
      });
    } else {
      await prisma.prophecyStep.create({
        data: {
          prophecyId: prophecy.id,
          stepName: step.stepName,
          stepOrder: step.stepOrder,
          language: step.language,
          code: step.code,
          isEnabled: step.isEnabled,
        },
      });
    }
    console.log(`  Created step: ${step.stepName}`);
  }

  console.log('\n✅ Sample Stripe prophecy created successfully!');
  console.log('\nNext steps:');
  console.log('1. Go to Integrations > Stripe and add your Stripe API key');
  console.log('2. Go to Prophecies > Stripe Recent Charges');
  console.log('3. Click "Run All Tests" to execute the workflow');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
