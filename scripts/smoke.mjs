import { execSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function findFfmpeg() {
  for (const p of ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg']) {
    if (fs.existsSync(p)) return p;
  }
  try {
    const mod = require('ffmpeg-static');
    const p = typeof mod === 'string' ? mod : mod?.path;
    if (p && fs.existsSync(p)) return p;
  } catch {}
  return null;
}

const steps = [
  { name: 'TypeScript Type Check', cmd: 'npm run lint' },
  { name: 'Unit & Visual Regression Tests', cmd: 'npm test' },
  { name: 'Vite Production Build', cmd: 'npm run build' },
];

console.log('=== FrameScript Studio Smoke Check ===');
for (const step of steps) {
  console.log(`\n▶ ${step.name}...`);
  execSync(step.cmd, { stdio: 'inherit' });
}

const ffmpegBin = findFfmpeg();
if (ffmpegBin) {
  console.log(`\n▶ FFmpeg Availability (${ffmpegBin})...`);
  execSync(`"${ffmpegBin}" -version | head -n 1`, { stdio: 'inherit' });
} else {
  console.warn('\n⚠ ffmpeg not found in PATH or ffmpeg-static (packaged Electron app bundles its own ffmpeg).');
}

console.log('\n▶ Telemetry Module E2E...');
execSync(
  `node --experimental-strip-types -e "import { getDailyQuotaSnapshot, getEnvHealthSummary } from './server/opsTelemetry.ts'; const env = getEnvHealthSummary(); const q = getDailyQuotaSnapshot(); console.log('E2E OK:', { node: env.nodeVersion, quotaDate: q.date });"`,
  { stdio: 'inherit' },
);
console.log('\n✅ Smoke checks passed!');
