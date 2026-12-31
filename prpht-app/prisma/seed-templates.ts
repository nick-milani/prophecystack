import { PrismaClient } from '@prisma/client';
import { getAllTemplatesFromSchemas } from '../src/lib/templates/template-schema';

const prisma = new PrismaClient();

// Get templates from schema-driven definitions (scales to 1000s)
const STARTER_TEMPLATES = getAllTemplatesFromSchemas();

async function main() {
  console.log('Seeding templates from schema definitions...');
  
  for (const template of STARTER_TEMPLATES) {
    try {
      await prisma.dynamicTemplate.upsert({
        where: { templateId: template.templateId },
        create: {
          templateId: template.templateId,
          name: template.name,
          description: template.description,
          category: template.category,
          icon: template.icon,
          sfSymbol: template.sfSymbol,
          viralAngle: template.viralAngle || null,
          promptsJson: template.promptsJson as any,
          workflowJson: template.workflowJson as any,
          isActive: true,
          isBuiltIn: true,
          isWorldwide: template.isWorldwide,
          activatedAt: new Date(),
          // Note: createdByUserId is nullable, no need to set it for built-in templates
        },
        update: {
          name: template.name,
          description: template.description,
          promptsJson: template.promptsJson as any,
          workflowJson: template.workflowJson as any,
          isActive: true,
          isWorldwide: template.isWorldwide,
        },
      });
      console.log(`  ✓ ${template.name}`);
    } catch (error) {
      console.error(`  ✗ Failed to seed ${template.name}:`, error);
    }
  }
  
  console.log(`\nSeeded ${STARTER_TEMPLATES.length} templates from schemas!`);
}

main()
  .catch(console.error)
  .finally(() => prisma.$disconnect());
