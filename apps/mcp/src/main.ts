import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { runHost } from './host';
import { install, uninstall } from './install';
import { createMimikServer } from './server';

async function main([command, extensionId]: string[]): Promise<void> {
  switch (command) {
    case undefined:
      await createMimikServer().connect(new StdioServerTransport());
      return;
    case 'host':
      await runHost(process.stdin, process.stdout);
      process.stdout.end(() => process.exit(0));
      return;
    case 'install': {
      const { manifests, client } = install(extensionId, __filename);
      console.log(`Installed for:\n${manifests.join('\n')}\n\nAdd this to your assistant's MCP settings:`);
      console.log(JSON.stringify(client, null, 2));
      return;
    }
    case 'uninstall':
      uninstall();
      console.log('Removed.');
      return;
    default:
      throw new Error(`Unknown command ${command}. Use install <extension id>, uninstall, or no command.`);
  }
}

main(process.argv.slice(2)).catch((err: Error) => {
  console.error(err.message);
  process.exit(1);
});
