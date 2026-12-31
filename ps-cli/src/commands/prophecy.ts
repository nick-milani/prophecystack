import { Command } from 'commander';
import { input, select } from '@inquirer/prompts';
import { ApiClient } from '../utils/api-client.js';
import chalk from 'chalk';
import ora from 'ora';
import { table } from 'table';

interface Prophecy {
  id: string;
  name: string;
  description?: string;
  status: string;
  visibility?: string;
  outputStyle?: string;
  schedule?: string;
  workspace: string;
  workspaceId?: string;
  lastRun?: string;
  createdAt: string;
  updatedAt: string;
  icon?: string;
}

export function createProphecyCommand(program: Command) {
  const prophecy = program.command('prophecy');

  prophecy
    .command('list')
    .alias('ls')
    .description('List all prophecies')
    .option('-w, --workspace <id>', 'Filter by workspace ID')
    .option('--json', 'Output as JSON')
    .action(async (options) => {
      const spinner = ora('Loading prophecies...').start();
      try {
        const client = new ApiClient();
        const endpoint = options.workspace 
          ? `/api/prophecies?workspaceId=${options.workspace}`
          : '/api/prophecies';
        
        const prophecies = await client.get<Prophecy[]>(endpoint);
        spinner.stop();

        if (options.json) {
          console.log(JSON.stringify(prophecies, null, 2));
          return;
        }

        if (prophecies.length === 0) {
          console.log(chalk.yellow('No prophecies found'));
          return;
        }

        const tableData = [
          ['ID', 'Name', 'Status', 'Workspace', 'Last Run'],
          ...prophecies.map(p => [
            p.id.substring(0, 8) + '...',
            p.name,
            p.status,
            p.workspace,
            p.lastRun ? new Date(p.lastRun).toLocaleDateString() : 'Never'
          ])
        ];

        console.log(table(tableData));
      } catch (error: any) {
        spinner.fail('Failed to load prophecies');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  prophecy
    .command('create')
    .description('Create a new prophecy')
    .option('-n, --name <name>', 'Prophecy name')
    .option('-d, --description <description>', 'Description')
    .option('-w, --workspace <id>', 'Workspace ID')
    .action(async (options) => {
      const spinner = ora('Creating prophecy...').start();
      try {
        const name = options.name || await input({ message: 'Prophecy name:' });
        const description = options.description || await input({ 
          message: 'Description (optional):',
          default: ''
        });

        const client = new ApiClient();
        const prophecy = await client.post<Prophecy>('/api/prophecies', {
          name,
          description: description || undefined,
          workspaceId: options.workspace,
        });

        spinner.succeed(`Created prophecy: ${prophecy.name}`);
        console.log(chalk.green(`ID: ${prophecy.id}`));
        console.log(chalk.gray(`Run 'proph prophecy show ${prophecy.id}' to view details`));
      } catch (error: any) {
        spinner.fail('Failed to create prophecy');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  prophecy
    .command('show <id>')
    .description('Show prophecy details')
    .option('--json', 'Output as JSON')
    .action(async (id: string, options: any) => {
      const spinner = ora('Loading prophecy...').start();
      try {
        const client = new ApiClient();
        const prophecy = await client.get<Prophecy>(`/api/prophecies/${id}`);
        spinner.stop();

        if (options.json) {
          console.log(JSON.stringify(prophecy, null, 2));
          return;
        }

        console.log(chalk.bold('\n' + (prophecy.icon ? prophecy.icon + ' ' : '') + prophecy.name));
        if (prophecy.description) {
          console.log(chalk.gray(prophecy.description));
        }
        console.log();
        console.log(`${chalk.bold('Status:')} ${formatStatus(prophecy.status)}`);
        console.log(`${chalk.bold('Visibility:')} ${formatVisibility(prophecy.visibility || 'private')}`);
        if (prophecy.outputStyle) {
          console.log(`${chalk.bold('Output Style:')} ${prophecy.outputStyle}`);
        }
        if (prophecy.schedule) {
          console.log(`${chalk.bold('Schedule:')} ${prophecy.schedule}`);
        }
        console.log(`${chalk.bold('Workspace:')} ${prophecy.workspace}`);
        console.log(`${chalk.bold('ID:')} ${prophecy.id}`);
        console.log(`${chalk.bold('Last Run:')} ${prophecy.lastRun ? new Date(prophecy.lastRun).toLocaleString() : 'Never'}`);
        console.log(`${chalk.bold('Created:')} ${new Date(prophecy.createdAt).toLocaleString()}`);
        console.log(`${chalk.bold('Updated:')} ${new Date(prophecy.updatedAt).toLocaleString()}`);
      } catch (error: any) {
        spinner.fail('Failed to load prophecy');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  prophecy
    .command('test <id>')
    .description('Test a prophecy execution')
    .option('-e, --env <id>', 'Environment ID')
    .option('--watch', 'Watch for completion')
    .action(async (id: string, options: any) => {
      const spinner = ora('Executing prophecy...').start();
      try {
        const client = new ApiClient();
        const result = await client.post<{
          runId: string;
          status: string;
          totalDurationMs: number;
          stepResults: any[];
        }>(`/api/prophecies/${id}/execute`, {
          environmentId: options.env,
          isTestRun: true,
        });

        spinner.succeed(`Execution started: ${result.runId}`);
        
        if (result.status) {
          console.log(chalk.bold(`\nStatus: ${result.status}`));
          console.log(chalk.bold(`Duration: ${result.totalDurationMs}ms`));
          
          if (result.stepResults) {
            console.log(chalk.bold('\nStep Results:'));
            result.stepResults.forEach((step: any, index: number) => {
              const icon = step.status === 'success' ? chalk.green('✓') : chalk.red('✗');
              console.log(`  ${icon} ${step.stepName || `Step ${index + 1}`}: ${step.status}`);
              if (step.error) {
                console.log(chalk.red(`    Error: ${step.error}`));
              }
            });
          }
        }

        if (options.watch) {
          console.log(chalk.yellow('\nWatching for completion...'));
          // TODO: Implement polling for run status
        }
      } catch (error: any) {
        spinner.fail('Failed to execute prophecy');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  prophecy
    .command('delete <id>')
    .description('Delete a prophecy')
    .option('--force', 'Skip confirmation')
    .action(async (id: string, options: any) => {
      if (!options.force) {
        const confirm = await input({
          message: `Are you sure you want to delete prophecy ${id}? (yes/no):`,
        });
        if (confirm.toLowerCase() !== 'yes') {
          console.log(chalk.yellow('Cancelled'));
          return;
        }
      }

      const spinner = ora('Deleting prophecy...').start();
      try {
        const client = new ApiClient();
        await client.delete(`/api/prophecies/${id}`);
        spinner.succeed('Prophecy deleted');
      } catch (error: any) {
        spinner.fail('Failed to delete prophecy');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  // Visibility command
  prophecy
    .command('visibility <id> [level]')
    .description('Get or set prophecy visibility (private, unlisted, public)')
    .action(async (id: string, level?: string) => {
      const client = new ApiClient();

      if (!level) {
        // Get current visibility
        const spinner = ora('Loading prophecy...').start();
        try {
          const prophecy = await client.get<Prophecy>(`/api/prophecies/${id}`);
          spinner.stop();
          console.log(`${chalk.bold('Visibility:')} ${formatVisibility(prophecy.visibility || 'private')}`);
        } catch (error: any) {
          spinner.fail('Failed to load prophecy');
          console.error(chalk.red(error.message));
          process.exit(1);
        }
      } else {
        // Set visibility
        const validLevels = ['private', 'unlisted', 'public'];
        if (!validLevels.includes(level)) {
          console.error(chalk.red(`Invalid visibility level. Must be one of: ${validLevels.join(', ')}`));
          process.exit(1);
        }

        const spinner = ora(`Setting visibility to ${level}...`).start();
        try {
          await client.patch(`/api/prophecies/${id}`, { visibility: level });
          spinner.succeed(`Visibility set to ${formatVisibility(level)}`);
        } catch (error: any) {
          spinner.fail('Failed to update visibility');
          console.error(chalk.red(error.message));
          process.exit(1);
        }
      }
    });

  // Pause command
  prophecy
    .command('pause <id>')
    .description('Pause a prophecy (stop scheduled runs)')
    .action(async (id: string) => {
      const spinner = ora('Pausing prophecy...').start();
      try {
        const client = new ApiClient();
        await client.patch(`/api/prophecies/${id}`, { status: 'paused' });
        spinner.succeed('Prophecy paused');
        console.log(chalk.gray('Scheduled runs will not execute until resumed'));
      } catch (error: any) {
        spinner.fail('Failed to pause prophecy');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  // Resume command
  prophecy
    .command('resume <id>')
    .alias('activate')
    .description('Resume/activate a prophecy')
    .action(async (id: string) => {
      const spinner = ora('Resuming prophecy...').start();
      try {
        const client = new ApiClient();
        await client.patch(`/api/prophecies/${id}`, { status: 'active' });
        spinner.succeed('Prophecy activated');
      } catch (error: any) {
        spinner.fail('Failed to resume prophecy');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  // Output style command
  prophecy
    .command('output <id> [style]')
    .description('Get or set output style (text, carousel, list, cards, grid, stats, summary)')
    .action(async (id: string, style?: string) => {
      const client = new ApiClient();

      if (!style) {
        // Get current output style
        const spinner = ora('Loading prophecy...').start();
        try {
          const prophecy = await client.get<Prophecy>(`/api/prophecies/${id}`);
          spinner.stop();
          console.log(`${chalk.bold('Output Style:')} ${prophecy.outputStyle || 'text'}`);
        } catch (error: any) {
          spinner.fail('Failed to load prophecy');
          console.error(chalk.red(error.message));
          process.exit(1);
        }
      } else {
        // Set output style
        const validStyles = ['text', 'carousel', 'list', 'cards', 'grid', 'stats', 'summary'];
        if (!validStyles.includes(style)) {
          console.error(chalk.red(`Invalid output style. Must be one of: ${validStyles.join(', ')}`));
          process.exit(1);
        }

        const spinner = ora(`Setting output style to ${style}...`).start();
        try {
          await client.patch(`/api/prophecies/${id}`, { outputStyle: style });
          spinner.succeed(`Output style set to ${style}`);
        } catch (error: any) {
          spinner.fail('Failed to update output style');
          console.error(chalk.red(error.message));
          process.exit(1);
        }
      }
    });
}

// Helper functions
function formatStatus(status: string): string {
  switch (status) {
    case 'active':
      return chalk.green('● active');
    case 'paused':
      return chalk.yellow('○ paused');
    case 'draft':
      return chalk.gray('◌ draft');
    case 'deleted':
      return chalk.red('✗ deleted');
    default:
      return status;
  }
}

function formatVisibility(visibility: string): string {
  switch (visibility) {
    case 'private':
      return chalk.gray('🔒 private');
    case 'unlisted':
      return chalk.yellow('🔗 unlisted');
    case 'public':
      return chalk.green('🌍 public');
    default:
      return visibility;
  }
}

