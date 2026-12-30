export interface StoryArchiveTagInput {
  id: string;
  tags: string[];
}

export interface StoryArchiveTagReport {
  taggedIds: string[];
  underTaggedIds: string[];
  coveragePct: number;
  recommendation: string;
}

export interface DeliveryPauseBeat {
  index: number;
  pauseSeconds: number;
  reason: 'pre_reveal' | 'post_metric' | 'breath';
}

export interface LiveDeliveryPausePlan {
  lineCount: number;
  pauses: DeliveryPauseBeat[];
  totalPauseSeconds: number;
}

export interface PostExportRetentionCheck {
  checkpoints: string[];
  requiresEndingBufferAudit: boolean;
  summary: string;
}

export interface EpisodeThreadEntry {
  threadId: string;
  status: 'open' | 'paid_off' | 'dropped';
}

export interface CrossEpisodeThreadReport {
  paidOffIds: string[];
  openIds: string[];
  droppedIds: string[];
  healthy: boolean;
  recommendation: string;
}

export interface Book06CertificateReport {
  book: 'Storyworthy';
  totalLearnings: 50;
  completedBatches: number;
  certified: boolean;
  summary: string;
}

// 46. Audit story archive tags for retrievable motifs and stakes
export function auditStoryArchiveTags(
  items: StoryArchiveTagInput[],
  minTags = 2,
): StoryArchiveTagReport {
  const list = items || [];
  const taggedIds: string[] = [];
  const underTaggedIds: string[] = [];

  for (const item of list) {
    const clean = (item.tags || []).map((t) => (t || '').trim()).filter(Boolean);
    if (clean.length >= minTags) taggedIds.push(item.id);
    else underTaggedIds.push(item.id);
  }

  const coveragePct =
    list.length === 0 ? 100 : Math.round((taggedIds.length / list.length) * 100);

  return {
    taggedIds,
    underTaggedIds,
    coveragePct,
    recommendation:
      underTaggedIds.length === 0
        ? 'Archived stories carry enough tags for fast retrieval.'
        : `Add at least ${minTags} motif/stakes tags to: ${underTaggedIds.join(', ')}.`,
  };
}

// 47. Plan deliberate live-delivery pauses around reveals and metrics
export function planLiveDeliveryPauses(lines: string[]): LiveDeliveryPausePlan {
  const list = lines || [];
  const pauses: DeliveryPauseBeat[] = [];

  list.forEach((line, index) => {
    const trimmed = (line || '').trim();
    if (!trimmed) return;
    if (/\?$/.test(trimmed) || /\b(but|yet|however)\b/i.test(trimmed)) {
      pauses.push({ index, pauseSeconds: 0.4, reason: 'pre_reveal' });
    } else if (/[$€£]?\d[\d,.]*%?/.test(trimmed)) {
      pauses.push({ index, pauseSeconds: 0.35, reason: 'post_metric' });
    } else if (index > 0 && index % 4 === 0) {
      pauses.push({ index, pauseSeconds: 0.25, reason: 'breath' });
    }
  });

  const totalPauseSeconds = Number(
    pauses.reduce((acc, p) => acc + p.pauseSeconds, 0).toFixed(2),
  );

  return {
    lineCount: list.length,
    pauses,
    totalPauseSeconds,
  };
}

// 48. Build a post-export retention verification hook
export function buildPostExportRetentionCheck(input: {
  title: string;
  hasTwist: boolean;
}): PostExportRetentionCheck {
  const checkpoints = [
    '0-5s contrast hook hold',
    'Pre-action stakes clarity',
    input.hasTwist ? 'Midpoint/late reversal spike' : 'Core payoff beat',
    'Final silence buffer & outro hold',
  ];

  return {
    checkpoints,
    requiresEndingBufferAudit: true,
    summary: `Retention check ready for "${(input.title || 'Untitled').trim()}".`,
  };
}

// 49. Track cross-episode threads so callbacks stay intentional
export function auditCrossEpisodeThreadLedger(
  entries: EpisodeThreadEntry[],
): CrossEpisodeThreadReport {
  const list = entries || [];
  const paidOffIds: string[] = [];
  const openIds: string[] = [];
  const droppedIds: string[] = [];

  for (const e of list) {
    if (e.status === 'paid_off') paidOffIds.push(e.threadId);
    else if (e.status === 'open') openIds.push(e.threadId);
    else droppedIds.push(e.threadId);
  }

  const healthy = droppedIds.length === 0;
  return {
    paidOffIds,
    openIds,
    droppedIds,
    healthy,
    recommendation: healthy
      ? 'Cross-episode threads are tracked cleanly with zero dropped arcs.'
      : `Resolve or explicitly retire dropped thread(s): ${droppedIds.join(', ')}.`,
  };
}

// 50. Certify completion of Book 6 (all 10 batches / 50 learnings)
export function certifyBook06Complete(
  completedBatchCount: number,
): Book06CertificateReport {
  const batches = Math.max(0, Math.min(10, completedBatchCount));
  const certified = batches === 10;

  return {
    book: 'Storyworthy',
    totalLearnings: 50,
    completedBatches: batches,
    certified,
    summary: certified
      ? 'Book 6 (Storyworthy) complete: 50/50 learnings implemented and verified.'
      : `Book 6 in progress: ${batches}/10 batches completed.`,
  };
}
