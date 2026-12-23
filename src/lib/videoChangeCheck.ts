export const GRID_ROWS = 4;
export const GRID_COLS = 4;

export interface BlockChange {
  row: number;
  col: number;
  pixelDiff: number; // 0..1
  histDiff: number; // 0..1
  changeScore: number; // 0..1
  median: number; // block's own median motion
  threshold: number; // block's own sudden threshold
  ratioToNormal: number;
}

export interface SuddenVisualChange {
  timestampSec: number;
  pixelDiff: number; // 0..1
  histDiff: number; // 0..1
  changeScore: number; // 0..1
  ratioToNormal: number;
  source: 'full-frame' | 'block';
  changedArea: string; // e.g. "centre", "top-left", "full frame"
  changedBlocks: BlockChange[];
}

export interface FrozenFrameSegment {
  startSec: number;
  endSec: number;
  durationSec: number;
  repeatedCount: number;
  pixelDiff: number; // average diff inside the frozen run
}

export interface VideoChangeCheckResult {
  stepSec: number;
  samplesChecked: number;
  normalMotionMedian: number;
  suddenThreshold: number;
  suddenChanges: SuddenVisualChange[];
  frozenSegments: FrozenFrameSegment[];
  truncated: boolean;
}

export interface SampledFrameInput {
  timestampSec: number;
  width: number;
  height: number;
  pixels: Uint8ClampedArray;
}

const SAMPLE_STEP_SEC = 0.25;
const MAX_SAMPLES = 240; // Up to 60s at exact 0.25s spacing
const ANALYSIS_WIDTH = 96;
const HIST_BINS = 16;

function percentile(values: number[], p: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = (sorted.length - 1) * Math.max(0, Math.min(1, p));
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  if (lo === hi) return sorted[lo];
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

function buildRegionHistogram(
  data: Uint8ClampedArray,
  frameWidth: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): Float32Array {
  // 16 bins each for R, G, B, and Luma (64 total)
  const hist = new Float32Array(HIST_BINS * 4);
  const pixelCount = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  if (pixelCount === 0) return hist;

  const invScale = HIST_BINS / 256;
  for (let y = y0; y < y1; y++) {
    let offset = (y * frameWidth + x0) * 4;
    for (let x = x0; x < x1; x++) {
      const r = data[offset];
      const g = data[offset + 1];
      const b = data[offset + 2];
      const luma = 0.299 * r + 0.587 * g + 0.114 * b;

      hist[Math.min(HIST_BINS - 1, (r * invScale) | 0)] += 1;
      hist[HIST_BINS + Math.min(HIST_BINS - 1, (g * invScale) | 0)] += 1;
      hist[HIST_BINS * 2 + Math.min(HIST_BINS - 1, (b * invScale) | 0)] += 1;
      hist[HIST_BINS * 3 + Math.min(HIST_BINS - 1, (luma * invScale) | 0)] += 1;
      offset += 4;
    }
  }

  const norm = 1 / pixelCount;
  for (let i = 0; i < hist.length; i++) {
    hist[i] *= norm;
  }
  return hist;
}

function compareRegion(
  prevPixels: Uint8ClampedArray,
  currPixels: Uint8ClampedArray,
  prevHist: Float32Array,
  currHist: Float32Array,
  frameWidth: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): { pixelDiff: number; histDiff: number; changeScore: number } {
  let absSum = 0;
  const pixelCount = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);

  for (let y = y0; y < y1; y++) {
    let offset = (y * frameWidth + x0) * 4;
    for (let x = x0; x < x1; x++) {
      absSum +=
        Math.abs(prevPixels[offset] - currPixels[offset]) +
        Math.abs(prevPixels[offset + 1] - currPixels[offset + 1]) +
        Math.abs(prevPixels[offset + 2] - currPixels[offset + 2]);
      offset += 4;
    }
  }
  const pixelDiff = pixelCount > 0 ? absSum / (pixelCount * 3 * 255) : 0;

  // Average L1 distance across R, G, B, and luminance histograms (0..1)
  let histAbsSum = 0;
  for (let i = 0; i < prevHist.length; i++) {
    histAbsSum += Math.abs(prevHist[i] - currHist[i]);
  }
  const histDiff = Math.min(1, histAbsSum / (4 * 2));

  const changeScore = 0.55 * pixelDiff + 0.45 * histDiff;
  return { pixelDiff, histDiff, changeScore };
}

