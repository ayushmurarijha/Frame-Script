import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';
import {
  checkBodyRule,
  clampInt,
  createConcurrencyLimiter,
  createRateLimiter,
  fetchAllowlistedImage,
  HttpError,
  isAllowedHttpsUrl,
  API_BODY_RULES,
} from './security.ts';
import { appendSceneFrames, cleanupRenderJob, initRenderJob, isJpeg, RENDER_LIMITS, saveJobMasterAudio } from './ffmpegPipeline.ts';

function fakeRes() {
  const res: any = { headers: {} as Record<string, string>, statusCode: 200, body: undefined, listeners: {} as Record<string, () => void> };
  res.setHeader = (k: string, v: string) => { res.headers[k] = v; };
  res.status = (c: number) => { res.statusCode = c; return res; };
  res.json = (b: unknown) => { res.body = b; return res; };
  res.on = (ev: string, fn: () => void) => { res.listeners[ev] = fn; };
  return res;
}

describe('rate limiter', () => {
  it('blocks after max and resets after the window', () => {
    let t = 1000;
    const limiter = createRateLimiter({ windowMs: 1000, max: 2, now: () => t });
    const req: any = { ip: '1.2.3.4', socket: {} };
    let passed = 0;
    for (let i = 0; i < 3; i++) { const r = fakeRes(); limiter(req, r, () => passed++); if (i === 2) { assert.equal(r.statusCode, 429); assert.ok(r.headers['Retry-After']); } }
    assert.equal(passed, 2);
    t += 1500;
    limiter(req, fakeRes(), () => passed++);
    assert.equal(passed, 3);
  });
  it('tracks clients separately', () => {
    const limiter = createRateLimiter({ windowMs: 1000, max: 1 });
    let passed = 0;
    limiter({ ip: 'a', socket: {} } as any, fakeRes(), () => passed++);
    limiter({ ip: 'b', socket: {} } as any, fakeRes(), () => passed++);
    assert.equal(passed, 2);
  });
});

describe('concurrency limiter', () => {
  it('rejects beyond the cap and releases on finish', () => {
    const limiter = createConcurrencyLimiter(1);
    const r1 = fakeRes(); let ok = 0;
    limiter({} as any, r1, () => ok++);
    const r2 = fakeRes(); limiter({} as any, r2, () => ok++);
    assert.equal(ok, 1); assert.equal(r2.statusCode, 503);
    r1.listeners.finish(); r1.listeners.close();
    limiter({} as any, fakeRes(), () => ok++);
    assert.equal(ok, 2);
  });
});

describe('url allowlist', () => {
  const hosts = ['upload.wikimedia.org'];
  it('accepts exact hosts only', () => {
    assert.equal(isAllowedHttpsUrl('https://upload.wikimedia.org/a.jpg', hosts), true);
    assert.equal(isAllowedHttpsUrl('http://upload.wikimedia.org/a.jpg', hosts), false);
    assert.equal(isAllowedHttpsUrl('https://upload.wikimedia.org.evil.com/a.jpg', hosts), false);
    assert.equal(isAllowedHttpsUrl('https://user:pw@upload.wikimedia.org/a.jpg', hosts), false);
    assert.equal(isAllowedHttpsUrl('https://upload.wikimedia.org:8443/a.jpg', hosts), false);
    assert.equal(isAllowedHttpsUrl('not a url', hosts), false);
  });
});

describe('image proxy fetch', () => {
  const hosts = ['upload.wikimedia.org'];
  const img = (type = 'image/jpeg', body = 'abc', extra: Record<string, string> = {}) =>
    new Response(body, { status: 200, headers: { 'content-type': type, ...extra } });
  it('returns an allowed image', async () => {
    const out = await fetchAllowlistedImage('https://upload.wikimedia.org/a.jpg', { allowedHosts: hosts, fetchImpl: async () => img() });
    assert.equal(out.contentType, 'image/jpeg');
    assert.equal(out.body.length, 3);
  });
  it('rejects redirects to other hosts', async () => {
    const fetchImpl = async () => new Response(null, { status: 302, headers: { location: 'https://evil.example/x.jpg' } });
    await assert.rejects(fetchAllowlistedImage('https://upload.wikimedia.org/a.jpg', { allowedHosts: hosts, fetchImpl }), (e: any) => e instanceof HttpError && e.status === 400);
  });
  it('rejects non-image and oversized responses', async () => {
    await assert.rejects(fetchAllowlistedImage('https://upload.wikimedia.org/a', { allowedHosts: hosts, fetchImpl: async () => img('text/html') }), /not an image/);
    await assert.rejects(fetchAllowlistedImage('https://upload.wikimedia.org/a', { allowedHosts: hosts, maxBytes: 2, fetchImpl: async () => img() }), /too large/);
  });
});

describe('input helpers', () => {
  it('clampInt handles junk', () => {
    assert.equal(clampInt(NaN, 1, 10, 5), 5);
    assert.equal(clampInt('99', 1, 10, 5), 10);
    assert.equal(clampInt(-4, 1, 10, 5), 1);
  });
  it('body rules reject oversized fields', () => {
    assert.match(checkBodyRule({ text: 'x'.repeat(7000) }, API_BODY_RULES['/api/tts'])!, /too long/);
    assert.match(checkBodyRule({ segments: Array(301).fill('a') }, API_BODY_RULES['/api/tts/batch'])!, /too many/);
    assert.equal(checkBodyRule({ text: 'hello' }, API_BODY_RULES['/api/tts']), null);
  });
});

describe('render pipeline limits', () => {
  const jpeg = 'data:image/jpeg;base64,' + Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64');
  it('validates frames and audio sizes', () => {
    const job = initRenderJob({ width: NaN as any, height: 1080 });
    try {
      assert.equal(isJpeg(Buffer.from([0xff, 0xd8, 0xff, 0, 0])), true);
      assert.deepEqual(appendSceneFrames({ jobId: job.jobId, sceneIndex: 0, startFrameIndex: 0, framesDataUrls: [jpeg] }), { written: 1 });
      assert.throws(() => appendSceneFrames({ jobId: job.jobId, sceneIndex: 0, startFrameIndex: 0, framesDataUrls: ['data:image/jpeg;base64,AAAA'] }), /valid JPEG/);
      assert.throws(() => appendSceneFrames({ jobId: job.jobId, sceneIndex: 0, startFrameIndex: -1, framesDataUrls: [jpeg] }), /frame index/i);
      assert.throws(() => appendSceneFrames({ jobId: job.jobId, sceneIndex: 0, startFrameIndex: 0, framesDataUrls: Array(RENDER_LIMITS.maxFramesPerRequest + 1).fill(jpeg) }), /Too many frames/);
      const wav = Buffer.alloc(100);
      assert.throws(() => saveJobMasterAudio(job.jobId, wav, false, RENDER_LIMITS.maxAudioBytes), /maximum supported size/);
    } finally { cleanupRenderJob(job.jobId); }
  });
  it('caps concurrent jobs', () => {
    const ids: string[] = [];
    try {
      for (let i = 0; i < RENDER_LIMITS.maxActiveJobs; i++) ids.push(initRenderJob({ width: 1280, height: 720 }).jobId);
      assert.throws(() => initRenderJob({ width: 1280, height: 720 }), /maximum number/);
    } finally { ids.forEach(cleanupRenderJob); }
  });
});
