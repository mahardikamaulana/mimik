import type { McpToolName } from './tools';

export const MCP_HOST_NAME = 'io.westpoint.mimik';

export interface McpRequest {
  id: number;
  tool: McpToolName;
  args: unknown;
}

export interface McpImage {
  data: string;
  mimeType: string;
}

export type McpReply = { id: number; result: unknown; image?: McpImage } | { id: number; error: string };

export type McpHostNotice = { type: 'ready' } | { type: 'busy' };

export type McpHostMessage = McpRequest | McpHostNotice;

export type McpStatus = 'connected' | 'unavailable' | 'busy' | 'restart';