export function describeChangedArea(blocks: Array<{ row: number; col: number }>): string {
  if (blocks.length === 0) return 'unknown';
  if (blocks.length >= 10) return 'full frame';

  const rowSum = blocks.reduce((acc, b) => acc + b.row, 0);
  const colSum = blocks.reduce((acc, b) => acc + b.col, 0);
  const avgRow = rowSum / blocks.length;
  const avgCol = colSum / blocks.length;

  const vLabel = avgRow < 1.25 ? 'top' : avgRow > 1.75 ? 'bottom' : 'middle';
  const hLabel = avgCol < 1.25 ? 'left' : avgCol > 1.75 ? 'right' : 'centre';

  if (vLabel === 'middle' && hLabel === 'centre') return 'centre';
  if (vLabel === 'middle') return `middle-${hLabel}`;
  if (hLabel === 'centre') return `${vLabel}-centre`;
  return `${vLabel}-${hLabel}`;
}

export function analyzeFrameSequence(
  frames: SampledFrameInput[],
  stepSec: number = SAMPLE_STEP_SEC,
  truncated = false
): VideoChangeCheckResult {
  if (frames.length < 2) {
    return {
      stepSec,
      samplesChecked: frames.length,
      normalMotionMedian: 0,
      suddenThreshold: 0,
      suddenChanges: [],
      frozenSegments: [],
      truncated,
    };
  }

  const blockCount = GRID_ROWS * GRID_COLS;
  const width = frames[0].width;
  const height = frames[0].height;
  const blockBounds: Array<{ row: number; col: number; x0: number; y0: number; x1: number; y1: number }> = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    const y0 = Math.floor((row * height) / GRID_ROWS);
    const y1 = Math.floor(((row + 1) * height) / GRID_ROWS);
    for (let col = 0; col < GRID_COLS; col++) {
      const x0 = Math.floor((col * width) / GRID_COLS);
      const x1 = Math.floor(((col + 1) * width) / GRID_COLS);
      blockBounds.push({ row, col, x0, y0, x1, y1 });
    }
  }

  // Cache full-frame and per-block histograms per frame so before-vs-after persistence checks are O(1) lookup
  const allFullHists: Float32Array[] = [];
  const allBlockHists: Float32Array[][] = [];
  for (const frame of frames) {
    allFullHists.push(buildRegionHistogram(frame.pixels, width, 0, 0, width, height));
    allBlockHists.push(
      blockBounds.map((b) => buildRegionHistogram(frame.pixels, width, b.x0, b.y0, b.x1, b.y1))
    );
  }

  const compareBlockFrames = (idxA: number, idxB: number, bIdx: number) => {
    const b = blockBounds[bIdx];
    return compareRegion(
      frames[idxA].pixels,
      frames[idxB].pixels,
      allBlockHists[idxA][bIdx],
      allBlockHists[idxB][bIdx],
      width,
      b.x0,
      b.y0,
      b.x1,
      b.y1
    );
  };

  const diffs: Array<{
    timestampSec: number;
    prevTimestampSec: number;
    pixelDiff: number;
    histDiff: number;
    changeScore: number;
    blocks: Array<{ row: number; col: number; pixelDiff: number; histDiff: number; changeScore: number }>;
  }> = [];

  for (let i = 1; i < frames.length; i++) {
    const full = compareRegion(
      frames[i - 1].pixels,
      frames[i].pixels,
      allFullHists[i - 1],
      allFullHists[i],
      width,
      0,
      0,
      width,
      height
    );
    const blocks = blockBounds.map((b, bIdx) => ({
      row: b.row,
      col: b.col,
      ...compareBlockFrames(i - 1, i, bIdx),
    }));
    diffs.push({
      timestampSec: Number(frames[i].timestampSec.toFixed(2)),
      prevTimestampSec: Number(frames[i - 1].timestampSec.toFixed(2)),
      pixelDiff: full.pixelDiff,
      histDiff: full.histDiff,
      changeScore: full.changeScore,
      blocks,
    });
  }

  // Helper to compute robust median/MAD threshold over a slice of scores
  const computeThreshold = (
    values: number[],
    madMult: number,
    minMargin: number,
    ratioMult: number,
    maxMadBonus = Infinity
  ) => {
    const med = percentile(values, 0.5);
    const absDevs = values.map((s) => Math.abs(s - med));
    const mad = percentile(absDevs, 0.5);
    const robustSigma = 1.4826 * mad;
    const madBonus = Math.min(maxMadBonus, madMult * robustSigma);
    const threshold = Math.max(
      0.16,
      med + Math.max(madBonus, minMargin),
      med * ratioMult
    );
    return { median: med, threshold };
  };

  // Nearby window radius (±4 samples = ±1.0s at 0.25s step), excluding current sample k
  const NEARBY_RADIUS = 4;
  const getNearbyValues = (all: number[], idx: number): number[] => {
    const out: number[] = [];
    const lo = Math.max(0, idx - NEARBY_RADIUS);
    const hi = Math.min(all.length - 1, idx + NEARBY_RADIUS);
    for (let j = lo; j <= hi; j++) {
      if (j !== idx) out.push(all[j]);
    }
    return out;
  };

  // Full-frame whole-video robust baseline (median + MAD)
  const fullScores = diffs.map((d) => d.changeScore);
  const fullGlobal = computeThreshold(fullScores, 4.5, 0.14, 3.0);
  const median = fullGlobal.median;
  const suddenThreshold = fullGlobal.threshold;

  // Per-block whole-video robust baseline + score series for nearby-frame comparison
  const blockScoreSeries: number[][] = Array.from({ length: blockCount }, (_, bIdx) =>
    diffs.map((d) => d.blocks[bIdx].changeScore)
  );
  const blockGlobalBaselines = blockScoreSeries.map((series) =>
    computeThreshold(series, 4.5, 0.14, 3.0)
  );

  const rawEvents: SuddenVisualChange[] = [];
  for (let k = 0; k < diffs.length; k++) {
    const d = diffs[k];
    const preIdx = k;
    const postIdx = k + 1;
    const nearbyFull = getNearbyValues(fullScores, k);
    const fullLocal =
      nearbyFull.length > 0 ? computeThreshold(nearbyFull, 3.5, 0.12, 2.8) : fullGlobal;
    const effectiveFullThreshold = Math.max(fullGlobal.threshold, fullLocal.threshold);
    const fullTriggered =
      d.changeScore >= effectiveFullThreshold && (d.pixelDiff >= 0.13 || d.histDiff >= 0.17);

    const candidateBlocks: BlockChange[] = [];
    for (let bIdx = 0; bIdx < blockCount; bIdx++) {
      const blk = d.blocks[bIdx];
      const gBase = blockGlobalBaselines[bIdx];
      const nearbyBlock = getNearbyValues(blockScoreSeries[bIdx], k);
      const lBase =
        nearbyBlock.length > 0 ? computeThreshold(nearbyBlock, 2.5, 0.12, 2.8, 0.14) : gBase;
      const effectiveBlockThreshold = Math.max(gBase.threshold, lBase.threshold);
      const effectiveBlockMedian = Math.max(gBase.median, lBase.median);

      if (
        blk.changeScore < effectiveBlockThreshold ||
        (blk.pixelDiff < 0.13 && blk.histDiff < 0.17)
      ) {
        continue;
      }

      // For localized block edits (non-full-frame cuts):
      // Compare that block directly BEFORE (preIdx) and AFTER (postIdx) the jump:
      // it must stay changed relative to BEFORE and consistent with AFTER for the next 2-3 samples,
      // and settle immediately right after the jump.
      if (!fullTriggered) {
        const followIndices: number[] = [];
        for (let step = 1; step <= 3 && postIdx + step < frames.length; step++) {
          followIndices.push(postIdx + step);
        }
        if (followIndices.length === 0) continue;

        const nextDiff = k + 1 < diffs.length ? blockScoreSeries[bIdx][k + 1] : 0;
        const stepCalmLimit = Math.max(0.11, lBase.median + 0.06, blk.changeScore * 0.45);
        if (nextDiff > stepCalmLimit) {
          continue;
        }

        const minStayFromPre = Math.max(0.11, blk.changeScore * 0.55);
        const maxDriftFromPost = Math.max(0.10, lBase.median + 0.06, blk.changeScore * 0.42);
        let persistedCount = 0;
        for (const aIdx of followIndices) {
          const fromPre = compareBlockFrames(preIdx, aIdx, bIdx).changeScore;
          const fromPost = compareBlockFrames(postIdx, aIdx, bIdx).changeScore;
          if (fromPre >= minStayFromPre && fromPost <= maxDriftFromPost) {
            persistedCount += 1;
          }
        }
        const requiredPersist = followIndices.length >= 2 ? 2 : 1;
        if (persistedCount < requiredPersist) continue;
      }

      const denom = Math.max(0.01, effectiveBlockMedian);
      candidateBlocks.push({
        row: blk.row,
        col: blk.col,
        pixelDiff: Number(blk.pixelDiff.toFixed(3)),
        histDiff: Number(blk.histDiff.toFixed(3)),
        changeScore: Number(blk.changeScore.toFixed(3)),
        median: Number(effectiveBlockMedian.toFixed(3)),
        threshold: Number(effectiveBlockThreshold.toFixed(3)),
        ratioToNormal: Number((blk.changeScore / denom).toFixed(1)),
      });
    }

    // For non-full-frame localized edits:
    // - If a candidate block is part of a moving limb settling down, it typically has
    //   an anomalous spike in an adjacent border block at k-1 or k+1 OR high prevDiff on that same block.
    // - Apply that traveling-motion check strictly to small (<=2 block) groups so a multi-block
    //   edit on a moving background (e.g. a 200x160 box over moving stripes) is never falsely dropped.
    let flaggedBlocks = candidateBlocks;
    if (!fullTriggered && candidateBlocks.length > 0) {
      const hasPrev = k > 0;
      const hasNext = k + 1 < diffs.length;
      if (candidateBlocks.length <= 2) {
        const candidateSet = new Set(candidateBlocks.map((b) => b.row * GRID_COLS + b.col));
        let travelingLimbMotion = false;
        for (const cb of candidateBlocks) {
          const cbIdx = cb.row * GRID_COLS + cb.col;
          const cbNearby = getNearbyValues(blockScoreSeries[cbIdx], k);
          const cbMed = cbNearby.length > 0 ? percentile(cbNearby, 0.5) : 0;
          const cbPrev = hasPrev ? blockScoreSeries[cbIdx][k - 1] : 0;
          if (hasPrev && cbPrev > Math.max(0.12, cbMed + 0.06, cbMed * 2.5)) {
            travelingLimbMotion = true;
            break;
          }
          for (let dr = -1; dr <= 1 && !travelingLimbMotion; dr++) {
            for (let dc = -1; dc <= 1 && !travelingLimbMotion; dc++) {
              const nr = cb.row + dr;
              const nc = cb.col + dc;
              if (nr < 0 || nr >= GRID_ROWS || nc < 0 || nc >= GRID_COLS) continue;
              const nbIdx = nr * GRID_COLS + nc;
              if (candidateSet.has(nbIdx)) continue;
              const nbNearby = getNearbyValues(blockScoreSeries[nbIdx], k);
              const nbMed = nbNearby.length > 0 ? percentile(nbNearby, 0.5) : 0;
              const nbAnomalyLimit = Math.max(0.16, nbMed * 3.0, nbMed + 0.12);
              const nbPrev = hasPrev ? blockScoreSeries[nbIdx][k - 1] : 0;
              const nbNext = hasNext ? blockScoreSeries[nbIdx][k + 1] : 0;
              if (nbPrev >= nbAnomalyLimit || nbNext >= nbAnomalyLimit) {
                travelingLimbMotion = true;
              }
            }
          }
          if (travelingLimbMotion) break;
        }
        if (travelingLimbMotion) {
          flaggedBlocks = [];
        }
      } else {
        // For >=3 blocks, filter if the majority of the blocks themselves were already
        // moving above their own baseline on the previous step (end of a multi-step movement/fade).
        let prevBusyCount = 0;
        for (const cb of candidateBlocks) {
          const cbIdx = cb.row * GRID_COLS + cb.col;
          const cbNearby = getNearbyValues(blockScoreSeries[cbIdx], k);
          const cbMed = cbNearby.length > 0 ? percentile(cbNearby, 0.5) : 0;
          const cbPrev = hasPrev ? blockScoreSeries[cbIdx][k - 1] : 0;
          if (hasPrev && cbPrev > Math.max(0.12, cbMed + 0.06, cbMed * 2.5)) {
            prevBusyCount += 1;
          }
        }
        if (prevBusyCount >= Math.ceil(candidateBlocks.length / 2)) {
          flaggedBlocks = [];
        }
      }
    }

    if (!fullTriggered && flaggedBlocks.length === 0) continue;

    if (fullTriggered) {
      const effectiveFullMedian = Math.max(fullGlobal.median, fullLocal.median);
      const denom = Math.max(0.01, effectiveFullMedian);
      rawEvents.push({
        timestampSec: d.timestampSec,
        pixelDiff: Number(d.pixelDiff.toFixed(3)),
        histDiff: Number(d.histDiff.toFixed(3)),
        changeScore: Number(d.changeScore.toFixed(3)),
        ratioToNormal: Number((d.changeScore / denom).toFixed(1)),
        source: 'full-frame',
        changedArea:
          flaggedBlocks.length > 0 && flaggedBlocks.length < 10
            ? describeChangedArea(flaggedBlocks)
            : 'full frame',
        changedBlocks: flaggedBlocks,
      });
    } else {
      const strongest = flaggedBlocks.reduce((best, cur) =>
        cur.changeScore > best.changeScore ? cur : best
      );
      rawEvents.push({
        timestampSec: d.timestampSec,
        pixelDiff: strongest.pixelDiff,
        histDiff: strongest.histDiff,
        changeScore: strongest.changeScore,
        ratioToNormal: strongest.ratioToNormal,
        source: 'block',
        changedArea: describeChangedArea(flaggedBlocks),
        changedBlocks: flaggedBlocks,
      });
    }
  }

  // Debounce spikes within 0.5s of each other (keep strongest peak)
  const suddenChanges: SuddenVisualChange[] = [];
  for (const entry of rawEvents) {
    const prev = suddenChanges[suddenChanges.length - 1];
    if (prev && entry.timestampSec - prev.timestampSec <= 0.5) {
      if (entry.changeScore > prev.changeScore) {
        suddenChanges[suddenChanges.length - 1] = entry;
      }
    } else {
      suddenChanges.push(entry);
    }
  }

  // Detect repeated or frozen frames (near-zero full-frame pixel and histogram difference)
  const frozenSegments: FrozenFrameSegment[] = [];
  const FROZEN_PIXEL_EPS = 0.004;
  const FROZEN_HIST_EPS = 0.004;
  let runStart: number | null = null;
  let runEnd = 0;
  let runCount = 0;
  let runPixelSum = 0;

  const flushFrozen = () => {
    if (runStart !== null && runCount >= 1) {
      frozenSegments.push({
        startSec: Number(runStart.toFixed(2)),
        endSec: Number(runEnd.toFixed(2)),
        durationSec: Number((runEnd - runStart).toFixed(2)),
        repeatedCount: runCount,
        pixelDiff: Number((runPixelSum / runCount).toFixed(4)),
      });
    }
    runStart = null;
    runCount = 0;
    runPixelSum = 0;
  };

  for (const d of diffs) {
    if (d.pixelDiff <= FROZEN_PIXEL_EPS && d.histDiff <= FROZEN_HIST_EPS) {
      if (runStart === null) {
        runStart = d.prevTimestampSec;
      }
      runEnd = d.timestampSec;
      runCount += 1;
      runPixelSum += d.pixelDiff;
    } else {
      flushFrozen();
    }
  }
  flushFrozen();

  return {
    stepSec,
    samplesChecked: frames.length,
    normalMotionMedian: Number(median.toFixed(3)),
    suddenThreshold: Number(suddenThreshold.toFixed(3)),
    suddenChanges,
    frozenSegments,
    truncated,
  };
}

