import { Command } from 'commander';
import { input, password } from '@inquirer/prompts';
import { saveConfig, loadConfig } from '../utils/config.js';
import { ApiClient } from '../utils/api-client.js';
import chalk from 'chalk';
import ora from 'ora';

export function createAuthCommand(program: Command) {
  const auth = program.command('auth');

  auth
    .command('login')
    .description('Authenticate with prophecystack')
    .option('-e, --email <email>', 'Email address')
    .option('-p, --password <password>', 'Password')
    .option('--api-key <key>', 'Use API key instead of email/password')
    .action(async (options) => {
      const spinner = ora('Authenticating...').start();

      try {
        let apiKey = options.apiKey;

        if (apiKey) {
          // API key authentication
          saveConfig({ apiKey });
          spinner.succeed('API key configured');
          console.log(chalk.green('✓ Authenticated with API key'));
          return;
        }

        // Email/password authentication
        const email = options.email || await input({ message: 'Email:' });
        const pass = options.password || await password({ message: 'Password:', mask: '*' });

        const client = new ApiClient();
        
        // Try to authenticate
        // Note: This might need to use the web auth flow or API key
        // For now, we'll support API key auth
        spinner.fail('Email/password authentication not yet supported. Use --api-key or generate an API key from the dashboard.');
        console.log(chalk.yellow('\nTo get an API key:'));
        console.log('1. Go to your prophecystack dashboard');
        console.log('2. Navigate to Settings > API Keys');
        console.log('3. Generate a new API key');
        console.log('4. Run: proph auth login --api-key <your-key>\n');
      } catch (error: any) {
        spinner.fail('Authentication failed');
        console.error(chalk.red(error.message));
        process.exit(1);
      }
    });

  auth
    .command('status')
    .description('Check authentication status')
    .action(async () => {
      const config = loadConfig();
      
      if (config.apiKey) {
        console.log(chalk.green('✓ Authenticated with API key'));
      } else if (config.sessionToken) {
        console.log(chalk.green('✓ Authenticated with session token'));
      } else {
        console.log(chalk.red('✗ Not authenticated'));
        console.log(chalk.yellow('Run `proph auth login` to authenticate'));
        process.exit(1);
      }

      if (config.workspaceSlug) {
        console.log(chalk.gray(`Workspace: ${config.workspaceSlug}`));
      }
    });

  auth
    .command('logout')
    .description('Clear authentication credentials')
    .action(async () => {
      saveConfig({ apiKey: undefined, sessionToken: undefined });
      console.log(chalk.green('✓ Logged out'));
    });

  auth
    .command('set-api-url <url>')
    .description('Set the API URL (default: https://prophecystack.ai)')
    .action(async (url: string) => {
      saveConfig({ apiUrl: url });
      console.log(chalk.green(`✓ API URL set to ${url}`));
    });
}

