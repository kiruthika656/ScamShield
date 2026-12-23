export type ClarityStrength = 'low' | 'medium' | 'high';

export interface AudioEnhancementOptions {
  strength: ClarityStrength;
  normalizeVolume: boolean;
}

export interface ClarityPresetParams {
  label: string;
  highpassHz: number;
  noiseReductionDb: number;
  overSubtraction: number;
  presenceBoostDb: number;
  presenceFreqHz: number;
  compressionRatio: number;
  targetLufs: number;
  peakCeilingDb: number;
}

export const CLARITY_PRESETS: Record<ClarityStrength, ClarityPresetParams> = {
  low: {
    label: 'Low',
    highpassHz: 80,
    noiseReductionDb: 6,
    overSubtraction: 1.15,
    presenceBoostDb: 1.5,
    presenceFreqHz: 3000,
    compressionRatio: 1.8,
    targetLufs: -16,
    peakCeilingDb: -1.5,
  },
  medium: {
    label: 'Medium',
    highpassHz: 80,
    noiseReductionDb: 12,
    overSubtraction: 1.55,
    presenceBoostDb: 3.0,
    presenceFreqHz: 3000,
    compressionRatio: 2.5,
    targetLufs: -16,
    peakCeilingDb: -1.5,
  },
  high: {
    label: 'High',
    highpassHz: 80,
    noiseReductionDb: 18,
    overSubtraction: 1.95,
    presenceBoostDb: 4.0,
    presenceFreqHz: 3000,
    compressionRatio: 3.2,
    targetLufs: -16,
    peakCeilingDb: -1.5,
  },
};

export interface EnhancedAudioResult {
  buffer: AudioBuffer;
  waveform: number[];
  peakDb: number;
  rmsDb: number;
  lufs: number | null;
  noiseReductionDb: number;
  gainAppliedDb: number;
  clippedSamples: number;
  wavBlob: Blob;
}

const PEAK_CEILING_LINEAR = Math.pow(10, -1.51 / 20); // Strictly below -1.5 dBFS (~0.8404)
const MAX_GAIN_DB = 24;
const MIN_GAIN_DB = -24;

// --- Minimal iterative Cooley-Tukey radix-2 FFT (zero dependencies) ---
function fftInPlace(re: Float32Array, im: Float32Array, inverse: boolean): void {
  const n = re.length;
  // Bit-reversal permutation
  let j = 0;
  for (let i = 1; i < n; i++) {
    let bit = n >> 1;
    while (j & bit) {
      j ^= bit;
      bit >>= 1;
    }
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }

  const sign = inverse ? 1 : -1;
  for (let size = 2; size <= n; size <<= 1) {
    const half = size >> 1;
    const angleStep = (sign * 2 * Math.PI) / size;
    const wStepRe = Math.cos(angleStep);
    const wStepIm = Math.sin(angleStep);

    for (let start = 0; start < n; start += size) {
      let wRe = 1;
      let wIm = 0;
      for (let k = 0; k < half; k++) {
        const evenIdx = start + k;
        const oddIdx = evenIdx + half;
        const tRe = wRe * re[oddIdx] - wIm * im[oddIdx];
        const tIm = wRe * im[oddIdx] + wIm * re[oddIdx];

        re[oddIdx] = re[evenIdx] - tRe;
        im[oddIdx] = im[evenIdx] - tIm;
        re[evenIdx] += tRe;
        im[evenIdx] += tIm;

        const nextWRe = wRe * wStepRe - wIm * wStepIm;
        wIm = wRe * wStepIm + wIm * wStepRe;
        wRe = nextWRe;
      }
    }
  }

  if (inverse) {
    const invN = 1 / n;
    for (let i = 0; i < n; i++) {
      re[i] *= invN;
      im[i] *= invN;
    }
  }
}

/**
 * STFT spectral noise reduction using a noise profile learned from the quietest frames.
 * Uses a sine window with 50% overlap (exact COLA reconstruction) and temporal + frequency
 * gain smoothing to avoid musical-noise artifacts.
 */
