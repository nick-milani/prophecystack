import { Command } from 'commander';
import { ApiClient } from '../utils/api-client.js';
import { loadConfig, saveConfig } from '../utils/config.js';
import chalk from 'chalk';
import ora from 'ora';
import { table } from 'table';
import { select } from '@inquirer/prompts';

interface Workspace {
  id: string;
  name: string;
  slug: string;
  description?: string;
  createdAt: string;
  memberCount?: number;
  prophecyCount?: number;
}

export function createWorkspaceCommand(program: Command) {
  const workspace = program.command('workspace');

  workspace
    .alias('ws')
    .description('Manage workspaces');

  workspace
    .command('list')
    .alias('ls')
    .description('List all workspaces you have access to')
    .option('--json', 'Output as JSON')
    .action(async (options) => {
      const spinner = ora('Loading workspaces...').start();
      try {
        const client = new ApiClient();
        const workspaces = await client.get<Workspace[]>('/api/workspaces');
        spinner.stop();

        if (options.json) {
          console.log(JSON.stringify(workspaces, null, 2));
          return;
        }

        if (workspaces.length === 0) {
          console.log(chalk.yellow('No workspaces found'));
          return;
        }

        const config = loadConfig();
        const currentWorkspace = config.workspaceSlug;

        const tableData = [
          ['', 'Name', 'Slug', 'Prophecies'],
          ...workspaces.map(w => [
            w.slug === currentWorkspace ? chalk.green('●') : ' ',
            w.name,
            w.slug,
            w.prophecyCount?.toString() || '-'
          ])
        ];

        console.log(table(tableData));

        if (currentWorkspace) {
          console.log(chalk.gray(`Current workspace: ${currentWorkspace}`));
        }
      } catch (error: any) {
        spinner.fail('Failed to load workspaces');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  workspace
    .command('switch [slug]')
    .alias('use')
    .description('Switch to a different workspace')
    .action(async (slug?: string) => {
      try {
        const client = new ApiClient();
        const workspaces = await client.get<Workspace[]>('/api/workspaces');

        if (workspaces.length === 0) {
          console.log(chalk.yellow('No workspaces found'));
          return;
        }

        let targetSlug = slug;

        if (!targetSlug) {
          // Interactive selection
          targetSlug = await select({
            message: 'Select a workspace:',
            choices: workspaces.map(w => ({
              name: `${w.name} (${w.slug})`,
              value: w.slug,
            })),
          });
        }

        const workspace = workspaces.find(w => w.slug === targetSlug || w.id === targetSlug);
        if (!workspace) {
          console.error(chalk.red(`Workspace "${targetSlug}" not found`));
          process.exit(1);
        }

        const config = loadConfig();
        config.workspaceSlug = workspace.slug;
        config.workspaceId = workspace.id;
        saveConfig(config);

        console.log(chalk.green(`Switched to workspace: ${workspace.name} (${workspace.slug})`));
      } catch (error: any) {
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  workspace
    .command('current')
    .description('Show current workspace')
    .action(() => {
      const config = loadConfig();
      if (config.workspaceSlug) {
        console.log(`${chalk.bold('Current workspace:')} ${config.workspaceSlug}`);
      } else {
        console.log(chalk.yellow('No workspace selected. Run `proph workspace switch` to select one.'));
      }
    });
}
