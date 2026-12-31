/**
 * Template Audit Script
 * 
 * Audits all templates for prompt issues:
 * - Duplicate prompts
 * - Missing dependencies for showIf
 * - Prompts out of logical order
 * - Unused prompts
 * - Missing prompts for referenced variables
 */

import { PREBUILT_TEMPLATES, TemplatePrompt } from '../src/lib/templates/index';
import { auditTemplatePrompts } from '../src/lib/templates/prompt-generator';

interface AuditResult {
  templateId: string;
  templateName: string;
  issues: string[];
  suggestions: string[];
  promptSummary: {
    count: number;
    types: Record<string, number>;
    hasConditional: boolean;
  };
}

function auditAllTemplates(): AuditResult[] {
  const results: AuditResult[] = [];
  
  for (const template of PREBUILT_TEMPLATES) {
    const { issues, suggestions } = auditTemplatePrompts({
      name: template.name,
      prompts: template.prompts,
      workflow: template.workflow,
    });
    
    // Count prompt types
    const types: Record<string, number> = {};
    for (const prompt of template.prompts) {
      types[prompt.type] = (types[prompt.type] || 0) + 1;
    }
    
    // Check for specific issues
    
    // 1. Conditional prompts appearing before their dependency
    const promptIds = template.prompts.map(p => p.id);
    for (let i = 0; i < template.prompts.length; i++) {
      const prompt = template.prompts[i];
      if (prompt.showIf) {
        const depIndex = promptIds.indexOf(prompt.showIf.promptId);
        if (depIndex > i) {
          issues.push(`Prompt '${prompt.id}' appears BEFORE its showIf dependency '${prompt.showIf.promptId}'`);
        }
      }
    }
    
    // 2. Check for duplicate prompt IDs within the template
    const idCounts: Record<string, number> = {};
    for (const prompt of template.prompts) {
      idCounts[prompt.id] = (idCounts[prompt.id] || 0) + 1;
    }
    for (const [id, count] of Object.entries(idCounts)) {
      if (count > 1) {
        issues.push(`DUPLICATE: Prompt '${id}' appears ${count} times!`);
      }
    }
    
    // 3. Check for prompts with same label/type that might confuse users
    const labelTypeCombos: Record<string, string[]> = {};
    for (const prompt of template.prompts) {
      const key = `${prompt.type}`;
      if (!labelTypeCombos[key]) labelTypeCombos[key] = [];
      labelTypeCombos[key].push(prompt.id);
    }
    for (const [type, ids] of Object.entries(labelTypeCombos)) {
      if (ids.length > 1 && ['date', 'time', 'datetime', 'email', 'phone'].includes(type)) {
        suggestions.push(`Multiple '${type}' prompts: ${ids.join(', ')} - verify this is intentional`);
      }
    }
    
    results.push({
      templateId: template.id,
      templateName: template.name,
      issues,
      suggestions,
      promptSummary: {
        count: template.prompts.length,
        types,
        hasConditional: template.prompts.some(p => p.showIf),
      },
    });
  }
  
  return results;
}

// Run audit
const results = auditAllTemplates();

console.log('\n=== TEMPLATE AUDIT RESULTS ===\n');

let totalIssues = 0;
let totalSuggestions = 0;

for (const result of results) {
  console.log(`📦 ${result.templateName} (${result.templateId})`);
  console.log(`   Prompts: ${result.promptSummary.count} | Types: ${Object.entries(result.promptSummary.types).map(([t,c]) => `${t}:${c}`).join(', ')}`);
  
  if (result.issues.length > 0) {
    console.log('   ❌ ISSUES:');
    for (const issue of result.issues) {
      console.log(`      - ${issue}`);
      totalIssues++;
    }
  }
  
  if (result.suggestions.length > 0) {
    console.log('   💡 Suggestions:');
    for (const suggestion of result.suggestions) {
      console.log(`      - ${suggestion}`);
      totalSuggestions++;
    }
  }
  
  if (result.issues.length === 0 && result.suggestions.length === 0) {
    console.log('   ✅ No issues found');
  }
  
  console.log('');
}

console.log('=== SUMMARY ===');
console.log(`Total templates: ${results.length}`);
console.log(`Total issues: ${totalIssues}`);
console.log(`Total suggestions: ${totalSuggestions}`);

if (totalIssues > 0) {
  console.log('\n⚠️  Fix the issues above before deploying!');
  process.exit(1);
}
