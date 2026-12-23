export interface SampledVideoFrame {
  timestampSec: number;
  mimeType: string;
  dataUrl: string;
}

export const MAX_MEDIA_BYTES = 45 * 1024 * 1024;

const ALLOWED_IMAGE_MIME = new Set(['image/jpeg', 'image/png', 'image/webp']);
const ALLOWED_VIDEO_MIME = new Set(['video/mp4', 'video/quicktime', 'video/webm']);
const ALLOWED_IMAGE_EXT = /\.(jpe?g|png|webp)$/i;
const ALLOWED_VIDEO_EXT = /\.(mp4|mov|webm)$/i;

export type ValidatedMediaKind = 'image' | 'video';

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function validateMediaFile(
  file: File
): { ok: true; kind: ValidatedMediaKind } | { ok: false; error: string } {
  if (file.size === 0) {
    return {
      ok: false,
      error: `"${file.name}" is empty (0 bytes) or damaged. Please choose a valid image or video file.`,
    };
  }

  const mime = (file.type || '').toLowerCase();
  const isImage = ALLOWED_IMAGE_MIME.has(mime) || (!mime && ALLOWED_IMAGE_EXT.test(file.name)) || (mime.startsWith('image/') && ALLOWED_IMAGE_EXT.test(file.name) && ALLOWED_IMAGE_MIME.has(mime));
  const isVideo = ALLOWED_VIDEO_MIME.has(mime) || (!mime && ALLOWED_VIDEO_EXT.test(file.name));

  // Explicitly reject disallowed types even if extension looks similar (e.g. gif/svg/avi/mkv)
  const validByMime = ALLOWED_IMAGE_MIME.has(mime) || ALLOWED_VIDEO_MIME.has(mime);
  const validByExtOnly = !mime && (ALLOWED_IMAGE_EXT.test(file.name) || ALLOWED_VIDEO_EXT.test(file.name));

  if (!validByMime && !validByExtOnly) {
    return {
      ok: false,
      error: `Unsupported file type ("${file.name}"). Accepted formats: JPG, PNG, WEBP, MP4, MOV, and WEBM.`,
    };
  }

  // Catch mismatched extension vs MIME (e.g., GIF renamed or wrong format)
  if (mime && !validByMime) {
    return {
      ok: false,
      error: `Unsupported file type (${mime}). Accepted formats: JPG, PNG, WEBP, MP4, MOV, and WEBM.`,
    };
  }

  if (file.size > MAX_MEDIA_BYTES) {
    return {
      ok: false,
      error: `"${file.name}" is ${formatFileSize(file.size)}, which exceeds the 45 MB limit. Please upload a smaller file.`,
    };
  }

  const kind: ValidatedMediaKind = isImage || ALLOWED_IMAGE_MIME.has(mime) ? 'image' : isVideo || ALLOWED_VIDEO_MIME.has(mime) ? 'video' : 'video';
  return { ok: true, kind };
}

