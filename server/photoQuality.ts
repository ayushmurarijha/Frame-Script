/**
 * Extra photo-quality scoring for documentary B-roll.
 * Topical relevance still decides first; this only separates sharp, modern, real photographs
 * from logos, screenshots, collages and old low-detail files that happen to match the words.
 */
export interface PhotoQualityInput {
  nativeW: number;
  nativeH: number;
  /** Lower-cased title + categories + description of the file. */
  metadata: string;
  /** Lower-cased search query. */
  query: string;
  /** Capture/creation year when Wikimedia reports one. */
  year?: number | null;
}

export function parsePhotoYear(raw: string | undefined | null): number | null {
  const m = /\b(1[89]\d\d|20\d\d)\b/.exec(raw || '');
  return m ? Number(m[1]) : null;
}

const NON_PHOTO =
  /\b(logo|wordmark|icon|screenshot|screen shot|infobox|diagram|infographic|flowchart|chart|graph|poster|banner|flag of|coat of arms|collage|montage|composite|wallpaper|clipart|vector|template|scan of|cropped from|thumbnail)\b/;
const STOCK_OR_LOW =
  /\b(stock photo|shutterstock|getty|alamy|istock|watermark|lowres|low res|low resolution|blurry|out of focus|pixelated)\b/;

export function scorePhotoQuality(input: PhotoQualityInput): number {
  const { nativeW, nativeH, metadata, query } = input;
  let score = 0;

  // Sharpness for a 1080p+ export: reward true HD and 4K sources, penalise soft ones.
  const mp = (nativeW * nativeH) / 1_000_000;
  if (nativeW >= 3000 && nativeH >= 1800) score += 18;
  else if (nativeW >= 1920 && nativeH >= 1080) score += 12;
  else if (nativeW >= 1600 && nativeH >= 900) score += 6;
  else if (mp < 0.9) score -= 14;

  const wantsGraphic = /logo|icon|diagram|chart|graph|poster|flag|map|infographic|screenshot/.test(query);
  if (!wantsGraphic && NON_PHOTO.test(metadata)) score -= 52;
  if (STOCK_OR_LOW.test(metadata)) score -= 30;

  const wantsArchival = /vintage|historic|history|archiv|retro|black and white|monochrome|\b(?:18|19)\d\d\b/.test(query);
  if (!wantsArchival && input.year) {
    if (input.year >= 2018) score += 14;
    else if (input.year >= 2010) score += 6;
    else if (input.year < 2005) score -= 12;
  }
  return score;
}
