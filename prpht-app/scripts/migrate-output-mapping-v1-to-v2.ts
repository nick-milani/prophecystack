/**
 * Migration Script: v1 to v2 Output Mapping
 * 
 * Converts existing v1 output mappings to v2 template format.
 * Run this script to migrate all prophecies.
 * 
 * Usage:
 *   npm run migrate:v1-to-v2                    # Uses DATABASE_URL from .env
 *   DATABASE_URL=... npm run migrate:v1-to-v2   # Override DATABASE_URL
 *   PRODUCTION=true npm run migrate:v1-to-v2    # Force production mode (requires confirmation)
 */

import { PrismaClient } from '@prisma/client';
import * as readline from 'node:readline';
import type { OutputMapping } from '../src/lib/types/output-mapping';
import type { OutputMappingV2 } from '../src/lib/types/output-mapping-v2';

/**
 * Convert v1 FieldMapping to v2 template string
 */
function fieldMappingToTemplate(mapping: any): string | undefined {
  if (!mapping) return undefined;

  // Try segments first
  if (mapping.segments && Array.isArray(mapping.segments)) {
    return mapping.segments.map((seg: any) => {
      if (seg.type === 'field' && seg.field?.fieldPath) {
        return `{{${seg.field.fieldPath}}}`;
      } else if (seg.type === 'text' && seg.text) {
        return seg.text;
      }
      return '';
    }).join('');
  }

  // Legacy format
  if (mapping.fieldPath) {
    return `{{${mapping.fieldPath}}}`;
  }

  return mapping.fallback;
}

/**
 * Convert v1 OutputMapping to v2
 */
