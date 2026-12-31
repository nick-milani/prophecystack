import { Command } from 'commander';
import { input } from '@inquirer/prompts';
import { ApiClient } from '../utils/api-client.js';
import chalk from 'chalk';
import ora from 'ora';
import { loadConfig } from '../utils/config.js';

async function startAgentChat(options: { workspace?: string; prophecy?: string }) {
  console.log(chalk.cyan('\n🤖 Agent Mode'));
  console.log(chalk.gray('Type your questions or commands. Type "exit" or "quit" to leave.\n'));

  const config = loadConfig();
  const client = new ApiClient();

  while (true) {
    try {
      const message = await input({ message: chalk.green('> ') });

      if (message.toLowerCase() === 'exit' || message.toLowerCase() === 'quit') {
        console.log(chalk.yellow('\nGoodbye!'));
        break;
      }

      if (!message.trim()) {
        continue;
      }

      const spinner = ora('Thinking...').start();

      try {
        const response = await client.post<{
          content?: string;
          message?: string; // Legacy support
          agentType?: string;
          toolResults?: Array<{
            success: boolean;
            result?: any;
            error?: string;
          }>;
          error?: string;
        }>('/api/agent/claude', {
          message,
          context: {
            workspaceId: options.workspace || config.workspaceId,
            prophecyId: options.prophecy,
          },
        });

        spinner.stop();

        // Handle errors
        if (response.error) {
          console.error(chalk.red(`\nError: ${response.error}\n`));
          continue;
        }

        // Use content (new format) or message (legacy format)
        const responseText = response.content || response.message;
        
        if (responseText) {
          console.log(chalk.white('\n' + responseText + '\n'));
        } else {
          console.log(chalk.yellow('\n? (No response received)\n'));
        }

        // Show agent type if available
        if (response.agentType) {
          console.log(chalk.gray(`[Agent: ${response.agentType}]\n`));
        }

        // Show tool results if any
        if (response.toolResults && response.toolResults.length > 0) {
          const successCount = response.toolResults.filter(r => r.success).length;
          console.log(chalk.gray(`[Executed ${successCount}/${response.toolResults.length} tool(s)]\n`));
        }
      } catch (error: any) {
        spinner.fail('Agent error');
        console.error(chalk.red(error.message || 'Unknown error occurred'));
        if (error.response || error.status) {
          console.error(chalk.gray(`Status: ${error.status || 'Unknown'}`));
        }
      }
    } catch (error: any) {
      if (error.message === 'User force closed the prompt') {
        console.log(chalk.yellow('\n\nGoodbye!'));
        break;
      }
      throw error;
    }
  }
}

export function createAgentCommand(program: Command) {
  const agent = program.command('agent');

  agent
    .command('chat')
    .description('Start interactive agent chat mode')
    .option('--workspace <id>', 'Workspace ID')
    .option('--prophecy <id>', 'Context prophecy ID')
    .action(startAgentChat);

  // Main agent command starts chat mode
  agent
    .description('Start interactive agent chat mode')
    .option('--workspace <id>', 'Workspace ID')
    .option('--prophecy <id>', 'Context prophecy ID')
    .action(startAgentChat);
}

