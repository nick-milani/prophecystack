import { Command } from 'commander';
import { input, select, confirm } from '@inquirer/prompts';
import { ApiClient } from '../utils/api-client.js';
import chalk from 'chalk';
import ora from 'ora';
import { table } from 'table';

interface Trigger {
  id: string;
  name: string;
  triggerType: 'schedule' | 'api' | 'webhook' | 'manual';
  isEnabled: boolean;
  cronExpression?: string;
  intervalMinutes?: number;
  apiPath?: string;
  apiKeyRequired?: boolean;
  environmentId?: string;
  environmentName?: string;
}

export function createTriggerCommand(program: Command) {
  const trigger = program.command('trigger');

  trigger
    .alias('triggers')
    .description('Manage prophecy triggers');

  trigger
    .command('list <prophecy-id>')
    .alias('ls')
    .description('List triggers for a prophecy')
    .option('--json', 'Output as JSON')
    .action(async (prophecyId: string, options: any) => {
      const spinner = ora('Loading triggers...').start();
      try {
        const client = new ApiClient();
        const triggers = await client.get<Trigger[]>(`/api/prophecies/${prophecyId}/triggers`);
        spinner.stop();

        if (options.json) {
          console.log(JSON.stringify(triggers, null, 2));
          return;
        }

        if (triggers.length === 0) {
          console.log(chalk.yellow('No triggers found'));
          console.log(chalk.gray(`Run 'proph trigger add ${prophecyId}' to add one`));
          return;
        }

        const tableData = [
          ['Type', 'Name', 'Schedule/Path', 'Enabled', 'Environment'],
          ...triggers.map(t => [
            formatTriggerType(t.triggerType),
            t.name || '-',
            formatTriggerConfig(t),
            t.isEnabled ? chalk.green('✓') : chalk.red('✗'),
            t.environmentName || '-'
          ])
        ];

        console.log(table(tableData));
      } catch (error: any) {
        spinner.fail('Failed to load triggers');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  trigger
    .command('add <prophecy-id>')
    .description('Add a trigger to a prophecy')
    .option('-t, --type <type>', 'Trigger type (schedule, api, webhook)')
    .option('-c, --cron <expression>', 'Cron expression for schedule triggers')
    .option('-i, --interval <minutes>', 'Interval in minutes for schedule triggers')
    .option('-e, --env <id>', 'Environment ID')
    .action(async (prophecyId: string, options: any) => {
      try {
        // Select trigger type
        const triggerType = options.type || await select({
          message: 'Trigger type:',
          choices: [
            { name: '⏰ Schedule - Run on a schedule', value: 'schedule' },
            { name: '🔗 API - Trigger via API call', value: 'api' },
            { name: '🪝 Webhook - Trigger from external webhook', value: 'webhook' },
          ]
        });

        const triggerData: any = {
          triggerType,
          isEnabled: true,
        };

        // Configure based on type
        if (triggerType === 'schedule') {
          if (options.cron) {
            triggerData.cronExpression = options.cron;
          } else if (options.interval) {
            triggerData.intervalMinutes = parseInt(options.interval, 10);
          } else {
            const scheduleType = await select({
              message: 'Schedule type:',
              choices: [
                { name: 'Cron expression', value: 'cron' },
                { name: 'Interval (every N minutes)', value: 'interval' },
                { name: 'Daily at specific time', value: 'daily' },
              ]
            });

            if (scheduleType === 'cron') {
              triggerData.cronExpression = await input({
                message: 'Cron expression (e.g., "0 9 * * *" for 9 AM daily):',
              });
            } else if (scheduleType === 'interval') {
              const minutes = await input({
                message: 'Interval in minutes:',
                default: '60',
              });
              triggerData.intervalMinutes = parseInt(minutes, 10);
            } else if (scheduleType === 'daily') {
              const hour = await input({
                message: 'Hour (0-23):',
                default: '9',
              });
              triggerData.cronExpression = `0 ${hour} * * *`;
            }
          }

          triggerData.name = `Schedule (${triggerData.cronExpression || `every ${triggerData.intervalMinutes} min`})`;
        } else if (triggerType === 'api') {
          const requireKey = await confirm({
            message: 'Require API key for this trigger?',
            default: true,
          });
          triggerData.apiKeyRequired = requireKey;
          triggerData.name = 'API Trigger';
        } else if (triggerType === 'webhook') {
          triggerData.name = 'Webhook Trigger';
        }

        // Add environment if specified
        if (options.env) {
          triggerData.environmentId = options.env;
        }

        const spinner = ora('Adding trigger...').start();
        const client = new ApiClient();
        const result = await client.post<Trigger>(`/api/prophecies/${prophecyId}/triggers`, triggerData);
        spinner.succeed(`Added ${triggerType} trigger`);

        if (triggerType === 'api' && result.apiPath) {
          console.log(chalk.cyan(`\nAPI Endpoint: POST /api/trigger/${result.apiPath}`));
        }
      } catch (error: any) {
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  trigger
    .command('enable <prophecy-id> <trigger-id>')
    .description('Enable a trigger')
    .action(async (prophecyId: string, triggerId: string) => {
      const spinner = ora('Enabling trigger...').start();
      try {
        const client = new ApiClient();
        await client.patch(`/api/prophecies/${prophecyId}/triggers/${triggerId}`, {
          isEnabled: true,
        });
        spinner.succeed('Trigger enabled');
      } catch (error: any) {
        spinner.fail('Failed to enable trigger');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  trigger
    .command('disable <prophecy-id> <trigger-id>')
    .description('Disable a trigger')
    .action(async (prophecyId: string, triggerId: string) => {
      const spinner = ora('Disabling trigger...').start();
      try {
        const client = new ApiClient();
        await client.patch(`/api/prophecies/${prophecyId}/triggers/${triggerId}`, {
          isEnabled: false,
        });
        spinner.succeed('Trigger disabled');
      } catch (error: any) {
        spinner.fail('Failed to disable trigger');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  trigger
    .command('delete <prophecy-id> <trigger-id>')
    .alias('rm')
    .description('Delete a trigger')
    .option('--force', 'Skip confirmation')
    .action(async (prophecyId: string, triggerId: string, options: any) => {
      if (!options.force) {
        const confirmed = await confirm({
          message: 'Are you sure you want to delete this trigger?',
        });
        if (!confirmed) {
          console.log(chalk.yellow('Cancelled'));
          return;
        }
      }

      const spinner = ora('Deleting trigger...').start();
      try {
        const client = new ApiClient();
        await client.delete(`/api/prophecies/${prophecyId}/triggers/${triggerId}`);
        spinner.succeed('Trigger deleted');
      } catch (error: any) {
        spinner.fail('Failed to delete trigger');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });
}

function formatTriggerType(type: string): string {
  switch (type) {
    case 'schedule':
      return '⏰ schedule';
    case 'api':
      return '🔗 api';
    case 'webhook':
      return '🪝 webhook';
    case 'manual':
      return '👆 manual';
    default:
      return type;
  }
}

function formatTriggerConfig(trigger: Trigger): string {
  if (trigger.cronExpression) {
    return trigger.cronExpression;
  }
  if (trigger.intervalMinutes) {
    return `every ${trigger.intervalMinutes} min`;
  }
  if (trigger.apiPath) {
    return `/api/trigger/${trigger.apiPath}`;
  }
  return '-';
}