export interface TransitionBlockInspection {
  timestampSec: number;
  prevTimestampSec: number;
  grid: Array<{
    row: number;
    col: number;
    jumpScore: number;
    prevStepScore: number;
    nextStepScore: number;
    followFromPre: number[];
    followFromPost: number[];
  }>;
}

/**
 * Inspects exact 4x4 block scores before and after a given timestamp transition.
 * Used by automated tests and diagnostics — no hardcoded timestamps.
 */
export function inspectTransitionBlocks(
  frames: SampledFrameInput[],
  targetTimestampSec: number
): TransitionBlockInspection | null {
  if (frames.length < 2) return null;
  let postIdx = -1;
  let bestDist = Infinity;
  for (let i = 1; i < frames.length; i++) {
    const d = Math.abs(frames[i].timestampSec - targetTimestampSec);
    if (d < bestDist) {
      bestDist = d;
      postIdx = i;
    }
  }
  if (postIdx < 1) return null;
  const preIdx = postIdx - 1;
  const width = frames[0].width;
  const height = frames[0].height;

  const histsFor = (idx: number) => {
    const out: Float32Array[] = [];
    for (let row = 0; row < GRID_ROWS; row++) {
      const y0 = Math.floor((row * height) / GRID_ROWS);
      const y1 = Math.floor(((row + 1) * height) / GRID_ROWS);
      for (let col = 0; col < GRID_COLS; col++) {
        const x0 = Math.floor((col * width) / GRID_COLS);
        const x1 = Math.floor(((col + 1) * width) / GRID_COLS);
        out.push(buildRegionHistogram(frames[idx].pixels, width, x0, y0, x1, y1));
      }
    }
    return out;
  };

  const needed = new Set<number>([preIdx, postIdx]);
  if (preIdx - 1 >= 0) needed.add(preIdx - 1);
  for (let s = 1; s <= 3 && postIdx + s < frames.length; s++) needed.add(postIdx + s);
  const histCache = new Map<number, Float32Array[]>();
  for (const idx of needed) histCache.set(idx, histsFor(idx));

  const grid: TransitionBlockInspection['grid'] = [];
  for (let row = 0; row < GRID_ROWS; row++) {
    const y0 = Math.floor((row * height) / GRID_ROWS);
    const y1 = Math.floor(((row + 1) * height) / GRID_ROWS);
    for (let col = 0; col < GRID_COLS; col++) {
      const x0 = Math.floor((col * width) / GRID_COLS);
      const x1 = Math.floor(((col + 1) * width) / GRID_COLS);
      const bIdx = row * GRID_COLS + col;
      const cmp = (a: number, b: number) =>
        compareRegion(
          frames[a].pixels,
          frames[b].pixels,
          (histCache.get(a) as Float32Array[])[bIdx],
          (histCache.get(b) as Float32Array[])[bIdx],
          width,
          x0,
          y0,
          x1,
          y1
        ).changeScore;

      const followFromPre: number[] = [];
      const followFromPost: number[] = [];
      for (let s = 1; s <= 3 && postIdx + s < frames.length; s++) {
        followFromPre.push(Number(cmp(preIdx, postIdx + s).toFixed(3)));
        followFromPost.push(Number(cmp(postIdx, postIdx + s).toFixed(3)));
      }
      grid.push({
        row,
        col,
        jumpScore: Number(cmp(preIdx, postIdx).toFixed(3)),
        prevStepScore: preIdx - 1 >= 0 ? Number(cmp(preIdx - 1, preIdx).toFixed(3)) : 0,
        nextStepScore: postIdx + 1 < frames.length ? Number(cmp(postIdx, postIdx + 1).toFixed(3)) : 0,
        followFromPre,
        followFromPost,
      });
    }
  }

  return {
    timestampSec: Number(frames[postIdx].timestampSec.toFixed(2)),
    prevTimestampSec: Number(frames[preIdx].timestampSec.toFixed(2)),
    grid,
  };
}

