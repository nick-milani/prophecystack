import { Command } from 'commander';
import { ApiClient } from '../utils/api-client.js';
import chalk from 'chalk';
import ora from 'ora';
import { table } from 'table';

interface Run {
  id: string;
  prophecyName: string;
  status: string;
  startedAt: string;
  completedAt?: string;
  error?: string;
}

export function createRunCommand(program: Command) {
  const run = program.command('run');

  run
    .command('list')
    .alias('ls')
    .description('List prophecy runs')
    .option('-p, --prophecy <id>', 'Filter by prophecy ID')
    .option('--json', 'Output as JSON')
    .action(async (options) => {
      const spinner = ora('Loading runs...').start();
      try {
        const client = new ApiClient();
        const endpoint = options.prophecy
          ? `/api/runs?prophecyId=${options.prophecy}`
          : '/api/runs';
        
        const runs = await client.get<Run[]>(endpoint);
        spinner.stop();

        if (options.json) {
          console.log(JSON.stringify(runs, null, 2));
          return;
        }

        if (runs.length === 0) {
          console.log(chalk.yellow('No runs found'));
          return;
        }

        const tableData = [
          ['ID', 'Prophecy', 'Status', 'Started', 'Duration'],
          ...runs.map(r => [
            r.id.substring(0, 8) + '...',
            r.prophecyName,
            r.status,
            new Date(r.startedAt).toLocaleString(),
            r.completedAt
              ? `${new Date(r.completedAt).getTime() - new Date(r.startedAt).getTime()}ms`
              : 'Running'
          ])
        ];

        console.log(table(tableData));
      } catch (error: any) {
        spinner.fail('Failed to load runs');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  run
    .command('show <id>')
    .description('Show run details')
    .option('--json', 'Output as JSON')
    .action(async (id: string, options: any) => {
      const spinner = ora('Loading run...').start();
      try {
        const client = new ApiClient();
        const run = await client.get<Run>(`/api/runs/${id}`);
        spinner.stop();

        if (options.json) {
          console.log(JSON.stringify(run, null, 2));
          return;
        }

        console.log(chalk.bold('\nRun Details'));
        console.log(`${chalk.bold('ID:')} ${run.id}`);
        console.log(`${chalk.bold('Prophecy:')} ${run.prophecyName}`);
        console.log(`${chalk.bold('Status:')} ${run.status}`);
        console.log(`${chalk.bold('Started:')} ${new Date(run.startedAt).toLocaleString()}`);
        if (run.completedAt) {
          console.log(`${chalk.bold('Completed:')} ${new Date(run.completedAt).toLocaleString()}`);
        }
        if (run.error) {
          console.log(chalk.red(`${chalk.bold('Error:')} ${run.error}`));
        }
      } catch (error: any) {
        spinner.fail('Failed to load run');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });
}

