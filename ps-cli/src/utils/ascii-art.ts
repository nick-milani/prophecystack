import chalk from 'chalk';

export function printAsciiArt() {
  // "> PS" in block letter style
  const art = `
${chalk.green.bold(`
 ███          ███████████   █████████ 
░░░███       ░░███░░░░░███ ███░░░░░███
  ░░░███      ░███    ░███░███    ░░░ 
    ░░░███    ░██████████ ░░█████████ 
     ███░     ░███░░░░░░   ░░░░░░░░███
   ███░       ░███         ███    ░███
 ███░         █████       ░░█████████ 
░░░          ░░░░░         ░░░░░░░░░  
`)}
`;
  
  console.log(art);
  console.log(chalk.gray('The Integration Fabric for Your Apps\n'));
}
