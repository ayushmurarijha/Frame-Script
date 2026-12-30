export interface QaBatch2Scene {
  id: string;
  narration?: string;
  subtitleText?: string;
  visualType?: string;
  selectedPhotoUrl?: string;
  mediaStatus?: 'ok' | 'broken' | 'missing';
  chartTrend?: 'up' | 'down' | 'flat';
  audioPeakDb?: number;
  maxSilenceGapSec?: number;
  subtitleBottomMarginPct?: number;
}

export interface ChartDirectionFinding {
  sceneIndex: number;
  sceneId: string;
  expectedTrend: 'up' | 'down';
  actualTrend: 'up' | 'down';
  message: string;
}

export interface AudioAnomalyFinding {
  sceneIndex: number;
  sceneId: string;
  kind: 'clipping' | 'silence-gap';
  value: number;
  message: string;
}

export interface BrokenMediaBlocker {
  sceneIndex: number;
  sceneId: string;
  reason: string;
}

export interface SubtitleOverflowFinding {
  sceneIndex: number;
  sceneId: string;
  reason: string;
}

export type SignOffKey = 'photos' | 'numbers' | 'packaging' | 'audio' | 'chapters';

export interface PreExportSignOffState {
  photos: boolean;
  numbers: boolean;
  packaging: boolean;
  audio: boolean;
  chapters: boolean;
}

const DOWNWARD_NARRATION_RE =
  /\b(crash(?:ed|ing)?|drop(?:ped|ping)?|fall(?:s|en|ing)?|fell|declin\w*|slump\w*|plunge\w*|gir(?:a|e|i|ti|ta|ne)?|ghat\w*|loss)\b/i;

const UPWARD_NARRATION_RE =
  /\b(explod\w*|surge\w*|boom\w*|skyrocket\w*|record high|badh(?:a|i|ti|ta|ne)?|jump(?:ed|ing)?|soar\w*)\b/i;

// 6. Chart Direction Sanity Check
export function checkChartDirectionSanity(scenes: QaBatch2Scene[]): ChartDirectionFinding[] {
  const findings: ChartDirectionFinding[] = [];
  scenes.forEach((scene, idx) => {
    if (!scene.chartTrend || scene.chartTrend === 'flat') return;
    const text = (scene.narration || '').trim();
    if (!text) return;
    const mentionsDown = DOWNWARD_NARRATION_RE.test(text);
    const mentionsUp = UPWARD_NARRATION_RE.test(text);

    if (mentionsDown && !mentionsUp && scene.chartTrend === 'up') {
      findings.push({
        sceneIndex: idx,
        sceneId: scene.id,
        expectedTrend: 'down',
        actualTrend: 'up',
        message: `Scene ${idx + 1} narration describes a drop/crash, but chart trend is UP.`,
      });
    } else if (mentionsUp && !mentionsDown && scene.chartTrend === 'down') {
      findings.push({
        sceneIndex: idx,
        sceneId: scene.id,
        expectedTrend: 'up',
        actualTrend: 'down',
        message: `Scene ${idx + 1} narration describes growth/surge, but chart trend is DOWN.`,
      });
    }
  });
  return findings;
}

// 7. Audio Clipping & Silence-Gap Detector
export function detectAudioClippingAndSilence(
  scenes: QaBatch2Scene[],
  maxPeakDb = 0,
  maxSilenceSec = 1.5,
): AudioAnomalyFinding[] {
  const findings: AudioAnomalyFinding[] = [];
  scenes.forEach((scene, idx) => {
    if (typeof scene.audioPeakDb === 'number' && scene.audioPeakDb > maxPeakDb) {
      findings.push({
        sceneIndex: idx,
        sceneId: scene.id,
        kind: 'clipping',
        value: scene.audioPeakDb,
        message: `Scene ${idx + 1} audio clips at +${scene.audioPeakDb.toFixed(1)} dB (above ${maxPeakDb} dB).`,
      });
    }
    if (typeof scene.maxSilenceGapSec === 'number' && scene.maxSilenceGapSec > maxSilenceSec) {
      findings.push({
        sceneIndex: idx,
        sceneId: scene.id,
        kind: 'silence-gap',
        value: scene.maxSilenceGapSec,
        message: `Scene ${idx + 1} has a ${scene.maxSilenceGapSec.toFixed(2)}s dead-air gap (limit ${maxSilenceSec}s).`,
      });
    }
  });
  return findings;
}

// 8. Missing Media / Broken Asset Blocker
export function findMissingOrBrokenMedia(scenes: QaBatch2Scene[]): BrokenMediaBlocker[] {
  const blockers: BrokenMediaBlocker[] = [];
  scenes.forEach((scene, idx) => {
    if (scene.mediaStatus === 'broken' || scene.mediaStatus === 'missing') {
      blockers.push({
        sceneIndex: idx,
        sceneId: scene.id,
        reason: `Scene ${idx + 1} media is marked ${scene.mediaStatus}.`,
      });
      return;
    }
    const needsPhoto = !scene.visualType || scene.visualType === 'cinematic' || scene.visualType === 'celebrity';
    if (!needsPhoto) return;
    const url = (scene.selectedPhotoUrl || '').trim();
    if (!url) {
      blockers.push({
        sceneIndex: idx,
        sceneId: scene.id,
        reason: `Scene ${idx + 1} has no photo URL (blank black frame risk).`,
      });
    } else if (!/^(https?:\/\/|\/|data:image\/|blob:)/i.test(url)) {
      blockers.push({
        sceneIndex: idx,
        sceneId: scene.id,
        reason: `Scene ${idx + 1} has an invalid image URL protocol.`,
      });
    }
  });
  return blockers;
}

// 9. Subtitle Safe-Zone Overflow Check
export function checkSubtitleSafeZoneOverflow(
  scenes: QaBatch2Scene[],
  maxCharsPerLine = 42,
  minBottomMarginPct = 10,
): SubtitleOverflowFinding[] {
  const findings: SubtitleOverflowFinding[] = [];
  scenes.forEach((scene, idx) => {
    const sub = (scene.subtitleText || '').trim();
    if (sub) {
      const longestLine = Math.max(...sub.split(/\r?\n/).map((l) => l.trim().length));
      if (longestLine > maxCharsPerLine) {
        findings.push({
          sceneIndex: idx,
          sceneId: scene.id,
          reason: `Scene ${idx + 1} subtitle line is ${longestLine} chars (exceeds ${maxCharsPerLine}-char safe width).`,
        });
      }
    }
    if (typeof scene.subtitleBottomMarginPct === 'number' && scene.subtitleBottomMarginPct < minBottomMarginPct) {
      findings.push({
        sceneIndex: idx,
        sceneId: scene.id,
        reason: `Scene ${idx + 1} subtitle bottom margin (${scene.subtitleBottomMarginPct}%) overlaps YouTube player bar.`,
      });
    }
  });
  return findings;
}

// 10. Mandatory Pre-Export Sign-Off Checklist
export function createPreExportSignOff(initial?: Partial<PreExportSignOffState>): PreExportSignOffState {
  return {
    photos: Boolean(initial?.photos),
    numbers: Boolean(initial?.numbers),
    packaging: Boolean(initial?.packaging),
    audio: Boolean(initial?.audio),
    chapters: Boolean(initial?.chapters),
  };
}

export function canStartFinalRender(signOff: PreExportSignOffState): {
  allowed: boolean;
  missing: SignOffKey[];
} {
  const keys: SignOffKey[] = ['photos', 'numbers', 'packaging', 'audio', 'chapters'];
  const missing = keys.filter((k) => !signOff[k]);
  return { allowed: missing.length === 0, missing };
}
