export interface QaSceneLike {
  id: string;
  narration?: string;
  subtitleText?: string;
  selectedPhotoUrl?: string;
  photoCaption?: string;
  brollQuery?: string;
}

export interface ContactSheetItem {
  sceneIndex: number;
  sceneId: string;
  imageUrl: string;
  caption: string;
  missingImage: boolean;
  riskLevel: 'safe' | 'medium' | 'high';
  riskReasons: string[];
}

export interface SafetyRiskFinding {
  sceneIndex: number;
  sceneId: string;
  severity: 'medium' | 'high';
  reason: string;
  matchedTerm: string;
}

export interface TtsNumberGuardItem {
  sceneIndex: number;
  sceneId: string;
  rawFigure: string;
  spokenHint: string;
  snippet: string;
}

export interface RepeatedPhraseFinding {
  sceneIndex: number;
  sceneId: string;
  kind: 'duplicate-word' | 'repeated-number' | 'repeated-phrase';
  matched: string;
  detail: string;
}

export interface LeakedTagFinding {
  sceneIndex: number;
  sceneId: string;
  field: 'narration' | 'subtitleText';
  leakedTag: string;
}

const HIGH_RISK_VISUAL_RE =
  /\b(nsfw|nude|nudity|explicit|gore|blood|corpse|violence|weapon|gunshot|porn|xxx|gettyimages|shutterstock|alamy|istockphoto|dreamstime|123rf)\b/i;

const MEDIUM_RISK_VISUAL_RE =
  /\b(watermark|stockphoto|mugshot|accident|injury|protest|riot|smoking|alcohol)\b/i;

const BIG_NUMBER_RE =
  /(?:[$₹€£]\s*\d[\d,.]*(?:\s*(?:trillion|billion|million|crore|lakh|thousand|T|B|M|K|Cr))?|\b\d[\d,.]*\s*(?:%|percent|crore|lakh|billion|million|trillion)\b)/gi;

const LEAKED_TAG_RE =
  /(\[(?:CHAPTER|SFX|MUSIC|VISUAL|B-ROLL|PAUSE|CUT)[^\]]*\]|\[\[[^\]]+\]\]|\bSource:\s*[^\n]+|'''[^']+''')/gi;

// 2. NSFW & Strike-Risk Auto-Filter
export function scanVisualSafetyRisks(scenes: QaSceneLike[]): SafetyRiskFinding[] {
  const findings: SafetyRiskFinding[] = [];
  scenes.forEach((scene, idx) => {
    const haystack = [scene.selectedPhotoUrl || '', scene.photoCaption || '', scene.brollQuery || ''].join(' ');
    const highMatch = HIGH_RISK_VISUAL_RE.exec(haystack);
    if (highMatch) {
      findings.push({
        sceneIndex: idx,
        sceneId: scene.id,
        severity: 'high',
        reason: 'Potential NSFW, graphic, or watermarked strike-risk image detected.',
        matchedTerm: highMatch[0],
      });
      return;
    }
    const medMatch = MEDIUM_RISK_VISUAL_RE.exec(haystack);
    if (medMatch) {
      findings.push({
        sceneIndex: idx,
        sceneId: scene.id,
        severity: 'medium',
        reason: 'Review image manually for policy or visual safety compliance.',
        matchedTerm: medMatch[0],
      });
    }
  });
  return findings;
}

// 1. All-Scenes Visual Contact Sheet
export function buildVisualContactSheet(scenes: QaSceneLike[]): ContactSheetItem[] {
  const riskMap = new Map<string, SafetyRiskFinding[]>();
  for (const r of scanVisualSafetyRisks(scenes)) {
    const list = riskMap.get(r.sceneId) || [];
    list.push(r);
    riskMap.set(r.sceneId, list);
  }

  return scenes.map((scene, idx) => {
    const risks = riskMap.get(scene.id) || [];
    const riskLevel: ContactSheetItem['riskLevel'] = risks.some((r) => r.severity === 'high')
      ? 'high'
      : risks.length > 0
        ? 'medium'
        : 'safe';
    const imageUrl = (scene.selectedPhotoUrl || '').trim();
    return {
      sceneIndex: idx,
      sceneId: scene.id,
      imageUrl,
      caption: (scene.photoCaption || scene.narration || `Scene ${idx + 1}`).trim().slice(0, 64),
      missingImage: imageUrl.length === 0,
      riskLevel,
      riskReasons: risks.map((r) => `${r.matchedTerm}: ${r.reason}`),
    };
  });
}