/**
 * Pure client-side (no AI) sudden visual change & frozen frame check.
 * Samples video frames every 0.25s, compares both full-frame and 4x4 block pixel + RGB/luminance
 * histogram differences, and flags changes far above each block's own median/MAD motion baseline.
 */
export async function runVideoChangeCheck(
  file: File,
  durationHintSec?: number
): Promise<VideoChangeCheckResult> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error('Timed out reading video for sudden-change check.'));
      }, 8000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error('Could not decode video for sudden-change check.'));
      };
    });

    const width = video.videoWidth;
    const height = video.videoHeight;
    const durationSec =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : durationHintSec && durationHintSec > 0
        ? durationHintSec
        : 0;

    if (!width || !height || durationSec < SAMPLE_STEP_SEC) {
      return {
        stepSec: SAMPLE_STEP_SEC,
        samplesChecked: 0,
        normalMotionMedian: 0,
        suddenThreshold: 0,
        suddenChanges: [],
        frozenSegments: [],
        truncated: false,
      };
    }

    const targetW = Math.min(ANALYSIS_WIDTH, width);
    const targetH = Math.max(1, Math.round((height / width) * targetW));
    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Canvas context unavailable for video change check.');
    }

    const rawCount = Math.floor((durationSec - 0.02) / SAMPLE_STEP_SEC) + 1;
    const truncated = rawCount > MAX_SAMPLES;
    const sampleCount = Math.min(MAX_SAMPLES, Math.max(2, rawCount));

    const sampledFrames: SampledFrameInput[] = [];
    for (let i = 0; i < sampleCount; i++) {
      const t = Math.min(durationSec - 0.02, i * SAMPLE_STEP_SEC);
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 900);
        video.onseeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
        try {
          video.currentTime = Math.max(0, t);
        } catch {
          window.clearTimeout(timer);
          resolve();
        }
      });

      ctx.drawImage(video, 0, 0, targetW, targetH);
      const imgData = ctx.getImageData(0, 0, targetW, targetH).data;
      sampledFrames.push({
        timestampSec: t,
        width: targetW,
        height: targetH,
        pixels: new Uint8ClampedArray(imgData),
      });
    }

    return analyzeFrameSequence(sampledFrames, SAMPLE_STEP_SEC, truncated);
  } finally {
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}
