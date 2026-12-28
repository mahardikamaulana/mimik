import { endianness } from 'node:os';

const LITTLE = endianness() === 'LE';
const HEADER_BYTES = 4;

export function encodeFrame(message: unknown): Buffer {
  const body = Buffer.from(JSON.stringify(message));
  const header = Buffer.alloc(HEADER_BYTES);
  if (LITTLE) header.writeUInt32LE(body.length);
  else header.writeUInt32BE(body.length);
  return Buffer.concat([header, body]);
}

export function frameReader(onMessage: (message: unknown) => void): (chunk: Buffer) => void {
  let chunks: Buffer[] = [];
  let buffered = 0;
  let needed = HEADER_BYTES;
  let inBody = false;

  return (chunk) => {
    chunks.push(chunk);
    buffered += chunk.length;
    while (buffered >= needed) {
      const all = chunks.length === 1 ? chunks[0]! : Buffer.concat(chunks);
      const part = all.subarray(0, needed);
      chunks = [all.subarray(needed)];
      buffered -= needed;
      if (inBody) onMessage(JSON.parse(part.toString('utf8')));
      needed = inBody ? HEADER_BYTES : LITTLE ? part.readUInt32LE() : part.readUInt32BE();
      inBody = !inBody;
    }
  };
}
