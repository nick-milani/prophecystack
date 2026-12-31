import { Command } from 'commander';
import { input, select, confirm } from '@inquirer/prompts';
import { ApiClient } from '../utils/api-client.js';
import chalk from 'chalk';
import ora from 'ora';
import { table } from 'table';

interface Step {
  id: string;
  title: string;
  description?: string;
  language: 'javascript' | 'typescript' | 'python' | 'computer-use';
  code: string;
  isEnabled: boolean;
  validationStatus: 'untested' | 'validated' | 'failed';
  stepOrder: number;
}

export function createStepCommand(program: Command) {
  const step = program.command('step');

  step
    .command('list <prophecy-id>')
    .alias('ls')
    .description('List steps in a prophecy')
    .option('--json', 'Output as JSON')
    .action(async (prophecyId: string, options: any) => {
      const spinner = ora('Loading steps...').start();
      try {
        const client = new ApiClient();
        const steps = await client.get<Step[]>(`/api/prophecies/${prophecyId}/steps`);
        spinner.stop();

        if (options.json) {
          console.log(JSON.stringify(steps, null, 2));
          return;
        }

        if (steps.length === 0) {
          console.log(chalk.yellow('No steps found'));
          return;
        }

        const tableData = [
          ['Order', 'Title', 'Language', 'Status', 'Enabled'],
          ...steps
            .sort((a, b) => a.stepOrder - b.stepOrder)
            .map(s => [
              s.stepOrder.toString(),
              s.title,
              s.language,
              s.validationStatus,
              s.isEnabled ? chalk.green('✓') : chalk.red('✗')
            ])
        ];

        console.log(table(tableData));
      } catch (error: any) {
        spinner.fail('Failed to load steps');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  step
    .command('add <prophecy-id>')
    .description('Add a step to a prophecy')
    .option('-t, --title <title>', 'Step title')
    .option('-l, --language <lang>', 'Language (javascript|typescript|python|computer-use)')
    .option('-c, --code <code>', 'Step code')
    .option('--file <path>', 'Read code from file')
    .action(async (prophecyId: string, options: any) => {
      try {
        const title = options.title || await input({ message: 'Step title:' });
        const language = options.language || await select({
          message: 'Language:',
          choices: [
            { name: 'JavaScript', value: 'javascript' },
            { name: 'TypeScript', value: 'typescript' },
            { name: 'Python', value: 'python' },
            { name: 'Computer Use', value: 'computer-use' },
          ]
        });

        let code = options.code;
        if (options.file) {
          const fs = await import('fs');
          code = fs.readFileSync(options.file, 'utf-8');
        } else if (!code) {
          // For now, prompt for code file or use a simple input
          const codeInput = await input({
            message: 'Code (or path to file):',
          });
          
          if (codeInput.startsWith('/') || codeInput.startsWith('./') || codeInput.startsWith('../')) {
            const fs = await import('fs');
            code = fs.readFileSync(codeInput, 'utf-8');
          } else {
            code = codeInput;
          }
        }

        if (!code) {
          throw new Error('Code is required');
        }

        const spinner = ora('Adding step...').start();
        const client = new ApiClient();
        const step = await client.post<Step>(`/api/prophecies/${prophecyId}/steps`, {
          title,
          language,
          code,
          isEnabled: true,
          validationStatus: 'untested',
        });

        spinner.succeed(`Added step: ${step.title}`);
        console.log(chalk.green(`ID: ${step.id}`));
      } catch (error: any) {
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  step
    .command('update <prophecy-id> <step-id>')
    .description('Update a step')
    .option('-t, --title <title>', 'Step title')
    .option('-c, --code <code>', 'Step code')
    .option('--file <path>', 'Read code from file')
    .action(async (prophecyId: string, stepId: string, options: any) => {
      const spinner = ora('Updating step...').start();
      try {
        const updates: any = {};
        
        if (options.title) {
          updates.title = options.title;
        }

        if (options.code) {
          updates.code = options.code;
        } else if (options.file) {
          const fs = await import('fs');
          updates.code = fs.readFileSync(options.file, 'utf-8');
        }

        const client = new ApiClient();
        const step = await client.put<Step>(`/api/prophecies/${prophecyId}/steps/${stepId}`, updates);

        spinner.succeed(`Updated step: ${step.title}`);
      } catch (error: any) {
        spinner.fail('Failed to update step');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  step
    .command('test <prophecy-id> <step-id>')
    .description('Test a step')
    .option('-e, --env <id>', 'Environment ID')
    .option('--input <json>', 'Test input as JSON string')
    .option('--input-file <path>', 'Test input from JSON file')
    .action(async (prophecyId: string, stepId: string, options: any) => {
      const spinner = ora('Testing step...').start();
      try {
        let testInput: any = undefined;

        if (options.inputFile) {
          const fs = await import('fs');
          testInput = JSON.parse(fs.readFileSync(options.inputFile, 'utf-8'));
        } else if (options.input) {
          testInput = JSON.parse(options.input);
        }

        const client = new ApiClient();
        const result = await client.post<{
          status: string;
          durationMs: number;
          error?: string;
          output?: any;
          logs?: Array<{ level: string; message: string; timestamp: string }>;
        }>(`/api/prophecies/${prophecyId}/steps/${stepId}/test`, {
          testInput,
          environmentId: options.env,
        });

        spinner.stop();

        const statusIcon = result.status === 'success' ? chalk.green('✓') : chalk.red('✗');
        console.log(`\n${statusIcon} ${chalk.bold('Status:')} ${result.status}`);
        console.log(`${chalk.bold('Duration:')} ${result.durationMs}ms`);

        if (result.error) {
          console.log(chalk.red(`${chalk.bold('Error:')} ${result.error}`));
        }

        if (result.output) {
          console.log(`\n${chalk.bold('Output:')}`);
          console.log(JSON.stringify(result.output, null, 2));
        }

        if (result.logs && result.logs.length > 0) {
          console.log(`\n${chalk.bold('Logs:')}`);
          result.logs.forEach(log => {
            const levelColor = log.level === 'error' ? chalk.red : log.level === 'warn' ? chalk.yellow : chalk.gray;
            console.log(levelColor(`[${log.level}] ${log.message}`));
          });
        }
      } catch (error: any) {
        spinner.fail('Failed to test step');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  step
    .command('delete <prophecy-id> <step-id>')
    .description('Delete a step')
    .option('--force', 'Skip confirmation')
    .action(async (prophecyId: string, stepId: string, options: any) => {
      if (!options.force) {
        const confirmed = await confirm({
          message: `Are you sure you want to delete this step?`,
        });
        if (!confirmed) {
          console.log(chalk.yellow('Cancelled'));
          return;
        }
      }

      const spinner = ora('Deleting step...').start();
      try {
        const client = new ApiClient();
        await client.delete(`/api/prophecies/${prophecyId}/steps/${stepId}`);
        spinner.succeed('Step deleted');
      } catch (error: any) {
        spinner.fail('Failed to delete step');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });
}

