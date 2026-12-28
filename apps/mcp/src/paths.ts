import { homedir } from 'node:os';
import { join } from 'node:path';

export function mimikHome(): string {
  return process.env.MIMIK_HOME || join(homedir(), '.mimik');
}

export function socketPath(): string {
  return join(mimikHome(), 'mcp.sock');
}
