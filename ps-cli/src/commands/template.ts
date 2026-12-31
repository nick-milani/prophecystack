import { Command } from 'commander';
import { input, select, confirm } from '@inquirer/prompts';
import { ApiClient } from '../utils/api-client.js';
import { loadConfig } from '../utils/config.js';
import chalk from 'chalk';
import ora from 'ora';
import { table } from 'table';

interface Template {
  id: string;
  name: string;
  description: string;
  icon?: string;
  category?: string;
  author?: string;
  rating?: number;
  usageCount?: number;
  variables?: Array<{
    key: string;
    label: string;
    description?: string;
    required?: boolean;
    defaultValue?: string;
  }>;
}

export function createTemplateCommand(program: Command) {
  const template = program.command('template');

  template
    .alias('templates')
    .description('Browse and use prophecy templates');

  template
    .command('list')
    .alias('ls')
    .description('List available templates')
    .option('-c, --category <category>', 'Filter by category')
    .option('--json', 'Output as JSON')
    .action(async (options) => {
      const spinner = ora('Loading templates...').start();
      try {
        const client = new ApiClient();
        let endpoint = '/api/mobile/templates';
        if (options.category) {
          endpoint += `?category=${encodeURIComponent(options.category)}`;
        }

        const templates = await client.get<Template[]>(endpoint);
        spinner.stop();

        if (options.json) {
          console.log(JSON.stringify(templates, null, 2));
          return;
        }

        if (templates.length === 0) {
          console.log(chalk.yellow('No templates found'));
          return;
        }

        const tableData = [
          ['', 'Name', 'Category', 'Rating', 'Uses'],
          ...templates.map(t => [
            t.icon || '📋',
            t.name,
            t.category || '-',
            t.rating ? `${t.rating.toFixed(1)}⭐` : '-',
            t.usageCount?.toString() || '-'
          ])
        ];

        console.log(table(tableData));
        console.log(chalk.gray(`Run 'proph template show <name>' to see details`));
      } catch (error: any) {
        spinner.fail('Failed to load templates');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  template
    .command('show <id>')
    .description('Show template details')
    .option('--json', 'Output as JSON')
    .action(async (id: string, options: any) => {
      const spinner = ora('Loading template...').start();
      try {
        const client = new ApiClient();
        const template = await client.get<Template>(`/api/mobile/templates/${id}`);
        spinner.stop();

        if (options.json) {
          console.log(JSON.stringify(template, null, 2));
          return;
        }

        console.log(chalk.bold(`\n${template.icon || '📋'} ${template.name}`));
        if (template.description) {
          console.log(chalk.gray(template.description));
        }
        console.log();

        if (template.category) {
          console.log(`${chalk.bold('Category:')} ${template.category}`);
        }
        if (template.author) {
          console.log(`${chalk.bold('Author:')} ${template.author}`);
        }
        if (template.rating) {
          console.log(`${chalk.bold('Rating:')} ${template.rating.toFixed(1)}⭐`);
        }

        if (template.variables && template.variables.length > 0) {
          console.log(`\n${chalk.bold('Variables:')}`);
          template.variables.forEach(v => {
            const required = v.required ? chalk.red('*') : '';
            console.log(`  ${chalk.cyan(v.key)}${required}: ${v.label}`);
            if (v.description) {
              console.log(`    ${chalk.gray(v.description)}`);
            }
            if (v.defaultValue) {
              console.log(`    ${chalk.gray(`Default: ${v.defaultValue}`)}`);
            }
          });
        }

        console.log(chalk.gray(`\nRun 'proph template use ${id}' to create a prophecy from this template`));
      } catch (error: any) {
        spinner.fail('Failed to load template');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  template
    .command('use <id>')
    .alias('create')
    .description('Create a prophecy from a template')
    .option('-n, --name <name>', 'Prophecy name')
    .option('--json', 'Output result as JSON')
    .action(async (id: string, options: any) => {
      try {
        const client = new ApiClient();

        // Load template to get variables
        const spinner = ora('Loading template...').start();
        const template = await client.get<Template>(`/api/mobile/templates/${id}`);
        spinner.stop();

        console.log(chalk.bold(`\n${template.icon || '📋'} ${template.name}`));
        if (template.description) {
          console.log(chalk.gray(template.description));
        }
        console.log();

        // Get prophecy name
        const name = options.name || await input({
          message: 'Prophecy name:',
          default: template.name,
        });

        // Collect variable values
        const values: Record<string, string> = {};

        if (template.variables && template.variables.length > 0) {
          console.log(chalk.bold('\nConfigure variables:'));

          for (const variable of template.variables) {
            const value = await input({
              message: `${variable.label}${variable.required ? chalk.red(' *') : ''}:`,
              default: variable.defaultValue || '',
            });

            if (value || variable.required) {
              values[variable.key] = value;
            }
          }
        }

        // Create prophecy from template
        const createSpinner = ora('Creating prophecy...').start();

        const config = loadConfig();
        const result = await client.post<{ id: string; name: string }>('/api/mobile/prophecies/from-template', {
          templateId: id,
          name,
          values,
          workspaceId: config.workspaceId,
        });

        createSpinner.succeed(`Created prophecy: ${result.name}`);

        if (options.json) {
          console.log(JSON.stringify(result, null, 2));
        } else {
          console.log(chalk.green(`ID: ${result.id}`));
          console.log(chalk.gray(`Run 'proph prophecy show ${result.id}' to view details`));
          console.log(chalk.gray(`Run 'proph prophecy test ${result.id}' to test it`));
        }
      } catch (error: any) {
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });
}
