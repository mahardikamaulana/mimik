import type { Socket } from 'node:net';
import { createInterface } from 'node:readline';

export function onSocketLine(socket: Socket, listener: (line: string) => void): void {
  createInterface({ input: socket })
    .on('error', () => socket.destroy())
    .on('line', listener);
}