function convertV1ToV2(v1: OutputMapping): OutputMappingV2 {
  const v2: OutputMappingV2 = {
    version: 2,
    style: v1.style,
  };

  // Convert headline
  if (v1.slots?.headline) {
    v2.headline = fieldMappingToTemplate(v1.slots.headline);
  }

  // Convert preview
  if (v1.slots?.preview) {
    v2.preview = fieldMappingToTemplate(v1.slots.preview);
  }

  // Convert fullContent
  if (v1.slots?.fullContent) {
    v2.fullContent = fieldMappingToTemplate(v1.slots.fullContent);
  }

  // Convert items
  if (v1.slots?.items?.[0]) {
    const item = v1.slots.items[0];
    
    // Try to infer itemsSource from item label fieldPath
    if (item.label?.fieldPath) {
      // Extract array name from path like "items[].label" -> "items"
      const match = item.label.fieldPath.match(/^([^[]+)\[/);
      if (match) {
        v2.itemsSource = match[1];
      } else {
        v2.itemsSource = 'items'; // Default
      }
    } else {
      v2.itemsSource = 'items'; // Default
    }
    
    if (item.label) {
      v2.itemLabel = fieldMappingToTemplate(item.label);
    }
    if (item.sublabel) {
      v2.itemSublabel = fieldMappingToTemplate(item.sublabel);
    }
    if (item.image) {
      v2.itemImage = fieldMappingToTemplate(item.image);
    }
    if (item.emoji) {
      v2.itemEmoji = fieldMappingToTemplate(item.emoji);
    }
    if (item.icon) {
      v2.itemIcon = fieldMappingToTemplate(item.icon);
    }
  }

  // Convert stats
  if (v1.slots?.stats?.[0]) {
    const stat = v1.slots.stats[0];
    
    // Try to infer statsSource
    if (stat.value?.fieldPath) {
      const match = stat.value.fieldPath.match(/^([^[]+)\[/);
      if (match) {
        v2.statsSource = match[1];
      } else {
        v2.statsSource = 'stats'; // Default
      }
    } else {
      v2.statsSource = 'stats'; // Default
    }
    
    if (stat.value) {
      v2.statValue = fieldMappingToTemplate(stat.value);
    }
    if (stat.label) {
      v2.statLabel = fieldMappingToTemplate(stat.label);
    }
    if (stat.emoji) {
      v2.statEmoji = fieldMappingToTemplate(stat.emoji);
    }
    if (stat.trend) {
      v2.statTrend = fieldMappingToTemplate(stat.trend);
    }
  }

  // Convert images
  if (v1.slots?.images) {
    const imagesMapping = v1.slots.images;
    if (imagesMapping.fieldPath) {
      // Extract array name
      const match = imagesMapping.fieldPath.match(/^([^[]+)/);
      if (match) {
        v2.imagesSource = match[1];
      } else {
        v2.imagesSource = imagesMapping.fieldPath;
      }
    }
  }

  return v2;
}

/**
 * Create Prisma client with explicit DATABASE_URL
 */
function createPrismaClient(): PrismaClient {
  const databaseUrl = process.env.DATABASE_URL;
  
  if (!databaseUrl) {
    throw new Error('DATABASE_URL environment variable is required');
  }

  // Detect production from DATABASE_URL
  const isProduction = databaseUrl.includes('.prod.') || 
                       databaseUrl.includes('prod-') ||
                       databaseUrl.includes('production') ||
                       process.env.PRODUCTION === 'true';

  if (isProduction) {
    console.warn('\n⚠️  WARNING: Running migration against PRODUCTION database!');
    console.warn(`   DATABASE_URL: ${databaseUrl.replace(/:[^:@]+@/, ':****@')}`);
  }

  return new PrismaClient({
    datasources: {
      db: {
        url: databaseUrl,
      },
    },
    log: isProduction ? ['error', 'warn'] : ['query', 'error', 'warn'],
  });
}

/**
 * Prompt for confirmation in production
 */
async function confirmProduction(): Promise<boolean> {
  const databaseUrl = process.env.DATABASE_URL || '';
  const isProduction = databaseUrl.includes('.prod.') || 
                       databaseUrl.includes('prod-') ||
                       databaseUrl.includes('production') ||
                       process.env.PRODUCTION === 'true';

  if (!isProduction) {
    return true; // Auto-confirm for non-production
  }

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  return new Promise((resolve) => {
    rl.question('\n⚠️  Are you sure you want to run this migration on PRODUCTION? (yes/no): ', (answer) => {
      rl.close();
      resolve(answer.toLowerCase() === 'yes' || answer.toLowerCase() === 'y');
    });
  });
}

/**
 * Migrate all prophecies from v1 to v2
 */
async function migrateAll() {
  console.log('Starting v1 to v2 output mapping migration...\n');

  // Check database URL
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error('❌ ERROR: DATABASE_URL environment variable is required');
    console.error('   Set it in .env or pass it as: DATABASE_URL=... npm run migrate:v1-to-v2');
    process.exit(1);
  }

  // Confirm for production
  const confirmed = await confirmProduction();
  if (!confirmed) {
    console.log('Migration cancelled.');
    process.exit(0);
  }

  // Create Prisma client with explicit database URL
  const prisma = createPrismaClient();

  const prophecies = await prisma.prophecy.findMany({
    where: {
      outputMappingJson: { not: null },
    },
    select: {
      id: true,
      name: true,
      outputMappingJson: true,
    },
  });

  console.log(`Found ${prophecies.length} prophecies with mappings`);

  let migrated = 0;
  let skipped = 0;
  let errors = 0;

  for (const prophecy of prophecies) {
    try {
      const mapping = prophecy.outputMappingJson as OutputMapping | null;
      
      if (!mapping) {
        skipped++;
        continue;
      }

      // Skip if already v2
      if (mapping.version === 2) {
        skipped++;
        continue;
      }

      // Convert to v2
      const v2Mapping = convertV1ToV2(mapping);

      // Update prophecy
      await prisma.prophecy.update({
        where: { id: prophecy.id },
        data: {
          outputMappingJson: v2Mapping as any,
        },
      });

      migrated++;
      console.log(`✓ Migrated: ${prophecy.name} (${prophecy.id})`);
    } catch (error) {
      errors++;
      console.error(`✗ Error migrating ${prophecy.name} (${prophecy.id}):`, error);
    }
  }

  console.log('\nMigration complete!');
  console.log(`  Migrated: ${migrated}`);
  console.log(`  Skipped: ${skipped}`);
  console.log(`  Errors: ${errors}`);

  // Close Prisma connection
  await prisma.$disconnect();
}

// Run migration if called directly
if (require.main === module) {
  migrateAll()
    .then(() => {
      console.log('Done!');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Migration failed:', error);
      process.exit(1);
    });
}

export { convertV1ToV2, migrateAll };
