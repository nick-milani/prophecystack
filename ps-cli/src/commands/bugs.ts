import { Command } from 'commander';
import chalk from 'chalk';
import { ApiClient } from '../utils/api-client.js';
import { isAuthenticated } from '../utils/config.js';

interface Bug {
  id: string;
  title: string;
  description: string;
  status: 'open' | 'in_progress' | 'fixed' | 'wont_fix';
  priority: 'low' | 'medium' | 'high' | 'critical';
  autoFix: boolean;
  fixNotes: string | null;
  fixAttempts: number;
  lastFixAttempt: string | null;
  createdAt: string;
  updatedAt: string;
  fixedAt: string | null;
  createdBy: {
    id: string;
    email: string;
  } | null;
}

interface BugsResponse {
  bugs: Bug[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
}

const api = new ApiClient();

function formatDate(dateStr: string | null): string {
  if (!dateStr) return 'N/A';
  return new Date(dateStr).toLocaleString();
}

function getStatusColor(status: string): string {
  switch (status) {
    case 'open':
      return chalk.red(status);
    case 'in_progress':
      return chalk.yellow(status);
    case 'fixed':
      return chalk.green(status);
    case 'wont_fix':
      return chalk.gray(status);
    default:
      return status;
  }
}

function getPriorityColor(priority: string): string {
  switch (priority) {
    case 'critical':
      return chalk.bgRed.white(` ${priority} `);
    case 'high':
      return chalk.red(priority);
    case 'medium':
      return chalk.yellow(priority);
    case 'low':
      return chalk.gray(priority);
    default:
      return priority;
  }
}

export function registerBugsCommands(program: Command) {
  const bugs = program
    .command('bugs')
    .description('Query and manage bugs from production');

  // List bugs
  bugs
    .command('list')
    .description('List bugs with optional filters')
    .option('-s, --status <status>', 'Filter by status (open, in_progress, fixed, wont_fix)')
    .option('-p, --priority <priority>', 'Filter by priority (low, medium, high, critical)')
    .option('-a, --auto-fix', 'Show only auto-fixable bugs')
    .option('-o, --open', 'Show only open bugs (shorthand for --status open)')
    .option('-l, --limit <number>', 'Limit results', '50')
    .option('--json', 'Output as JSON')
    .action(async (options) => {
      if (!isAuthenticated()) {
        console.error(chalk.red('Not authenticated. Run `proph auth login` first.'));
        process.exit(1);
      }

      try {
        const params = new URLSearchParams();
        
        if (options.open) {
          params.append('status', 'open');
        } else if (options.status) {
          params.append('status', options.status);
        }
        
        if (options.priority) {
          params.append('priority', options.priority);
        }
        
        if (options.autoFix) {
          params.append('autoFix', 'true');
        }
        
        params.append('limit', options.limit);

        const response = await api.get<BugsResponse>(`/api/bugs?${params.toString()}`);

        if (options.json) {
          console.log(JSON.stringify(response, null, 2));
          return;
        }

        const { bugs, pagination } = response;

        if (bugs.length === 0) {
          console.log(chalk.yellow('No bugs found matching criteria.'));
          return;
        }

        console.log(chalk.cyan(`\n📋 Bugs (${pagination.total} total)\n`));
        console.log(chalk.gray('─'.repeat(80)));

        for (const bug of bugs) {
          console.log(
            `${chalk.bold(bug.title)} ${getPriorityColor(bug.priority)}`
          );
          console.log(
            `   ID: ${chalk.gray(bug.id)} | Status: ${getStatusColor(bug.status)} | Auto-fix: ${bug.autoFix ? chalk.green('Yes') : chalk.gray('No')}`
          );
          console.log(`   ${chalk.gray(bug.description.substring(0, 100))}${bug.description.length > 100 ? '...' : ''}`);
          console.log(`   Created: ${chalk.gray(formatDate(bug.createdAt))}`);
          if (bug.fixNotes) {
            console.log(`   Fix Notes: ${chalk.yellow(bug.fixNotes.substring(0, 80))}${bug.fixNotes.length > 80 ? '...' : ''}`);
          }
          console.log(chalk.gray('─'.repeat(80)));
        }

        if (pagination.hasMore) {
          console.log(chalk.gray(`\nShowing ${bugs.length} of ${pagination.total}. Use --limit to see more.`));
        }
      } catch (error: any) {
        console.error(chalk.red('Error fetching bugs:'), error.message);
        process.exit(1);
      }
    });

  // Get single bug details
  bugs
    .command('get <id>')
    .description('Get detailed information about a specific bug')
    .option('--json', 'Output as JSON')
    .action(async (id, options) => {
      if (!isAuthenticated()) {
        console.error(chalk.red('Not authenticated. Run `proph auth login` first.'));
        process.exit(1);
      }

      try {
        const response = await api.get<BugsResponse>(`/api/bugs?limit=1000`);
        const bug = response.bugs.find(b => b.id === id || b.id.startsWith(id));

        if (!bug) {
          console.error(chalk.red(`Bug not found: ${id}`));
          process.exit(1);
        }

        if (options.json) {
          console.log(JSON.stringify(bug, null, 2));
          return;
        }

        console.log(chalk.cyan('\n🐛 Bug Details\n'));
        console.log(chalk.gray('─'.repeat(60)));
        console.log(`${chalk.bold('Title:')} ${bug.title}`);
        console.log(`${chalk.bold('ID:')} ${bug.id}`);
        console.log(`${chalk.bold('Status:')} ${getStatusColor(bug.status)}`);
        console.log(`${chalk.bold('Priority:')} ${getPriorityColor(bug.priority)}`);
        console.log(`${chalk.bold('Auto-fix:')} ${bug.autoFix ? chalk.green('Yes') : chalk.gray('No')}`);
        console.log(`${chalk.bold('Fix Attempts:')} ${bug.fixAttempts}`);
        console.log(chalk.gray('─'.repeat(60)));
        console.log(`${chalk.bold('Description:')}`);
        console.log(bug.description);
        console.log(chalk.gray('─'.repeat(60)));
        if (bug.fixNotes) {
          console.log(`${chalk.bold('Fix Notes:')}`);
          console.log(chalk.yellow(bug.fixNotes));
          console.log(chalk.gray('─'.repeat(60)));
        }
        console.log(`${chalk.bold('Created:')} ${formatDate(bug.createdAt)}`);
        console.log(`${chalk.bold('Updated:')} ${formatDate(bug.updatedAt)}`);
        if (bug.fixedAt) {
          console.log(`${chalk.bold('Fixed:')} ${formatDate(bug.fixedAt)}`);
        }
        if (bug.createdBy) {
          console.log(`${chalk.bold('Created by:')} ${bug.createdBy.email}`);
        }
      } catch (error: any) {
        console.error(chalk.red('Error fetching bug:'), error.message);
        process.exit(1);
      }
    });

  // Update bug status
  bugs
    .command('update <id>')
    .description('Update a bug')
    .option('-s, --status <status>', 'Set status (open, in_progress, fixed, wont_fix)')
    .option('-p, --priority <priority>', 'Set priority (low, medium, high, critical)')
    .option('-n, --notes <notes>', 'Add fix notes')
    .option('--auto-fix <boolean>', 'Enable/disable auto-fix')
    .action(async (id, options) => {
      if (!isAuthenticated()) {
        console.error(chalk.red('Not authenticated. Run `proph auth login` first.'));
        process.exit(1);
      }

      const updateData: any = { id };
      
      if (options.status) updateData.status = options.status;
      if (options.priority) updateData.priority = options.priority;
      if (options.notes) updateData.fixNotes = options.notes;
      if (options.autoFix !== undefined) updateData.autoFix = options.autoFix === 'true';

      if (Object.keys(updateData).length === 1) {
        console.error(chalk.yellow('No updates specified. Use --status, --priority, --notes, or --auto-fix'));
        process.exit(1);
      }

      try {
        const response = await api.patch<{ bug: Bug }>('/api/bugs', updateData);
        console.log(chalk.green(`✓ Bug updated: ${response.bug.title}`));
        console.log(`  Status: ${getStatusColor(response.bug.status)}`);
        console.log(`  Priority: ${getPriorityColor(response.bug.priority)}`);
      } catch (error: any) {
        console.error(chalk.red('Error updating bug:'), error.message);
        process.exit(1);
      }
    });

  // Mark as fixed
  bugs
    .command('fix <id>')
    .description('Mark a bug as fixed')
    .option('-n, --notes <notes>', 'Add fix notes')
    .action(async (id, options) => {
      if (!isAuthenticated()) {
        console.error(chalk.red('Not authenticated. Run `proph auth login` first.'));
        process.exit(1);
      }

      try {
        const updateData: any = { id, status: 'fixed' };
        if (options.notes) updateData.fixNotes = options.notes;

        const response = await api.patch<{ bug: Bug }>('/api/bugs', updateData);
        console.log(chalk.green(`✓ Bug marked as fixed: ${response.bug.title}`));
      } catch (error: any) {
        console.error(chalk.red('Error marking bug as fixed:'), error.message);
        process.exit(1);
      }
    });

  // Quick summary
  bugs
    .command('summary')
    .description('Show bug summary statistics')
    .action(async () => {
      if (!isAuthenticated()) {
        console.error(chalk.red('Not authenticated. Run `proph auth login` first.'));
        process.exit(1);
      }

      try {
        const response = await api.get<BugsResponse>('/api/bugs?limit=1000');
        const bugs = response.bugs;

        const stats = {
          total: bugs.length,
          open: bugs.filter(b => b.status === 'open').length,
          inProgress: bugs.filter(b => b.status === 'in_progress').length,
          fixed: bugs.filter(b => b.status === 'fixed').length,
          wontFix: bugs.filter(b => b.status === 'wont_fix').length,
          critical: bugs.filter(b => b.priority === 'critical' && b.status === 'open').length,
          high: bugs.filter(b => b.priority === 'high' && b.status === 'open').length,
          autoFixable: bugs.filter(b => b.autoFix && b.status === 'open').length,
        };

        console.log(chalk.cyan('\n📊 Bug Summary\n'));
        console.log(chalk.gray('─'.repeat(40)));
        console.log(`Total bugs:      ${stats.total}`);
        console.log(`${chalk.red('Open:')}           ${stats.open}`);
        console.log(`${chalk.yellow('In Progress:')}   ${stats.inProgress}`);
        console.log(`${chalk.green('Fixed:')}          ${stats.fixed}`);
        console.log(`${chalk.gray('Won\'t Fix:')}      ${stats.wontFix}`);
        console.log(chalk.gray('─'.repeat(40)));
        console.log(`${chalk.bgRed.white(' Critical ')} open: ${stats.critical}`);
        console.log(`${chalk.red('High')} priority open:   ${stats.high}`);
        console.log(`Auto-fixable open:    ${stats.autoFixable}`);
        console.log(chalk.gray('─'.repeat(40)));
      } catch (error: any) {
        console.error(chalk.red('Error fetching summary:'), error.message);
        process.exit(1);
      }
    });

  return bugs;
}

