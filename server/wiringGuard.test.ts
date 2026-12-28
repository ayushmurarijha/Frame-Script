import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

/** Modules that once shipped as dead code. Each must stay imported by real app code. */
const MODULES = [
  'keyframeEasing',
  'multiTrackTimeline',
  'wordRetimingAndFonts',
  'autoClipperAndCloudSync',
  'webglColorGrading',
  'ffmpegStdinPipe',
  'audioSidechainDucking',
  'localOfflineTts',
  'proxyAndResume',
  'preExportQa',
  'youtubeUpload',
  'renderResume',
];

function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== 'node_modules') out.push(...sourceFiles(full));
    } else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

test('every feature module is imported by app or server code', () => {
  const files = [...sourceFiles('src'), ...sourceFiles('server'), 'server.ts'];
  for (const name of MODULES) {
    const own = new RegExp(`[\\\\/]${name}\\.tsx?$`);
    const users = files.filter((f) => !own.test(f) && new RegExp(`from ['"][^'"]*[\\\\/]${name}(\\.ts)?['"]`).test(fs.readFileSync(f, 'utf8')));
    assert.ok(users.length > 0, `${name} is not imported anywhere (dead module)`);
  }
});