// 3. TTS Number Verification Guard
function toSpokenNumberHint(raw: string): string {
  return raw
    .replace(/\$/g, 'US dollars ')
    .replace(/₹/g, 'rupees ')
    .replace(/\b(\d[\d,.]*)\s*B\b/gi, '$1 billion')
    .replace(/\b(\d[\d,.]*)\s*M\b/gi, '$1 million')
    .replace(/\b(\d[\d,.]*)\s*Cr\b/gi, '$1 crore')
    .replace(/%/g, ' percent')
    .replace(/\s+/g, ' ')
    .trim();
}

export function extractTtsNumbersForGuard(scenes: QaSceneLike[]): TtsNumberGuardItem[] {
  const items: TtsNumberGuardItem[] = [];
  scenes.forEach((scene, idx) => {
    const text = (scene.narration || '').trim();
    if (!text) return;
    const matches = text.match(BIG_NUMBER_RE);
    if (!matches) return;
    const unique = Array.from(new Set(matches.map((m) => m.trim())));
    for (const fig of unique) {
      items.push({
        sceneIndex: idx,
        sceneId: scene.id,
        rawFigure: fig,
        spokenHint: toSpokenNumberHint(fig),
        snippet: text.length > 90 ? `${text.slice(0, 87)}...` : text,
      });
    }
  });
  return items;
}

// 4. Repeated Phrase & Double-Audio Detector
export function detectRepeatedPhrases(scenes: QaSceneLike[]): RepeatedPhraseFinding[] {
  const findings: RepeatedPhraseFinding[] = [];
  let prevFigures = new Set<string>();

  scenes.forEach((scene, idx) => {
    const text = (scene.narration || '').trim();
    if (!text) {
      prevFigures = new Set();
      return;
    }

    // Immediate duplicate word (e.g., "13 billion 13 billion" or "value value")
    const dupWord = /\b(\w+(?:\s+\w+){0,2})\s+\1\b/i.exec(text);
    if (dupWord) {
      findings.push({
        sceneIndex: idx,
        sceneId: scene.id,
        kind: dupWord[1].includes(' ') ? 'repeated-phrase' : 'duplicate-word',
        matched: dupWord[1],
        detail: `Repeated "${dupWord[1]}" back-to-back in Scene ${idx + 1}.`,
      });
    }

    // Repeated big number across adjacent scenes
    const currMatches = (text.match(BIG_NUMBER_RE) || []).map((m) => m.toLowerCase().replace(/\s+/g, ' ').trim());
    const currSet = new Set(currMatches);
    for (const fig of currSet) {
      if (prevFigures.has(fig)) {
        findings.push({
          sceneIndex: idx,
          sceneId: scene.id,
          kind: 'repeated-number',
          matched: fig,
          detail: `Figure "${fig}" appears in both Scene ${idx} and Scene ${idx + 1}.`,
        });
      }
    }
    prevFigures = currSet;
  });

  return findings;
}

// 5. Leaked Script-Tag Scanner
export function scanLeakedScriptTags(scenes: QaSceneLike[]): LeakedTagFinding[] {
  const findings: LeakedTagFinding[] = [];
  scenes.forEach((scene, idx) => {
    for (const field of ['narration', 'subtitleText'] as const) {
      const text = (scene[field] || '').trim();
      if (!text) continue;
      const matches = text.match(LEAKED_TAG_RE);
      if (!matches) continue;
      for (const m of matches) {
        findings.push({
          sceneIndex: idx,
          sceneId: scene.id,
          field,
          leakedTag: m.trim(),
        });
      }
    }
  });
  return findings;
}