export async function decodeImageForInspection(file: File): Promise<{
  frame: SampledVideoFrame;
  width: number;
  height: number;
}> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = window.setTimeout(() => {
        reject(new Error(`Timed out while reading "${file.name}". The image may be damaged.`));
      }, 8000);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error(`"${file.name}" appears to be damaged or unreadable as an image.`));
      };
      el.src = objectUrl;
    });

    const width = img.naturalWidth;
    const height = img.naturalHeight;
    if (!width || !height) {
      throw new Error(`"${file.name}" contains no readable image dimensions and may be damaged.`);
    }

    const maxEdge = 1280;
    const scale = Math.min(1, maxEdge / Math.max(width, height));
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable to inspect this image.');
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const outMime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const dataUrl = outMime === 'image/png' ? canvas.toDataURL('image/png') : canvas.toDataURL('image/jpeg', 0.88);

    return {
      frame: {
        timestampSec: 0,
        mimeType: outMime,
        dataUrl,
      },
      width,
      height,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export const MAX_VIDEO_FRAMES = 12;
export const MAX_FACE_CROPS = 6;

export type FaceDetectionStatus = 'detected' | 'none_detected' | 'unsupported';

interface BrowserDetectedFace {
  boundingBox: {
    x: number;
    y: number;
    width: number;
    height: number;
  };
}

interface BrowserFaceDetector {
  detect(source: CanvasImageSource): Promise<BrowserDetectedFace[]>;
}

type FaceDetectorCtor = new (options?: {
  fastMode?: boolean;
  maxDetectedFaces?: number;
}) => BrowserFaceDetector;

function pickEvenlySpaced<T>(items: T[], maxCount: number): T[] {
  if (items.length <= maxCount) return items;
  if (maxCount <= 1) return [items[Math.floor(items.length / 2)]];
  const out: T[] = [];
  for (let i = 0; i < maxCount; i++) {
    const idx = Math.round((i / (maxCount - 1)) * (items.length - 1));
    out.push(items[idx]);
  }
  return out;
}

export async function extractVideoKeyframes(
  file: File,
  maxFrames = MAX_VIDEO_FRAMES
): Promise<{
  frames: SampledVideoFrame[];
  faceCrops: SampledVideoFrame[];
  faceDetectionStatus: FaceDetectionStatus;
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
      const timer = window.setTimeout(() => {
        reject(new Error(`Timed out reading "${file.name}". The video may be damaged or use an unsupported codec.`));
      }, 8000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timer);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timer);
        reject(new Error(`Could not decode "${file.name}". The file may be damaged or use an unsupported codec.`));
      };
    });

    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) {
      throw new Error(`"${file.name}" has no readable video track (may be audio-only or damaged).`);
    }

    const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
    if (durationSec <= 0) {
      throw new Error(`"${file.name}" has an invalid duration and appears to be damaged.`);
    }

    // Keep 12 frames compact (max 480 px wide) so total base64 stays well within server JSON and API limits
    const targetW = Math.min(480, width);
    const targetH = Math.max(1, Math.round((height / width) * targetW));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas context unavailable for frame extraction.');

    // Real face detection via browser FaceDetector API when available (never fake crops)
    const DetectorCtor = (window as unknown as { FaceDetector?: FaceDetectorCtor }).FaceDetector;
    let faceDetector: BrowserFaceDetector | null = null;
    if (typeof DetectorCtor === 'function') {
      try {
        faceDetector = new DetectorCtor({ fastMode: true, maxDetectedFaces: 1 });
      } catch {
        faceDetector = null;
      }
    }

    // Dedicated canvas for close-up face crops (max 256px edge, padded to capture edges/eyes/teeth/lighting)
    const cropCanvas = document.createElement('canvas');
    const cropCtx = cropCanvas.getContext('2d');

    const frames: SampledVideoFrame[] = [];
    const candidateFaceCrops: SampledVideoFrame[] = [];
    const count = durationSec < 0.8 ? Math.max(2, Math.min(maxFrames, 6)) : Math.max(1, maxFrames);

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
        dataUrl: canvas.toDataURL('image/jpeg', 0.7),
      });

      if (faceDetector && cropCtx) {
        try {
          const faces = await faceDetector.detect(canvas);
          const best = faces
            .filter((f) => f.boundingBox.width >= 28 && f.boundingBox.height >= 28)
            .sort((a, b) => b.boundingBox.width * b.boundingBox.height - a.boundingBox.width * a.boundingBox.height)[0];

          if (best) {
            const box = best.boundingBox;
            const padX = box.width * 0.28;
            const padY = box.height * 0.28;
            const sx = Math.max(0, Math.floor(box.x - padX));
            const sy = Math.max(0, Math.floor(box.y - padY));
            const sw = Math.min(targetW - sx, Math.ceil(box.width + padX * 2));
            const sh = Math.min(targetH - sy, Math.ceil(box.height + padY * 2));
            if (sw > 24 && sh > 24) {
              const cropScale = Math.min(1, 256 / Math.max(sw, sh));
              const cw = Math.max(1, Math.round(sw * cropScale));
              const ch = Math.max(1, Math.round(sh * cropScale));
              cropCanvas.width = cw;
              cropCanvas.height = ch;
              cropCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, cw, ch);
              candidateFaceCrops.push({
                timestampSec: t,
                mimeType: 'image/jpeg',
                dataUrl: cropCanvas.toDataURL('image/jpeg', 0.78),
              });
            }
          }
        } catch {
          // Detector unavailable at runtime for this frame; skip cleanly without faking a crop
        }
      }
    }

    const faceCrops = pickEvenlySpaced(candidateFaceCrops, MAX_FACE_CROPS);
    const faceDetectionStatus: FaceDetectionStatus = !faceDetector
      ? 'unsupported'
      : faceCrops.length > 0
      ? 'detected'
      : 'none_detected';

    return {
      frames,
      faceCrops,
      faceDetectionStatus,
      durationSec,
      width,
      height,
    };
  } finally {
    video.removeAttribute('src');
    video.load();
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