function applySpectralNoiseReduction(
  buffer: AudioBuffer,
  reductionDb: number,
  overSubtraction: number
): void {
  if (reductionDb <= 0) return;

  const fftSize = 1024;
  const hopSize = 512; // 50% overlap
  const halfBins = fftSize / 2 + 1;
  const length = buffer.length;
  if (length < fftSize) return;

  const win = new Float32Array(fftSize);
  for (let n = 0; n < fftSize; n++) {
    win[n] = Math.sin((Math.PI * (n + 0.5)) / fftSize);
  }

  const minGain = Math.pow(10, -reductionDb / 20); // ~0.251 for 12 dB
  const numFrames = Math.floor((length - fftSize) / hopSize) + 1;
  if (numFrames < 4) return;

  const re = new Float32Array(fftSize);
  const im = new Float32Array(fftSize);
  const mag = new Float32Array(halfBins);
  const noiseMag = new Float32Array(halfBins);
  const gain = new Float32Array(halfBins);
  const smoothGain = new Float32Array(halfBins);
  const prevGain = new Float32Array(halfBins);
  const winSum = new Float32Array(length);
  const out = new Float32Array(length);

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);

    // 1. Measure frame RMS energies to locate the quietest parts for the noise profile
    const frameRms = new Float32Array(numFrames);
    for (let f = 0; f < numFrames; f++) {
      const start = f * hopSize;
      let sumSq = 0;
      for (let n = 0; n < fftSize; n++) {
        const s = data[start + n];
        sumSq += s * s;
      }
      frameRms[f] = Math.sqrt(sumSq / fftSize);
    }

    const indices = Array.from({ length: numFrames }, (_, i) => i);
    indices.sort((a, b) => frameRms[a] - frameRms[b]);

    // Prefer non-silent quiet frames when available so pure leading silence doesn't zero the profile
    const nonZeroQuiet = indices.filter((i) => frameRms[i] > 1e-5);
    const pool = nonZeroQuiet.length >= 6 ? nonZeroQuiet : indices;
    const profileCount = Math.max(3, Math.min(pool.length, Math.floor(pool.length * 0.15)));

    noiseMag.fill(0);
    for (let p = 0; p < profileCount; p++) {
      const start = pool[p] * hopSize;
      for (let n = 0; n < fftSize; n++) {
        re[n] = data[start + n] * win[n];
        im[n] = 0;
      }
      fftInPlace(re, im, false);
      for (let k = 0; k < halfBins; k++) {
        noiseMag[k] += Math.hypot(re[k], im[k]);
      }
    }
    for (let k = 0; k < halfBins; k++) {
      noiseMag[k] /= profileCount;
    }

    // 2. Overlap-add spectral subtraction with temporal & frequency smoothing
    out.fill(0);
    winSum.fill(0);
    prevGain.fill(1);

    for (let f = 0; f < numFrames; f++) {
      const start = f * hopSize;
      for (let n = 0; n < fftSize; n++) {
        re[n] = data[start + n] * win[n];
        im[n] = 0;
      }
      fftInPlace(re, im, false);

      for (let k = 0; k < halfBins; k++) {
        const m = Math.hypot(re[k], im[k]);
        mag[k] = m;
        const nPow = noiseMag[k] * noiseMag[k];
        const mPow = m * m;
        const estSigPow = Math.max(0, mPow - overSubtraction * nPow);
        const rawG = m > 1e-8 ? Math.sqrt(estSigPow) / m : minGain;
        const clampedG = Math.max(minGain, Math.min(1, rawG));

        // Temporal smoothing (faster rise on speech onset, gentle fall on release)
        const alpha = clampedG > prevGain[k] ? 0.78 : 0.35;
        const tG = prevGain[k] * (1 - alpha) + clampedG * alpha;
        prevGain[k] = tG;
        gain[k] = tG;
      }

      // Light 3-bin frequency smoothing to reduce musical noise
      for (let k = 0; k < halfBins; k++) {
        const left = gain[Math.max(0, k - 1)];
        const mid = gain[k];
        const right = gain[Math.min(halfBins - 1, k + 1)];
        smoothGain[k] = 0.2 * left + 0.6 * mid + 0.2 * right;
      }

      re[0] *= smoothGain[0];
      im[0] *= smoothGain[0];
      re[fftSize / 2] *= smoothGain[halfBins - 1];
      im[fftSize / 2] *= smoothGain[halfBins - 1];
      for (let k = 1; k < fftSize / 2; k++) {
        const g = smoothGain[k];
        re[k] *= g;
        im[k] *= g;
        const mirror = fftSize - k;
        re[mirror] *= g;
        im[mirror] *= g;
      }

      fftInPlace(re, im, true);

      for (let n = 0; n < fftSize; n++) {
        const w = win[n];
        out[start + n] += re[n] * w;
        winSum[start + n] += w * w;
      }
    }

    for (let i = 0; i < length; i++) {
      if (winSum[i] > 1e-4) {
        data[i] = out[i] / winSum[i];
      }
    }
  }
}

