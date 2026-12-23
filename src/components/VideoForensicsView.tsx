import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Film,
  Info,
  Loader2,
  Play,
  RotateCcw,
  Sliders,
  Upload,
  CheckCircle2,
  GitCompare,
} from 'lucide-react';
import type { AnalysisRecord } from '../types';
import { extractVideoKeyframes, type SampledVideoFrame } from '../lib/mediaForensics';
import { createId, formatTimestamp, getRiskFromScore, sha256Hex } from '../lib/storage';
import { SUPPORTED_LANGUAGES } from '../data/seedData';
import { AnalysisResultView } from './AnalysisResultView';

interface VideoForensicsViewProps {
  defaultLanguage: string;
  onSaveAnalysis: (record: AnalysisRecord) => void;
  onToggleSave: (id: string) => void;
  onSubmitCommunityReport: (record: AnalysisRecord) => void;
  onOpenIncidentResponse: () => void;
}

const MAX_VIDEO_BYTES = 45 * 1024 * 1024;

export function VideoForensicsView({
  defaultLanguage,
  onSaveAnalysis,
  onToggleSave,
  onSubmitCommunityReport,
  onOpenIncidentResponse,
}: VideoForensicsViewProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const [draggingSplit, setDraggingSplit] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [sha256, setSha256] = useState<string>('');
  const [durationSec, setDurationSec] = useState<number>(0);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [frames, setFrames] = useState<SampledVideoFrame[]>([]);
  const [activeFrameIdx, setActiveFrameIdx] = useState<number>(0);
  const [extracting, setExtracting] = useState(false);

  const [contextNote, setContextNote] = useState('');
  const [language, setLanguage] = useState(defaultLanguage);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisRecord | null>(null);

  // Client-side visual enhancement & comparison state
  const [brightness, setBrightness] = useState(105);
  const [contrast, setContrast] = useState(112);
  const [saturate, setSaturate] = useState(104);
  const [blurNoise, setBlurNoise] = useState(0);
  const [showCropGuide, setShowCropGuide] = useState(false);
  const [splitPct, setSplitPct] = useState(50);

  // Optional reference source comparison
  const [refMeta, setRefMeta] = useState<{
    name: string;
    sizeBytes: number;
    durationSec: number;
    width: number;
    height: number;
    sha256: string;
  } | null>(null);
  const [refLoading, setRefLoading] = useState(false);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  useEffect(() => {
    if (!draggingSplit) return;
    const handleMove = (e: PointerEvent) => {
      const rect = splitContainerRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const pct = ((e.clientX - rect.left) / rect.width) * 100;
      setSplitPct(Math.max(5, Math.min(95, Math.round(pct))));
    };
    const handleUp = () => setDraggingSplit(false);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [draggingSplit]);

  const filterCss = useMemo(() => {
    const blurPart = blurNoise > 0 ? ` blur(${(blurNoise * 0.25).toFixed(2)}px)` : '';
    return `brightness(${brightness}%) contrast(${contrast}%) saturate(${saturate}%)${blurPart}`;
  }, [brightness, contrast, saturate, blurNoise]);

  const handleResetEnhancement = () => {
    setBrightness(100);
    setContrast(100);
    setSaturate(100);
    setBlurNoise(0);
    setShowCropGuide(false);
    setSplitPct(50);
  };

  const handleVideoFile = async (selected: File | undefined) => {
    if (!selected) return;
    setError(null);
    setResult(null);

    if (!selected.type.startsWith('video/')) {
      setError('Please upload a supported video file (MP4, MOV, or WebM).');
      return;
    }
    if (selected.size > MAX_VIDEO_BYTES) {
      setError('Please choose a video smaller than 45 MB for browser-side keyframe extraction.');
      return;
    }

    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const nextUrl = URL.createObjectURL(selected);
    setFile(selected);
    setVideoUrl(nextUrl);
    setFrames([]);
    setActiveFrameIdx(0);
    setExtracting(true);

    try {
      const [hash, extracted] = await Promise.all([
        selected.arrayBuffer().then((buf) => sha256Hex(buf)),
        extractVideoKeyframes(selected, 6),
      ]);
      setSha256(hash);
      setDurationSec(extracted.durationSec);
      setDimensions({ width: extracted.width, height: extracted.height });
      setFrames(extracted.frames);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to decode this video inside the browser.');
    } finally {
      setExtracting(false);
    }
  };

  const handleReferenceFile = async (selected: File | undefined) => {
    if (!selected) return;
    setRefLoading(true);
    try {
      const buf = await selected.arrayBuffer();
      const hash = await sha256Hex(buf);
      const url = URL.createObjectURL(selected);
      const tempVideo = document.createElement('video');
      tempVideo.preload = 'metadata';
      tempVideo.muted = true;
      tempVideo.src = url;
      let dur = 0;
      let w = 0;
      let h = 0;
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 2500);
        tempVideo.onloadedmetadata = () => {
          window.clearTimeout(timer);
          dur = Number.isFinite(tempVideo.duration) ? tempVideo.duration : 0;
          w = tempVideo.videoWidth || 0;
          h = tempVideo.videoHeight || 0;
          resolve();
        };
        tempVideo.onerror = () => {
          window.clearTimeout(timer);
          resolve();
        };
      });
      URL.revokeObjectURL(url);
      setRefMeta({
        name: selected.name,
        sizeBytes: selected.size,
        durationSec: dur,
        width: w,
        height: h,
        sha256: hash,
      });
    } catch {
      setError('Could not read the reference video file metadata.');
    } finally {
      setRefLoading(false);
    }
  };

  const handleSeek = (sec: number) => {
    if (videoRef.current) {
      videoRef.current.currentTime = Math.max(0, Math.min(durationSec || sec, sec));
      videoRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (frames.length > 0) {
      let bestIdx = 0;
      let bestDiff = Infinity;
      frames.forEach((f, idx) => {
        const d = Math.abs(f.timestampSec - sec);
        if (d < bestDiff) {
          bestDiff = d;
          bestIdx = idx;
        }
      });
      setActiveFrameIdx(bestIdx);
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || frames.length === 0) {
      setError('Upload a video and wait for keyframe extraction to finish first.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const response = await fetch('/api/analyze/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(45_000),
        body: JSON.stringify({
          frames: frames.map((f) => ({
            timestampSec: f.timestampSec,
            mimeType: f.mimeType,
            dataUrl: f.dataUrl,
          })),
          fileName: file.name,
          durationSec,
          width: dimensions?.width,
          height: dimensions?.height,
          sha256Prefix: sha256.slice(0, 16),
          contextNote: contextNote.trim(),
          language,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Video forensic analysis failed. Please try again.');
      }

      const riskScore = Number.isFinite(Number(data.riskScore)) ? Math.round(Number(data.riskScore)) : 50;
      const record: AnalysisRecord = {
        id: createId('vid'),
        inputType: 'video',
        inputLabel: file.name,
        inputPreview: `${dimensions ? `${dimensions.width}×${dimensions.height} · ` : ''}${formatTimestamp(durationSec)} · ${frames.length} sampled keyframes`,
        riskLevel: data.riskLevel || getRiskFromScore(riskScore),
        riskScore,
        confidence: typeof data.confidence === 'number' ? Math.round(data.confidence) : undefined,
        verdict: data.verdict,
        category: data.category || 'Deepfake video',
        summary: data.summary || 'Visual frame forensic review completed.',
        warningSigns: Array.isArray(data.warningSigns) ? data.warningSigns : [],
        forensicObservations: Array.isArray(data.forensicObservations) ? data.forensicObservations : [],
        suspiciousSegments: Array.isArray(data.suspiciousSegments) ? data.suspiciousSegments : [],
        recommendedActions: Array.isArray(data.recommendedActions) ? data.recommendedActions : [],
        confidenceNote:
          data.confidenceNote ||
          'Frame-sampled inspection highlights visual anomalies only and cannot definitively confirm or rule out synthetic manipulation.',
        evidenceProvenance: data.evidenceProvenance,
        eventId: data.eventId,
        decisionPath: data.decisionPath,
        latencyMs: data.latencyMs,
        cached: data.cached,
        analyzedAt: new Date().toISOString(),
        saved: false,
        sharedWithFamilyIds: [],
      };

      setResult(record);
      onSaveAnalysis(record);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'TimeoutError') {
        setError('Analysis timed out. Try a shorter clip or retry.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to analyze video.');
      }
    } finally {
      setLoading(false);
    }
  };

  const activeFrame = frames[activeFrameIdx];
  const hashMatches = refMeta && sha256 && refMeta.sha256 === sha256;

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-6 py-10 space-y-10">
      {/* Header */}
      <header className="space-y-2 max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#38BDF8]">
          Modules 3 &amp; 4 · Video Forensics Lab
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
          Deepfake &amp; Video Verification
        </h1>
        <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
          Upload a suspicious video clip to extract keyframes locally, inspect potential manipulation cues with separate risk and confidence scores, and run transparent client-side enhancement comparisons.
        </p>
      </header>

      {/* Upload & Extraction Panel */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleAnalyze}
          className="lg:col-span-5 bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-5"
        >
          <div className="space-y-2">
            <label
              htmlFor="video-file-input"
              className="flex flex-col items-center justify-center gap-2.5 px-4 py-8 rounded-xl border border-dashed border-slate-700 bg-[#060B14] hover:border-[#38BDF8]/60 hover:bg-[#101A2C]/60 transition-colors cursor-pointer text-center"
            >
              <Upload className="w-6 h-6 text-[#38BDF8]" aria-hidden="true" />
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-white">
                  {file ? file.name : 'Drop or choose a video clip'}
                </p>
                <p className="text-xs text-slate-400">
                  MP4, MOV, or WebM · up to 45 MB · processed in-browser
                </p>
              </div>
              <input
                id="video-file-input"
                type="file"
                accept="video/mp4,video/quicktime,video/webm,video/*"
                className="sr-only"
                onChange={(e) => handleVideoFile(e.target.files?.[0])}
              />
            </label>
          </div>

          {file && (
            <div className="grid grid-cols-2 gap-3 text-xs border-y border-slate-800/80 py-3">
              <div>
                <p className="text-slate-400">Resolution</p>
                <p className="font-mono tabular-nums text-slate-100 mt-0.5">
                  {dimensions ? `${dimensions.width} × ${dimensions.height}` : 'Reading…'}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Duration</p>
                <p className="font-mono tabular-nums text-slate-100 mt-0.5">
                  {durationSec > 0 ? formatTimestamp(durationSec) : 'Reading…'}
                </p>
              </div>
              <div className="col-span-2">
                <p className="text-slate-400">SHA-256 integrity hash</p>
                <p className="font-mono text-[11px] text-slate-300 truncate mt-0.5">
                  {sha256 || 'Computing…'}
                </p>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="video-context" className="text-xs font-semibold text-slate-200 block">
              Context (optional)
            </label>
            <textarea
              id="video-context"
              rows={2}
              value={contextNote}
              onChange={(e) => setContextNote(e.target.value)}
              placeholder="Where did you receive this clip? e.g., WhatsApp crypto endorsement, CEO call snippet…"
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="video-lang" className="text-xs font-semibold text-slate-200 block">
              Report language
            </label>
            <select
              id="video-lang"
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-sm text-white focus:outline-none focus:border-[#3B82F6]"
            >
              {SUPPORTED_LANGUAGES.map((lang) => (
                <option key={lang} value={lang}>
                  {lang}
                </option>
              ))}
            </select>
          </div>

          {error && (
            <div role="alert" className="flex items-start gap-2 p-3 rounded-lg bg-[#2A0E14] border border-[#F87171]/35 text-xs text-[#FCA5A5]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={loading || extracting || frames.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] disabled:bg-slate-800 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Analyzing {frames.length} keyframes…</span>
              </>
            ) : extracting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Extracting keyframes locally…</span>
              </>
            ) : (
              <>
                <Film className="w-4 h-4" aria-hidden="true" />
                <span>Analyze video authenticity</span>
              </>
            )}
          </button>

          <p className="text-[11px] text-slate-400 leading-relaxed flex items-start gap-2">
            <Info className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Up to 6 keyframes are extracted in your browser and sent for visual inspection. The raw video file never leaves your device.
            </span>
          </p>
        </form>

        {/* Video Preview & Sampled Keyframe Strip */}
        <div className="lg:col-span-7 bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-white">Preview &amp; sampled keyframes</h2>
            {frames.length > 0 && (
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {frames.length} frames sampled
              </span>
            )}
          </div>

          {videoUrl ? (
            <video
              ref={videoRef}
              src={videoUrl}
              controls
              className="w-full max-h-[320px] rounded-xl bg-black border border-slate-800"
            />
          ) : (
            <div className="aspect-video rounded-xl bg-[#060B14] border border-slate-800 flex flex-col items-center justify-center gap-2 text-slate-500 p-6 text-center">
              <Play className="w-8 h-8 text-slate-600" aria-hidden="true" />
              <p className="text-sm text-slate-400">Select a clip to preview frames and run forensic inspection</p>
            </div>
          )}

          {frames.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-slate-400">Click any sampled keyframe to jump to that moment and inspect it in the comparison studio below.</p>
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
                {frames.map((frame, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setActiveFrameIdx(idx);
                      if (videoRef.current) videoRef.current.currentTime = frame.timestampSec;
                    }}
                    className={`group rounded-lg overflow-hidden border text-left transition-colors cursor-pointer ${
                      activeFrameIdx === idx ? 'border-[#38BDF8]' : 'border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <img
                      src={frame.dataUrl}
                      alt={`Keyframe at ${formatTimestamp(frame.timestampSec)}`}
                      className="w-full aspect-video object-cover bg-black"
                    />
                    <span className="block px-1.5 py-1 text-[10px] font-mono tabular-nums text-slate-300 bg-[#060B14]">
                      {formatTimestamp(frame.timestampSec)}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Neon Suspicious Segment Timeline Scrubber & Keyframe Highlights */}
      {result && (
        <section className="space-y-5">
          <div className="neon-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-white">Timeline anomaly scrubber</span>
              <span className="text-rose-300 font-medium">
                {result.suspiciousSegments?.length || 0} flagged segment{(result.suspiciousSegments?.length || 0) === 1 ? '' : 's'}
              </span>
            </div>

            <div className="relative h-14 rounded-xl bg-[#040B1D] border border-cyan-500/20 overflow-hidden flex items-center px-2 gap-[3px]">
              {/* Stylized evenly-spaced frame density bars (derived from frame count & duration) */}
              {Array.from({ length: 48 }).map((_, i) => {
                const segRatio = i / 47;
                const segTime = segRatio * (durationSec || 10);
                const flagged = result.suspiciousSegments?.some(
                  (s) => Math.abs(s.timestampSec - segTime) <= Math.max(1, (durationSec || 10) * 0.08)
                );
                const barH = 18 + ((i * 19 + 11) % 30);
                return (
                  <button
                    key={i}
                    type="button"
                    aria-label={`Jump to ${formatTimestamp(segTime)}`}
                    onClick={() => handleSeek(segTime)}
                    className={`flex-1 rounded-full transition-colors cursor-pointer ${
                      flagged
                        ? 'bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.75)]'
                        : 'bg-cyan-400/35 hover:bg-cyan-300/70'
                    }`}
                    style={{ height: `${barH}px` }}
                  />
                );
              })}
            </div>

            {/* Keyframe-Paired Analysis Highlights */}
            {result.suspiciousSegments && result.suspiciousSegments.length > 0 && frames.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
                {result.suspiciousSegments.slice(0, 3).map((seg, i) => {
                  const nearest = frames.reduce((best, curr) =>
                    Math.abs(curr.timestampSec - seg.timestampSec) < Math.abs(best.timestampSec - seg.timestampSec)
                      ? curr
                      : best
                  );
                  return (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleSeek(seg.timestampSec)}
                      className="text-left flex items-center gap-3 p-2.5 rounded-xl bg-[#040B1D] border border-slate-800 hover:border-rose-400/50 transition-colors cursor-pointer"
                    >
                      <img
                        src={nearest.dataUrl}
                        alt={`Highlight at ${formatTimestamp(seg.timestampSec)}`}
                        className="w-16 h-12 rounded-lg object-cover bg-black shrink-0 border border-white/10"
                      />
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-semibold text-white truncate">{seg.label}</p>
                        <p className="font-mono text-[10px] text-rose-300 tabular-nums">
                          {formatTimestamp(seg.timestampSec)} · {seg.severity} concern
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <AnalysisResultView
            record={result}
            onToggleSave={onToggleSave}
            onSubmitCommunityReport={onSubmitCommunityReport}
            onOpenIncidentResponse={onOpenIncidentResponse}
            onSeekToTimestamp={handleSeek}
          />
        </section>
      )}

      {/* Module 4: Transparent Video Enhancement & Before/After Studio */}
      <section className="bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#38BDF8]">
              <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Module 4 · Client-Side Enhancement &amp; Comparison Studio</span>
            </div>
            <h2 className="text-lg font-semibold text-white">Before / After frame inspection</h2>
          </div>
          <button
            type="button"
            onClick={handleResetEnhancement}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 border border-slate-700 bg-[#060B14] hover:bg-[#101A2C] rounded-lg cursor-pointer self-start"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset filters</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Interactive Split Comparison Canvas */}
          <div className="lg:col-span-7 space-y-3">
            {activeFrame ? (
              <div
                ref={splitContainerRef}
                onPointerDown={() => setDraggingSplit(true)}
                className="relative aspect-video rounded-xl overflow-hidden bg-black border border-slate-800 select-none cursor-ew-resize"
              >
                {/* Enhanced (Full Background Layer) */}
                <img
                  src={activeFrame.dataUrl}
                  alt="Enhanced keyframe preview"
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                  style={{ filter: filterCss }}
                />

                {/* Original (Clipped Left Layer) */}
                <div
                  className="absolute inset-0 overflow-hidden pointer-events-none"
                  style={{ width: `${splitPct}%` }}
                >
                  <img
                    src={activeFrame.dataUrl}
                    alt="Original keyframe"
                    className="w-full h-full object-contain max-w-none"
                    style={{
                      width: splitContainerRef.current?.clientWidth || '100%',
                    }}
                  />
                </div>

                {/* Crop Guide Overlay */}
                {showCropGuide && (
                  <div className="absolute inset-[6%] border border-dashed border-[#38BDF8]/80 pointer-events-none" />
                )}

                {/* Draggable Vertical Divider */}
                <div
                  className="absolute inset-y-0 w-0.5 bg-[#38BDF8] pointer-events-none"
                  style={{ left: `${splitPct}%` }}
                >
                  <div className="w-6 h-6 -ml-3 rounded-full bg-[#060B14] border-2 border-[#38BDF8] absolute top-1/2 -translate-y-1/2 flex items-center justify-center text-[9px] font-bold text-[#38BDF8]">
                    ↔
                  </div>
                </div>

                <span className="absolute top-3 left-3 px-2 py-0.5 text-[10px] font-semibold bg-black/70 text-slate-200 rounded">
                  Original
                </span>
                <span className="absolute top-3 right-3 px-2 py-0.5 text-[10px] font-semibold bg-[#0B1220]/85 text-[#38BDF8] rounded">
                  Client-enhanced
                </span>
              </div>
            ) : (
              <div className="aspect-video rounded-xl bg-[#060B14] border border-slate-800 flex items-center justify-center text-sm text-slate-500 p-6 text-center">
                Upload a video above to unlock the draggable Before / After frame comparator.
              </div>
            )}

            <p className="text-xs text-slate-400 leading-relaxed">
              <strong className="text-slate-200">Transparency note:</strong> Adjusting brightness, contrast, or smoothing performs local viewing enhancement only—it does not recover hidden details or reconstruct the original unaltered recording.
            </p>
          </div>

          {/* Filter Sliders + Original Source Hash Comparison */}
          <div className="lg:col-span-5 space-y-5">
            <div className="space-y-4">
              {[
                { label: 'Brightness', value: brightness, min: 60, max: 160, unit: '%', setter: setBrightness },
                { label: 'Contrast / clarity', value: contrast, min: 60, max: 180, unit: '%', setter: setContrast },
                { label: 'Saturation', value: saturate, min: 0, max: 160, unit: '%', setter: setSaturate },
                { label: 'Noise softening', value: blurNoise, min: 0, max: 8, unit: 'px', setter: setBlurNoise },
              ].map((ctrl) => (
                <div key={ctrl.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-300">{ctrl.label}</span>
                    <span className="font-mono tabular-nums text-[#38BDF8]">
                      {ctrl.value}
                      {ctrl.unit}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={ctrl.min}
                    max={ctrl.max}
                    value={ctrl.value}
                    onChange={(e) => ctrl.setter(Number(e.target.value))}
                    className="w-full accent-[#3B82F6]"
                  />
                </div>
              ))}

              <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={showCropGuide}
                  onChange={(e) => setShowCropGuide(e.target.checked)}
                  className="rounded border-slate-700 accent-[#3B82F6]"
                />
                <span>Show stabilization margin guide (6% safe crop)</span>
              </label>
            </div>

            {/* Optional Reference Source Comparison */}
            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-white">
                <GitCompare className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
                <span>Compare against reference original</span>
              </div>
              <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-[#060B14] border border-slate-700 hover:bg-[#101A2C] rounded-lg cursor-pointer">
                {refLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                <span>{refMeta ? 'Replace reference clip' : 'Upload reference video'}</span>
                <input
                  type="file"
                  accept="video/*"
                  className="sr-only"
                  onChange={(e) => handleReferenceFile(e.target.files?.[0])}
                />
              </label>

              {refMeta && (
                <div className="p-3.5 rounded-xl bg-[#060B14] border border-slate-800 space-y-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold">
                    {hashMatches ? (
                      <>
                        <CheckCircle2 className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
                        <span className="text-[#6EE7B7]">Exact SHA-256 byte match</span>
                      </>
                    ) : (
                      <>
                        <AlertCircle className="w-4 h-4 text-[#FDE68A]" aria-hidden="true" />
                        <span className="text-[#FDE68A]">Different file hash (re-encoded or altered)</span>
                      </>
                    )}
                  </div>
                  <p className="text-slate-400">
                    Reference: {refMeta.width}×{refMeta.height} · {formatTimestamp(refMeta.durationSec)} · {(refMeta.sizeBytes / 1024 / 1024).toFixed(2)} MB
                  </p>
                  <p className="font-mono text-[11px] text-slate-500 truncate">
                    Ref SHA-256: {refMeta.sha256}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
