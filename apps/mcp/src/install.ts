import {
  accessSync,
  chmodSync,
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { MCP_HOST_NAME } from '@mimik/core/mcp/bridge';
import { mimikHome } from './paths';

const EXTENSION_ID = /^[a-p]{32}$/;
const BROWSER_DIRS: Partial<Record<NodeJS.Platform, string[]>> = {
  darwin: [
    'Library/Application Support/Google/Chrome',
    'Library/Application Support/Chromium',
    'Library/Application Support/Microsoft Edge',
    'Library/Application Support/BraveSoftware/Brave-Browser',
  ],
  linux: ['.config/google-chrome', '.config/chromium', '.config/microsoft-edge', '.config/BraveSoftware/Brave-Browser'],
};

function browserDirs(): string[] {
  const dirs = BROWSER_DIRS[process.platform];
  if (!dirs) throw new Error('The helper runs on macOS and Linux only.');
  return dirs.map((dir) => join(homedir(), dir)).filter((dir) => existsSync(dir));
}

function stableNodePath(): string {
  const running = realpathSync(process.execPath);
  const onPath = (process.env.PATH ?? '').split(delimiter).map((dir) => join(dir, 'node'));
  return onPath.find((path) => existsSync(path) && realpathSync(path) === running) ?? process.execPath;
}

function allowedOrigins(manifest: string): string[] {
  if (!existsSync(manifest)) return [];
  return (JSON.parse(readFileSync(manifest, 'utf8')) as { allowed_origins?: string[] }).allowed_origins ?? [];
}

const shellQuote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;

export function install(extensionId: string | undefined, bundle: string, dirs = browserDirs()) {
  if (!extensionId || !EXTENSION_ID.test(extensionId)) {
    throw new Error("Give Mimik's extension id, shown in its settings under Assistant access.");
  }
  if (dirs.length === 0) throw new Error('No supported browser was found for this user.');

  const home = mimikHome();
  const server = join(home, 'mimik-mcp.cjs');
  const launcher = join(home, 'native-host.sh');
  const node = stableNodePath();
  mkdirSync(home, { recursive: true, mode: 0o700 });
  if (bundle !== server) copyFileSync(bundle, server);
  writeFileSync(launcher, `#!/bin/sh\nexec ${shellQuote(node)} ${shellQuote(server)} host\n`);
  chmodSync(launcher, 0o755);
  accessSync(launcher, constants.X_OK);

  const manifests = dirs.map((dir) => join(dir, 'NativeMessagingHosts', `${MCP_HOST_NAME}.json`));
  for (const manifest of manifests) {
    mkdirSync(dirname(manifest), { recursive: true });
    const origins = new Set([...allowedOrigins(manifest), `chrome-extension://${extensionId}/`]);
    const content = {
      name: MCP_HOST_NAME,
      description: 'Lets an assistant on this computer control Mimik',
      path: launcher,
      type: 'stdio',
      allowed_origins: [...origins],
    };
    writeFileSync(manifest, `${JSON.stringify(content, null, 2)}\n`);
  }
  return { manifests, client: { mcpServers: { mimik: { command: node, args: [server] } } } };
}

export function uninstall(dirs = browserDirs()) {
  for (const dir of dirs) rmSync(join(dir, 'NativeMessagingHosts', `${MCP_HOST_NAME}.json`), { force: true });
  for (const file of ['mimik-mcp.cjs', 'native-host.sh', 'mcp.sock']) rmSync(join(mimikHome(), file), { force: true });
}