/**
 * Measures approximate integrated loudness (LUFS) using ITU-R BS.1770 K-weighting
 * filters (pre-filter shelf + RLB high-pass) and dual-stage gating via OfflineAudioContext.
 */
async function measureIntegratedLufs(buffer: AudioBuffer): Promise<number | null> {
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtx || buffer.length === 0) return null;

  const sampleRate = buffer.sampleRate;
  const offline = new OfflineCtx(buffer.numberOfChannels, buffer.length, sampleRate);
  const src = offline.createBufferSource();
  src.buffer = buffer;

  // Stage 1: BS.1770 high-shelf pre-filter (+4 dB around 1682 Hz)
  const shelf = offline.createBiquadFilter();
  shelf.type = 'highshelf';
  shelf.frequency.value = 1681.97;
  shelf.gain.value = 4.0;

  // Stage 2: BS.1770 RLB high-pass filter (~38 Hz)
  const rlb = offline.createBiquadFilter();
  rlb.type = 'highpass';
  rlb.frequency.value = 38.14;
  rlb.Q.value = 0.5;

  src.connect(shelf);
  shelf.connect(rlb);
  rlb.connect(offline.destination);
  src.start(0);

  const kWeighted = await offline.startRendering();
  const numChannels = kWeighted.numberOfChannels;
  const length = kWeighted.length;
  const blockSize = Math.max(1, Math.floor(sampleRate * 0.4)); // 400 ms block
  const stepSize = Math.max(1, Math.floor(sampleRate * 0.1)); // 100 ms hop

  const blockEnergies: number[] = [];
  if (length < blockSize) {
    let sum = 0;
    for (let ch = 0; ch < numChannels; ch++) {
      const d = kWeighted.getChannelData(ch);
      let chSum = 0;
      for (let i = 0; i < length; i++) chSum += d[i] * d[i];
      sum += chSum / length;
    }
    if (sum > 1e-12) blockEnergies.push(sum);
  } else {
    for (let start = 0; start + blockSize <= length; start += stepSize) {
      let sum = 0;
      for (let ch = 0; ch < numChannels; ch++) {
        const d = kWeighted.getChannelData(ch);
        let chSum = 0;
        for (let i = start; i < start + blockSize; i++) chSum += d[i] * d[i];
        sum += chSum / blockSize;
      }
      blockEnergies.push(sum);
    }
  }

  if (blockEnergies.length === 0) return null;

  // Absolute gate at -70 LUFS
  const absThreshold = Math.pow(10, (-70 + 0.691) / 10);
  const absPassed = blockEnergies.filter((e) => e > absThreshold);
  if (absPassed.length === 0) return null;

  const absMean = absPassed.reduce((a, b) => a + b, 0) / absPassed.length;
  const relThreshold = absMean * Math.pow(10, -10 / 10); // -10 dB relative gate
  const relPassed = absPassed.filter((e) => e > relThreshold);
  const finalPool = relPassed.length > 0 ? relPassed : absPassed;
  const gatedMean = finalPool.reduce((a, b) => a + b, 0) / finalPool.length;
  if (gatedMean <= 1e-12) return null;

  return Number((-0.691 + 10 * Math.log10(gatedMean)).toFixed(1));
}

