import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { basename, extname, join } from 'node:path';
import type { McpInput } from '@mimik/core/mcp/tools';
import type { callMimik } from './call-mimik';
import { mimikHome } from './paths';

const TIMEOUT_MS = 180_000;
const VIDEO_TIMEOUT_MS = 900_000;
const VIDEO_TYPES: Record<string, string> = { '.mp4': 'video/mp4', '.webm': 'video/webm' };

function publishSettings(): { url: URL; token: string; openFirst?: URL } {
  const path = join(mimikHome(), 'publish.json');
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    throw new Error(`Publishing is not set up. Ask the user to put the "url" and "token" of their server in ${path}.`);
  }
  try {
    const { url, token, openFirst } = JSON.parse(raw) as Record<string, string | undefined>;
    const target = new URL(url!);
    const first = openFirst ? new URL(openFirst, target) : undefined;
    const local = target.hostname === 'localhost' || target.hostname === '127.0.0.1';
    if (!token || (target.protocol !== 'https:' && !local) || (first && first.origin !== target.origin)) {
      throw new Error('refused');
    }
    return { url: target, token, openFirst: first };
  } catch {
    throw new Error(
      `${path} needs a "token" and an https "url" (http only for localhost). "openFirst" is optional and on the same server.`,
    );
  }
}

export async function publishGuide(
  { guideId, videoPath, makeVideo }: McpInput<'publish_guide'>,
  call: typeof callMimik,
): Promise<unknown> {
  if (videoPath && makeVideo) throw new Error('Give videoPath or makeVideo, not both.');
  const { url, token, openFirst } = publishSettings();
  const form = new FormData();
  if (videoPath) {
    const type = VIDEO_TYPES[extname(videoPath).toLowerCase()];
    if (!type) throw new Error('The video must be an MP4 or WebM file.');
    form.set('video', new Blob([await readFile(videoPath)], { type }), basename(videoPath));
  }
  const { result } = await call('publish_guide', { guideId, makeVideo }, makeVideo ? VIDEO_TIMEOUT_MS : TIMEOUT_MS);
  const { bundle, video } = result as { bundle: string; video?: { data: string; extension: string } };
  if (makeVideo && !video) throw new Error('This version of Mimik cannot make the video. Ask the user to update it.');
  if (video) {
    const type = VIDEO_TYPES[`.${video.extension}`];
    form.set('video', new Blob([Buffer.from(video.data, 'base64')], { type }), `${guideId}.${video.extension}`);
  }
  form.set('bundle', new Blob([Buffer.from(bundle, 'base64')], { type: 'application/zip' }), `${guideId}.mimik`);

  const signal = AbortSignal.timeout(TIMEOUT_MS);
  const opened = openFirst && (await fetch(openFirst, { redirect: 'manual', signal }));
  const cookie = opened?.headers
    .getSetCookie()
    .map((entry) => entry.split(';')[0])
    .join('; ');
  const response = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, ...(cookie ? { Cookie: cookie } : {}) },
    body: form,
    redirect: 'manual',
    signal,
  });
  const answer = (await response.json().catch(() => null)) as { error?: string } | null;
  if (!response.ok || !answer) throw new Error(answer?.error ?? `The server refused the guide (${response.status}).`);
  return answer;
}
