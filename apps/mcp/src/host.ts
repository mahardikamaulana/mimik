import { chmodSync, mkdirSync } from 'node:fs';
import { connect, createServer, type Socket } from 'node:net';
import type { Readable, Writable } from 'node:stream';
import type { McpHostNotice, McpReply, McpRequest } from '@mimik/core/mcp/bridge';
import { encodeFrame, frameReader } from './native-frames';
import { claimSocketPath, mimikHome, publishSocketPath, releaseSocketPath, socketPath } from './paths';
import { onSocketLine } from './socket-lines';

const TAKEOVER_ATTEMPTS = 6;
const TAKEOVER_DELAY_MS = 500;

function isServed(path: string): Promise<boolean> {
  return new Promise((resolve) => {
    const probe = connect(path);
    probe.once('connect', () => {
      probe.destroy();
      resolve(true);
    });
    probe.once('error', () => resolve(false));
  });
}

async function waitForTurn(): Promise<boolean> {
  for (let attempt = 0; attempt < TAKEOVER_ATTEMPTS; attempt++) {
    const path = socketPath();
    if (!path || !(await isServed(path))) return true;
    await new Promise((resolve) => setTimeout(resolve, TAKEOVER_DELAY_MS));
  }
  return false;
}

export async function runHost(browserIn: Readable, browserOut: Writable): Promise<void> {
  const send = (message: McpRequest | McpHostNotice) => browserOut.write(encodeFrame(message));
  const waiting = new Map<number, { socket: Socket; id: number }>();
  let nextId = 1;

  const closed = new Promise<void>((resolve) => browserIn.once('end', resolve).once('close', resolve));
  browserIn.on(
    'data',
    frameReader((message) => {
      const reply = message as McpReply;
      const caller = waiting.get(reply.id);
      waiting.delete(reply.id);
      caller?.socket.write(`${JSON.stringify({ ...reply, id: caller.id })}\n`);
    }),
  );

  mkdirSync(mimikHome(), { recursive: true, mode: 0o700 });
  chmodSync(mimikHome(), 0o700);
  if (!(await waitForTurn())) {
    send({ type: 'busy' });
    return;
  }
  const path = claimSocketPath();

  const server = createServer((socket) => {
    socket.on('error', () => socket.destroy());
    socket.on('close', () => {
      for (const [id, caller] of waiting) if (caller.socket === socket) waiting.delete(id);
    });
    onSocketLine(socket, (line) => {
      const request = JSON.parse(line) as McpRequest;
      const id = nextId++;
      waiting.set(id, { socket, id: request.id });
      send({ ...request, id });
    });
  });
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(path, resolve);
  });
  if (process.platform !== 'win32') chmodSync(path, 0o600);
  publishSocketPath(path);
  send({ type: 'ready' });

  await closed;
  for (const { socket } of waiting.values()) socket.destroy();
  server.close();
  releaseSocketPath(path);
}