export function encodeAudioBufferToWav(buffer: AudioBuffer): Blob {
  const numChannels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2; // 16-bit PCM
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // Linear PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // Bits per sample
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channelData.push(buffer.getChannelData(ch));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let ch = 0; ch < numChannels; ch++) {
      const sample = Math.max(-1, Math.min(1, channelData[ch][i]));
      const int16 = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
      view.setInt16(offset, int16, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

function buildWaveform(buffer: AudioBuffer, bins = 120): number[] {
  const ch0 = buffer.getChannelData(0);
  const total = ch0.length;
  if (total === 0) return [];
  const block = Math.max(1, Math.floor(total / bins));
  const waveform: number[] = [];
  for (let b = 0; b < bins; b++) {
    const start = b * block;
    const end = Math.min(total, start + block);
    let maxAbs = 0;
    for (let i = start; i < end; i++) {
      const v = Math.abs(ch0[i]);
      if (v > maxAbs) maxAbs = v;
    }
    waveform.push(Math.min(1, maxAbs));
  }
  return waveform;
}

export async function renderEnhancedAudioBuffer(
  sourceBuffer: AudioBuffer,
  options: AudioEnhancementOptions
): Promise<EnhancedAudioResult> {
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;

  if (!OfflineCtx) {
    throw new Error('OfflineAudioContext is not supported in this browser.');
  }

  const preset = CLARITY_PRESETS[options.strength] ?? CLARITY_PRESETS.medium;

  // Stage 1: OfflineAudioContext filter chain (no 7500 Hz low-pass — keeps voice open and natural)
  const offlineCtx = new OfflineCtx(
    sourceBuffer.numberOfChannels,
    sourceBuffer.length,
    sourceBuffer.sampleRate
  );

  const src = offlineCtx.createBufferSource();
  src.buffer = sourceBuffer;

  const hp = offlineCtx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = preset.highpassHz; // 80 Hz
  hp.Q.value = 0.707;

  const presence = offlineCtx.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = preset.presenceFreqHz; // 3000 Hz
  presence.Q.value = 1.0;
  presence.gain.value = preset.presenceBoostDb; // +3 dB on Medium

  const comp = offlineCtx.createDynamicsCompressor();
  comp.threshold.value = -24;
  comp.knee.value = 12;
  comp.ratio.value = preset.compressionRatio; // 2.5 on Medium
  comp.attack.value = 0.01;
  comp.release.value = 0.16;

  src.connect(hp);
  hp.connect(presence);
  presence.connect(comp);
  comp.connect(offlineCtx.destination);
  src.start(0);

  // Real newly rendered buffer (sourceBuffer is never mutated)
  const enhancedBuffer = await offlineCtx.startRendering();

  // Stage 2: Spectral noise reduction using a noise profile learned from the quietest frames
  applySpectralNoiseReduction(
    enhancedBuffer,
    preset.noiseReductionDb,
    preset.overSubtraction
  );

  // Stage 3: Measure peak & integrated loudness (LUFS), normalize to ~-16 LUFS with peak < -1.5 dBFS
  const numChannels = enhancedBuffer.numberOfChannels;
  const length = enhancedBuffer.length;
  let prePeak = 0;
  for (let ch = 0; ch < numChannels; ch++) {
    const data = enhancedBuffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      const a = Math.abs(data[i]);
      if (a > prePeak) prePeak = a;
    }
  }

  let gain = 1;
  if (options.normalizeVolume && prePeak > 1e-4) {
    const currentLufs = await measureIntegratedLufs(enhancedBuffer);
    if (currentLufs !== null && Number.isFinite(currentLufs)) {
      const desiredDb = Math.max(
        MIN_GAIN_DB,
        Math.min(MAX_GAIN_DB, preset.targetLufs - currentLufs)
      );
      gain = Math.pow(10, desiredDb / 20);
    } else {
      gain = PEAK_CEILING_LINEAR / prePeak;
    }
  }

  // Strictly enforce peak below -1.5 dBFS (avoid clipping)
  if (prePeak > 0 && gain * prePeak > PEAK_CEILING_LINEAR) {
    gain = PEAK_CEILING_LINEAR / prePeak;
  }

  let peak = 0;
  let sumSq = 0;
  let clippedSamples = 0;
  for (let ch = 0; ch < numChannels; ch++) {
    const data = enhancedBuffer.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      let s = data[i] * gain;
      if (s > PEAK_CEILING_LINEAR) s = PEAK_CEILING_LINEAR;
      if (s < -PEAK_CEILING_LINEAR) s = -PEAK_CEILING_LINEAR;
      data[i] = s;

      const a = Math.abs(s);
      if (a >= 1.0) clippedSamples++;
      if (a > peak) peak = a;
      if (ch === 0) sumSq += s * s;
    }
  }

  const finalLufs = await measureIntegratedLufs(enhancedBuffer);
  const rms = Math.sqrt(sumSq / Math.max(1, length));
  const peakDb = peak > 0 ? Number((20 * Math.log10(peak)).toFixed(1)) : -96;
  const rmsDb = rms > 0 ? Number((20 * Math.log10(rms)).toFixed(1)) : -96;
  const gainAppliedDb = gain > 0 ? Number((20 * Math.log10(gain)).toFixed(1)) : 0;

  return {
    buffer: enhancedBuffer,
    waveform: buildWaveform(enhancedBuffer, 120),
    peakDb,
    rmsDb,
    lufs: finalLufs,
    noiseReductionDb: preset.noiseReductionDb,
    gainAppliedDb,
    clippedSamples,
    wavBlob: encodeAudioBufferToWav(enhancedBuffer),
  };
}
