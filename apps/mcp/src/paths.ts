import { randomUUID } from 'node:crypto';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const WINDOWS = process.platform === 'win32';

export function mimikHome(): string {
  return process.env.MIMIK_HOME || join(homedir(), '.mimik');
}

function socketFile(): string {
  return join(mimikHome(), 'mcp.sock');
}

export function socketPath(): string | null {
  if (!WINDOWS) return socketFile();
  try {
    return readFileSync(socketFile(), 'utf8');
  } catch {
    return null;
  }
}

export function claimSocketPath(): string {
  rmSync(socketFile(), { force: true });
  return WINDOWS ? `\\\\.\\pipe\\mimik-${randomUUID()}` : socketFile();
}

export function publishSocketPath(path: string): void {
  if (WINDOWS) writeFileSync(socketFile(), path, { mode: 0o600 });
}

export function releaseSocketPath(path: string): void {
  if (socketPath() === path) rmSync(socketFile(), { force: true });
}
