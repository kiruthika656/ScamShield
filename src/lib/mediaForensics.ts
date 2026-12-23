export interface SampledVideoFrame {
  timestampSec: number;
  mimeType: string;
  dataUrl: string;
}

export async function extractVideoKeyframes(
  file: File,
  maxFrames = 6
): Promise<{
  frames: SampledVideoFrame[];
  durationSec: number;
  width: number;
  height: number;
}> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.preload = 'metadata';
  video.src = objectUrl;

  try {
    await new Promise<void>((resolve, reject) => {
      video.onloadedmetadata = () => resolve();
      video.onerror = () => reject(new Error('Could not decode this video format in your browser.'));
    });

    const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 1;
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 360;
    const targetW = Math.min(640, width);
    const targetH = Math.max(1, Math.round((height / width) * targetW));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable for frame extraction.');

    const frames: SampledVideoFrame[] = [];
    const count = Math.max(1, Math.min(maxFrames, durationSec < 2 ? 2 : maxFrames));

    for (let i = 0; i < count; i++) {
      const ratio = count === 1 ? 0.5 : i / (count - 1);
      const t = Math.min(Math.max(0.05, ratio * (durationSec - 0.1)), Math.max(0.05, durationSec - 0.05));
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 1200);
        video.onseeked = () => {
          window.clearTimeout(timer);
          resolve();
        };
        try {
          video.currentTime = t;
        } catch {
          window.clearTimeout(timer);
          resolve();
        }
      });
      ctx.drawImage(video, 0, 0, targetW, targetH);
      frames.push({
        timestampSec: t,
        mimeType: 'image/jpeg',
        dataUrl: canvas.toDataURL('image/jpeg', 0.78),
      });
    }

    return { frames, durationSec, width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export interface AudioAcousticStats {
  durationSec: number;
  sampleRate: number;
  channels: number;
  peakDb: number;
  rmsDb: number;
  silenceRatio: number;
}

export async function analyzeAudioBuffer(file: File): Promise<{
  stats: AudioAcousticStats;
  waveform: number[];
  spectrogramColumns: number[][];
}> {
  const arrayBuffer = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    const ch0 = decoded.getChannelData(0);
    const total = ch0.length;

    // Waveform downsampled to 120 bars
    const bins = 120;
    const block = Math.max(1, Math.floor(total / bins));
    const waveform: number[] = [];
    let peak = 0;
    let sumSq = 0;
    let silentCount = 0;

    for (let i = 0; i < total; i++) {
      const v = Math.abs(ch0[i]);
      if (v > peak) peak = v;
      sumSq += ch0[i] * ch0[i];
      if (v < 0.01) silentCount++;
    }

    for (let b = 0; b < bins; b++) {
      const start = b * block;
      const end = Math.min(total, start + block);
      let maxAbs = 0;
      for (let i = start; i < end; i++) {
        const v = Math.abs(ch0[i]);
        if (v > maxAbs) maxAbs = v;
      }
      waveform.push(maxAbs);
    }

    const rms = Math.sqrt(sumSq / Math.max(1, total));
    const peakDb = peak > 0 ? Number((20 * Math.log10(peak)).toFixed(1)) : -96;
    const rmsDb = rms > 0 ? Number((20 * Math.log10(rms)).toFixed(1)) : -96;

    // Lightweight DFT spectrogram matrix (48 time columns x 24 frequency bands)
    const cols = 48;
    const bands = 24;
    const winSize = 128;
    const spectrogramColumns: number[][] = [];
    for (let c = 0; c < cols; c++) {
      const start = Math.floor((c / cols) * Math.max(1, total - winSize));
      const energies: number[] = [];
      for (let k = 1; k <= bands; k++) {
        let re = 0;
        let im = 0;
        for (let n = 0; n < winSize; n++) {
          const sample = ch0[start + n] * (0.5 - 0.5 * Math.cos((2 * Math.PI * n) / (winSize - 1)));
          const angle = (2 * Math.PI * k * n) / winSize;
          re += sample * Math.cos(angle);
          im -= sample * Math.sin(angle);
        }
        const mag = Math.sqrt(re * re + im * im) / (winSize * 0.5);
        energies.push(Math.min(1, mag * 6));
      }
      spectrogramColumns.push(energies);
    }

    return {
      stats: {
        durationSec: Number(decoded.duration.toFixed(2)),
        sampleRate: decoded.sampleRate,
        channels: decoded.numberOfChannels,
        peakDb,
        rmsDb,
        silenceRatio: Number((silentCount / Math.max(1, total)).toFixed(2)),
      },
      waveform,
      spectrogramColumns,
    };
  } finally {
    await ctx.close().catch(() => {});
  }
}
