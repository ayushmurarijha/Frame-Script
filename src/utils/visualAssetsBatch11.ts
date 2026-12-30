export interface PhotoCandidateLike {
  url: string;
  source?: 'wikimedia' | 'editorial' | 'news' | 'openverse' | 'pexels' | 'unsplash' | 'pixabay' | 'ai' | 'local';
  title?: string;
  caption?: string;
  width?: number;
  height?: number;
  isCartoonOrVector?: boolean;
}

export interface DuplicatePhotoFinding {
  sceneIndex: number;
  sceneId: string;
  duplicateUrl: string;
  firstUsedSceneIndex: number;
  suggestedAlternateUrl: string | null;
}

export interface LocalEntityAsset {
  entityKey: string;
  displayName: string;
  assetPath: string;
  kind: 'logo' | 'portrait';
}

const SOURCE_PRIORITY_WEIGHT: Record<string, number> = {
  local: 100,
  editorial: 92,
  news: 90,
  wikimedia: 88,
  openverse: 72,
  unsplash: 62,
  pexels: 60,
  pixabay: 52,
  ai: 40,
};

const CARTOON_OR_VECTOR_RE = /\b(cartoon|clipart|vector|illustration|drawing|comic|anime|sketch|icon)\b/i;
const WATERMARK_RE = /\b(gettyimages|shutterstock|alamy|istockphoto|dreamstime|123rf|depositphotos|watermark|preview-wm)\b/i;

// 51. Editorial / Documentary Photo Priority
export function rankEditorialDocumentaryPhotos(candidates: PhotoCandidateLike[]): PhotoCandidateLike[] {
  return [...candidates].sort((a, b) => scoreEditorialPriority(b) - scoreEditorialPriority(a));
}

function scoreEditorialPriority(c: PhotoCandidateLike): number {
  let score = SOURCE_PRIORITY_WEIGHT[c.source || 'pexels'] ?? 55;
  const meta = `${c.url} ${c.title || ''} ${c.caption || ''}`;
  if (c.isCartoonOrVector || CARTOON_OR_VECTOR_RE.test(meta)) score -= 45;
  if ((c.width || 0) >= 1280 && (c.height || 0) >= 720) score += 8;
  return score;
}

// 52. Face-Match & Subject Relevance Score
export function scoreSubjectRelevance(
  subjectQuery: string,
  candidate: PhotoCandidateLike,
): { score: number; relevant: boolean; matchedTokens: string[] } {
  const tokens = (subjectQuery || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3);
  if (tokens.length === 0) return { score: 50, relevant: true, matchedTokens: [] };

  const haystack = `${candidate.url} ${candidate.title || ''} ${candidate.caption || ''}`.toLowerCase();
  const matchedTokens = tokens.filter((t) => haystack.includes(t));
  const ratio = matchedTokens.length / tokens.length;
  const score = Math.round(ratio * 100);
  return { score, relevant: score >= 50, matchedTokens };
}

// 53. Watermark & Low-Res Blocker (< 720p)
export function filterWatermarkedAndLowResPhotos(
  candidates: PhotoCandidateLike[],
  minWidth = 1280,
  minHeight = 720,
): { accepted: PhotoCandidateLike[]; rejected: Array<{ url: string; reason: string }> } {
  const accepted: PhotoCandidateLike[] = [];
  const rejected: Array<{ url: string; reason: string }> = [];

  for (const c of candidates) {
    const meta = `${c.url} ${c.title || ''} ${c.caption || ''}`;
    if (WATERMARK_RE.test(meta)) {
      rejected.push({ url: c.url, reason: 'Watermarked stock domain detected' });
      continue;
    }
    if (typeof c.width === 'number' && typeof c.height === 'number') {
      if (c.width < minWidth || c.height < minHeight) {
        rejected.push({ url: c.url, reason: `Low resolution (${c.width}x${c.height} < ${minWidth}x${minHeight})` });
        continue;
      }
    }
    accepted.push(c);
  }
  return { accepted, rejected };
}

// 54. Duplicate Photo Across Scenes Detector
export function detectDuplicateScenePhotos(
  scenes: Array<{ id: string; selectedPhotoUrl?: string; photoCandidates?: Array<{ url: string }> }>,
): DuplicatePhotoFinding[] {
  const seenUrlToFirstIndex = new Map<string, number>();
  const usedUrls = new Set<string>();
  const findings: DuplicatePhotoFinding[] = [];

  for (const sc of scenes) {
    const u = (sc.selectedPhotoUrl || '').trim();
    if (u) usedUrls.add(u);
  }

  scenes.forEach((sc, idx) => {
    const url = (sc.selectedPhotoUrl || '').trim();
    if (!url) return;
    if (seenUrlToFirstIndex.has(url)) {
      const alternate =
        (sc.photoCandidates || []).find((cand) => cand.url && !usedUrls.has(cand.url.trim()))?.url || null;
      findings.push({
        sceneIndex: idx,
        sceneId: sc.id,
        duplicateUrl: url,
        firstUsedSceneIndex: seenUrlToFirstIndex.get(url)!,
        suggestedAlternateUrl: alternate,
      });
    } else {
      seenUrlToFirstIndex.set(url, idx);
    }
  });
  return findings;
}

// 55. Local Entity Asset Vault
export const DEFAULT_LOCAL_ENTITY_VAULT: LocalEntityAsset[] = [
  { entityKey: 'jio', displayName: 'Reliance Jio', assetPath: '/assets/entities/jio_logo.png', kind: 'logo' },
  { entityKey: 'bcci', displayName: 'BCCI', assetPath: '/assets/entities/bcci_logo.png', kind: 'logo' },
  { entityKey: 'rbi', displayName: 'Reserve Bank of India', assetPath: '/assets/entities/rbi_logo.png', kind: 'logo' },
  { entityKey: 'sebi', displayName: 'SEBI', assetPath: '/assets/entities/sebi_logo.png', kind: 'logo' },
  { entityKey: 'berkshire', displayName: 'Berkshire Hathaway', assetPath: '/assets/entities/berkshire_logo.png', kind: 'logo' },
  { entityKey: 'buffett', displayName: 'Warren Buffett', assetPath: '/assets/entities/warren_buffett.jpg', kind: 'portrait' },
];

export function resolveLocalEntityAsset(
  query: string,
  vault: LocalEntityAsset[] = DEFAULT_LOCAL_ENTITY_VAULT,
): LocalEntityAsset | null {
  const q = (query || '').toLowerCase();
  if (!q.trim()) return null;
  return vault.find((item) => q.includes(item.entityKey) || q.includes(item.displayName.toLowerCase())) || null;
}
