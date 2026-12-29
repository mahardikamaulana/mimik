import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { publishGuide } from '../publish-guide';

let home: string;
let server: Server;
let origin: string;
let reply: { status: number; body: string };
const requests: { url?: string; auth?: string; cookie?: string; body: string }[] = [];
const call = vi.fn(async () => ({ result: { bundle: Buffer.from('zipped guide').toString('base64') } }));

const setUp = (settings: object) => writeFileSync(join(home, 'publish.json'), JSON.stringify(settings));

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), 'mimik-publish-'));
  vi.stubEnv('MIMIK_HOME', home);
  call.mockClear();
  requests.length = 0;
  reply = { status: 200, body: '{"id":7,"state":"draft"}' };
  server = createServer(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    requests.push({ url: req.url, auth: req.headers.authorization, cookie: req.headers.cookie, body });
    if (req.url === '/first') return res.writeHead(302, { 'Set-Cookie': 'session=abc; Path=/', Location: '/x' }).end();
    res.writeHead(reply.status).end(reply.body);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
  vi.unstubAllEnvs();
  rmSync(home, { recursive: true, force: true });
});

describe('publishGuide', () => {
  it('sends the guide and its video with the session of the page opened first', async () => {
    setUp({ url: `${origin}/publish`, token: 'key', openFirst: `${origin}/first` });
    const videoPath = join(home, 'guide.mp4');
    writeFileSync(videoPath, 'moving pictures');
    await expect(publishGuide({ guideId: 'g', videoPath }, call)).resolves.toEqual({ id: 7, state: 'draft' });
    const sent = requests.at(-1)!;
    expect(sent).toMatchObject({ url: '/publish', auth: 'Bearer key', cookie: 'session=abc' });
    expect(sent.body).toContain('zipped guide');
    expect(sent.body).toContain('moving pictures');
  });

  it('sends a video made on request', async () => {
    setUp({ url: `${origin}/publish`, token: 'key' });
    const data = Buffer.from('fresh frames').toString('base64');
    const making = vi.fn(async () => ({ result: { bundle: '', video: { data, extension: 'mp4' } } }));
    await publishGuide({ guideId: 'g', makeVideo: true }, making);
    expect(making).toHaveBeenCalledWith('publish_guide', { guideId: 'g', makeVideo: true }, expect.any(Number));
    expect(requests.at(-1)!.body).toContain('fresh frames');
    expect(requests.at(-1)!.body).toContain('filename="g.mp4"');
  });

  it('sends nothing when the browser cannot make the video asked for', async () => {
    setUp({ url: `${origin}/publish`, token: 'key' });
    await expect(publishGuide({ guideId: 'g', makeVideo: true }, call)).rejects.toThrow('update');
    expect(requests).toEqual([]);
  });

  it('reads nothing from the browser until a safe server is set up', async () => {
    const publish = () => publishGuide({ guideId: 'g' }, call);
    await expect(publish()).rejects.toThrow('not set up');
    for (const settings of [
      { url: 'http://example.test/publish', token: 'key' },
      { url: `${origin}/publish` },
      { url: `${origin}/publish`, token: 'key', openFirst: 'https://example.test/' },
    ]) {
      setUp(settings);
      await expect(publish()).rejects.toThrow('https');
    }
    expect(call).not.toHaveBeenCalled();
  });

  it('passes on the reason of a refusal, and never takes a page for success', async () => {
    setUp({ url: `${origin}/publish`, token: 'key' });
    reply = { status: 422, body: '{"error":"This guide has no steps."}' };
    await expect(publishGuide({ guideId: 'g' }, call)).rejects.toThrow('no steps');
    reply = { status: 200, body: '<html>Log in</html>' };
    await expect(publishGuide({ guideId: 'g' }, call)).rejects.toThrow('refused');
  });
});
