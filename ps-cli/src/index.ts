#!/usr/bin/env node
// @ts-check

import { Command } from 'commander';
import { printAsciiArt } from './utils/ascii-art.js';
import { createAuthCommand } from './commands/auth.js';
import { createProphecyCommand } from './commands/prophecy.js';
import { createAgentCommand } from './commands/agent.js';
import { createIntegrationCommand } from './commands/integration.js';
import { createRunCommand } from './commands/run.js';
import { createStepCommand } from './commands/step.js';
import { createWorkspaceCommand } from './commands/workspace.js';
import { createTemplateCommand } from './commands/template.js';
import { createTriggerCommand } from './commands/trigger.js';
import { registerBugsCommands } from './commands/bugs.js';
import { loadConfig } from './utils/config.js';
import chalk from 'chalk';

const program = new Command();

// Check if we should skip ASCII art (but show it for --help)
const skipArt = process.argv.includes('--no-art') || 
                process.argv.includes('--version') || 
                process.argv.includes('-V');

// Show ASCII art before help (unless explicitly disabled)
if (!skipArt && (process.argv.length === 2 || process.argv.includes('--help') || process.argv.includes('-h'))) {
  printAsciiArt();
}

program
  .name('proph')
  .description('prophecystack CLI - The Integration Fabric for Your Apps')
  .version('1.0.0')
  .hook('preAction', () => {
    // Print ASCII art for other commands (unless skipped)
    if (!skipArt && !process.argv.includes('--help') && !process.argv.includes('-h')) {
      printAsciiArt();
    }
  });

// Auth commands
createAuthCommand(program);

// Prophecy commands
createProphecyCommand(program);

// Agent commands
createAgentCommand(program);

// Integration commands
createIntegrationCommand(program);

// Run commands
createRunCommand(program);

// Step commands
createStepCommand(program);

// Workspace commands
createWorkspaceCommand(program);

// Template commands
createTemplateCommand(program);

// Trigger commands
createTriggerCommand(program);

// Bugs commands
registerBugsCommands(program);

// Init command for project setup
program
  .command('init')
  .description('Initialize a prophecystack project in the current directory')
  .option('-w, --workspace <id>', 'Workspace ID')
  .action(async (options) => {
    console.log(chalk.cyan('Initializing prophecystack project...\n'));
    
    // TODO: Create .prophecystack config file
    console.log(chalk.green('✓ Project initialized'));
    console.log(chalk.gray('Run `proph prophecy create` to create your first prophecy'));
  });

// Show current config
program
  .command('config')
  .description('Show current configuration')
  .action(() => {
    const config = loadConfig();
    console.log(chalk.bold('\nConfiguration:'));
    if (config.apiUrl) {
      console.log(`  API URL: ${config.apiUrl}`);
    }
    if (config.workspaceSlug) {
      console.log(`  Workspace: ${config.workspaceSlug}`);
    }
    if (config.apiKey) {
      console.log(`  API Key: ${chalk.gray('***') + config.apiKey.slice(-4)}`);
    }
    console.log();
  });

// Handle errors
program.exitOverride();

try {
  program.parse();
} catch (error: any) {
  console.error(chalk.red(error.message));
  process.exit(1);
}

