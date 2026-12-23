import { execSync } from 'node:child_process';

const steps = [
  { name: 'TypeScript Type Check', cmd: 'npm run lint' },
  { name: 'Unit Tests', cmd: 'npm test' },
  { name: 'Vite Production Build', cmd: 'npm run build' },
  { name: 'FFmpeg Availability', cmd: 'ffmpeg -version | head -n 1' },
];

console.log('=== FrameScript Studio Smoke Check ===');
for (const step of steps) {
  console.log(`\n▶ ${step.name}...`);
  execSync(step.cmd, { stdio: 'inherit' });
}
console.log('\n✅ All smoke checks passed!');
