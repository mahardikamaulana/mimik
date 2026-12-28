import { execFileSync } from 'node:child_process';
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
import { basename, delimiter, dirname, join } from 'node:path';
import { MCP_HOST_NAME } from '@mimik/core/mcp/bridge';
import { mimikHome } from './paths';

const WINDOWS = process.platform === 'win32';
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
const REGISTRY_KEYS = ['Google\\Chrome', 'Chromium', 'Microsoft\\Edge', 'BraveSoftware\\Brave-Browser'].map(
  (browser) => `HKCU\\Software\\${browser}\\NativeMessagingHosts\\${MCP_HOST_NAME}`,
);

function browserDirs(): string[] {
  if (WINDOWS) return [mimikHome()];
  const dirs = BROWSER_DIRS[process.platform];
  if (!dirs) throw new Error('The helper runs on macOS, Windows and Linux only.');
  return dirs.map((dir) => join(homedir(), dir)).filter((dir) => existsSync(dir));
}

function stableNodePath(): string {
  const running = realpathSync(process.execPath);
  const onPath = (process.env.PATH ?? '').split(delimiter).map((dir) => join(dir, basename(process.execPath)));
  return onPath.find((path) => existsSync(path) && realpathSync(path) === running) ?? process.execPath;
}

function allowedOrigins(manifest: string): string[] {
  if (!existsSync(manifest)) return [];
  return (JSON.parse(readFileSync(manifest, 'utf8')) as { allowed_origins?: string[] }).allowed_origins ?? [];
}

function writeLauncher(home: string, node: string, server: string): string {
  if (WINDOWS) {
    const launcher = join(home, 'native-host.bat');
    const quoted = `"${node.replaceAll('%', '%%')}"`;
    writeFileSync(launcher, `@echo off\r\nchcp 65001 >nul\r\n${quoted} "%~dp0${basename(server)}" host\r\n`);
    return launcher;
  }
  const launcher = join(home, 'native-host.sh');
  writeFileSync(launcher, `#!/bin/sh\nexec ${shellQuote(node)} ${shellQuote(server)} host\n`);
  chmodSync(launcher, 0o755);
  accessSync(launcher, constants.X_OK);
  return launcher;
}

function register(manifest: string): void {
  for (const key of REGISTRY_KEYS) {
    execFileSync('reg', ['add', key, '/ve', '/t', 'REG_SZ', '/d', manifest, '/f'], { stdio: 'pipe' });
  }
}

function unregister(): void {
  for (const key of REGISTRY_KEYS) {
    try {
      execFileSync('reg', ['delete', key, '/f'], { stdio: 'pipe' });
    } catch {}
  }
}

const shellQuote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`;

export function install(extensionId: string | undefined, bundle: string, dirs = browserDirs()) {
  if (!extensionId || !EXTENSION_ID.test(extensionId)) {
    throw new Error("Give Mimik's extension id, shown in its settings under Assistant access.");
  }
  if (dirs.length === 0) throw new Error('No supported browser was found for this user.');

  const home = mimikHome();
  const server = join(home, 'mimik-mcp.cjs');
  const node = stableNodePath();
  mkdirSync(home, { recursive: true, mode: 0o700 });
  if (bundle !== server) copyFileSync(bundle, server);
  const launcher = writeLauncher(home, node, server);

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
  if (WINDOWS) for (const manifest of manifests) register(manifest);
  return { manifests, client: { mcpServers: { mimik: { command: node, args: [server] } } } };
}

export function uninstall(dirs = browserDirs()) {
  for (const dir of dirs) rmSync(join(dir, 'NativeMessagingHosts', `${MCP_HOST_NAME}.json`), { force: true });
  if (WINDOWS) unregister();
  for (const file of ['mimik-mcp.cjs', 'native-host.sh', 'native-host.bat', 'mcp.sock'])
    rmSync(join(mimikHome(), file), { force: true });
}
