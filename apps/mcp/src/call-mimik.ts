import { connect } from 'node:net';
import type { McpImage, McpReply, McpRequest } from '@mimik/core/mcp/bridge';
import type { McpToolName } from '@mimik/core/mcp/tools';
import { socketPath } from './paths';
import { onSocketLine } from './socket-lines';

const REPLY_TIMEOUT_MS = 60_000;
const NOT_CONNECTED =
  'Mimik is not connected. Ask the user to open the browser that has Mimik, and to turn on "Assistant access" in Mimik\'s settings.';

export function callMimik(
  tool: McpToolName,
  args: unknown,
  timeoutMs = REPLY_TIMEOUT_MS,
): Promise<{ result: unknown; image?: McpImage }> {
  return new Promise((resolve, reject) => {
    const path = socketPath();
    if (!path) return reject(new Error(NOT_CONNECTED));
    const socket = connect(path);
    const fail = (message: string) => {
      socket.destroy();
      reject(new Error(message));
    };
    socket.setTimeout(timeoutMs, () => fail(`Mimik did not answer ${tool} in time.`));
    socket.once('error', () => fail(NOT_CONNECTED));
    socket.once('close', () => fail(`Mimik disconnected before answering ${tool}.`));
    socket.once('connect', () => {
      const request: McpRequest = { id: 1, tool, args };
      socket.write(`${JSON.stringify(request)}\n`);
    });
    onSocketLine(socket, (line) => {
      const reply = JSON.parse(line) as McpReply;
      if ('error' in reply) return fail(reply.error);
      resolve({ result: reply.result, image: reply.image });
      socket.destroy();
    });
  });
}
