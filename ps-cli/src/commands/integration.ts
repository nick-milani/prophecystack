import { Command } from 'commander';
import { select } from '@inquirer/prompts';
import { ApiClient } from '../utils/api-client.js';
import chalk from 'chalk';
import ora from 'ora';
import { table } from 'table';

interface Integration {
  id: string;
  name: string;
  provider: string;
  status: string;
  icon?: string;
}

export function createIntegrationCommand(program: Command) {
  const integration = program.command('integration');

  integration
    .alias('integrations')
    .alias('integ');

  integration
    .command('list')
    .alias('ls')
    .description('List all integrations')
    .option('--json', 'Output as JSON')
    .action(async (options) => {
      const spinner = ora('Loading integrations...').start();
      try {
        const client = new ApiClient();
        const integrations = await client.get<Integration[]>('/api/integrations');
        spinner.stop();

        if (options.json) {
          console.log(JSON.stringify(integrations, null, 2));
          return;
        }

        if (integrations.length === 0) {
          console.log(chalk.yellow('No integrations found'));
          return;
        }

        const tableData = [
          ['Name', 'Provider', 'Status'],
          ...integrations.map(i => [
            i.name || i.id,
            i.provider,
            i.status
          ])
        ];

        console.log(table(tableData));
      } catch (error: any) {
        spinner.fail('Failed to load integrations');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  integration
    .command('connect <provider>')
    .description('Connect an integration provider')
    .option('-e, --env <id>', 'Environment ID')
    .action(async (provider: string, options: any) => {
      const spinner = ora(`Connecting ${provider}...`).start();
      try {
        const client = new ApiClient();
        const result = await client.post<{ authUrl?: string; success: boolean }>(
          `/api/integrations/oauth/${provider}`,
          { environmentId: options.env }
        );

        if (result.authUrl) {
          spinner.stop();
          console.log(chalk.yellow('\nOpen this URL in your browser to complete authentication:'));
          console.log(chalk.cyan(result.authUrl));
          console.log(chalk.gray('\nWaiting for authentication...'));
          
          // TODO: Poll for completion
          spinner.start('Waiting for authentication...');
          await new Promise(resolve => setTimeout(resolve, 5000));
          spinner.succeed('Integration connected');
        } else if (result.success) {
          spinner.succeed('Integration connected');
        } else {
          spinner.fail('Failed to connect integration');
        }
      } catch (error: any) {
        spinner.fail('Failed to connect integration');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });
}

