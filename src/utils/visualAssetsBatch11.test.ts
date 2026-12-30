import test from 'node:test';
import assert from 'node:assert/strict';
import {
  rankEditorialDocumentaryPhotos,
  scoreSubjectRelevance,
  filterWatermarkedAndLowResPhotos,
  detectDuplicateScenePhotos,
  resolveLocalEntityAsset,
} from './visualAssetsBatch11.ts';

test('Batch 11 (51-55): editorial ranking, subject relevance, watermark/res filter, duplicate detector, and entity vault work', () => {
  const ranked = rankEditorialDocumentaryPhotos([
    { url: 'https://pixabay.com/cartoon-bank.png', source: 'pixabay', title: 'cartoon bank' },
    { url: 'https://upload.wikimedia.org/rbi.jpg', source: 'wikimedia', title: 'RBI HQ', width: 1920, height: 1080 },
  ]);
  assert.equal(ranked[0].source, 'wikimedia');

  assert.equal(
    scoreSubjectRelevance('Warren Buffett', { url: 'https://wiki/warren_buffett.jpg', caption: 'Warren Buffett speech' }).relevant,
    true,
  );
  assert.equal(
    scoreSubjectRelevance('Warren Buffett', { url: 'https://stock/office-desk.jpg', caption: 'generic office' }).relevant,
    false,
  );

  const filtered = filterWatermarkedAndLowResPhotos([
    { url: 'https://media.gettyimages.com/123.jpg', width: 1920, height: 1080 },
    { url: 'https://img.example.com/tiny.jpg', width: 640, height: 360 },
    { url: 'https://upload.wikimedia.org/hq.jpg', width: 1600, height: 900 },
  ]);
  assert.equal(filtered.accepted.length, 1);
  assert.equal(filtered.rejected.length, 2);

  const dups = detectDuplicateScenePhotos([
    { id: 's1', selectedPhotoUrl: 'https://img/a.jpg' },
    { id: 's2', selectedPhotoUrl: 'https://img/a.jpg', photoCandidates: [{ url: 'https://img/a.jpg' }, { url: 'https://img/b.jpg' }] },
  ]);
  assert.equal(dups.length, 1);
  assert.equal(dups[0].suggestedAlternateUrl, 'https://img/b.jpg');

  const entity = resolveLocalEntityAsset('BCCI media rights auction');
  assert.ok(entity && entity.entityKey === 'bcci');
});
