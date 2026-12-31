/**
 * Seed "The Prophet" system user and update all templates to be created by The Prophet
 */

import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

// Fixed UUID for The Prophet - use the same ID across all environments
const PROPHET_USER_ID = '00000000-0000-0000-0000-000000000001';

async function main() {
  console.log('🔮 Seeding The Prophet system user...');
  
  // Create or update The Prophet user
  const prophet = await prisma.user.upsert({
    where: { id: PROPHET_USER_ID },
    update: {
      displayName: 'The Prophet',
      username: 'prophet',
      profileSlug: 'prophet',
      isSystemUser: true,
      profileVisibility: 'public',
      bio: 'The AI behind prophecystack. I create templates, answer questions, and help you automate your digital life.',
      profilePictureUrl: '/head-wireframe.png',
    },
    create: {
      id: PROPHET_USER_ID,
      email: 'prophet@prophecystack.ai',
      displayName: 'The Prophet',
      username: 'prophet',
      profileSlug: 'prophet',
      isSystemUser: true,
      isOnboarded: true,
      emailVerified: true,
      profileVisibility: 'public',
      bio: 'The AI behind prophecystack. I create templates, answer questions, and help you automate your digital life.',
      profilePictureUrl: '/head-wireframe.png',
    },
  });
  
  console.log(`✅ Created/updated The Prophet: ${prophet.id}`);
  
  // Update all existing templates to be created by The Prophet
  const updateResult = await prisma.dynamicTemplate.updateMany({
    where: {
      createdByUserId: null,
    },
    data: {
      createdByUserId: PROPHET_USER_ID,
    },
  });
  
  console.log(`✅ Updated ${updateResult.count} templates to be created by The Prophet`);
  
  // Log summary
  const totalTemplates = await prisma.dynamicTemplate.count();
  const prophetTemplates = await prisma.dynamicTemplate.count({
    where: { createdByUserId: PROPHET_USER_ID },
  });
  
  console.log(`\n📊 Summary:`);
  console.log(`   Total templates: ${totalTemplates}`);
  console.log(`   Templates by The Prophet: ${prophetTemplates}`);
}

main()
  .catch((error) => {
    console.error('Error seeding The Prophet:', error);
    process.exit(1);
  })
  .finally(() => {
    prisma.$disconnect();
  });
