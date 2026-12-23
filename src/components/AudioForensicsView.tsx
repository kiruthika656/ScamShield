import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  AudioWaveform,
  CheckCircle2,
  Download,
  GitCompare,
  Info,
  Loader2,
  Pause,
  Play,
  Sliders,
  Upload,
} from 'lucide-react';
import type { AnalysisRecord } from '../types';
import { analyzeAudioBuffer, type AudioAcousticStats } from '../lib/mediaForensics';
import {
  CLARITY_PRESETS,
  renderEnhancedAudioBuffer,
  type ClarityStrength,
  type EnhancedAudioResult,
} from '../lib/audioEnhancement';
import { createId, formatTimestamp, getRiskFromScore, sha256Hex } from '../lib/storage';
import { SUPPORTED_LANGUAGES } from '../data/seedData';
import { AnalysisResultView } from './AnalysisResultView';

interface AudioForensicsViewProps {
  defaultLanguage: string;
  onSaveAnalysis: (record: AnalysisRecord) => void;
  onToggleSave: (id: string) => void;
  onSubmitCommunityReport: (record: AnalysisRecord) => void;
  onOpenIncidentResponse: () => void;
}

const MAX_AUDIO_BYTES = 6 * 1024 * 1024;

export function AudioForensicsView({
  defaultLanguage,
  onSaveAnalysis,
  onToggleSave,
  onSubmitCommunityReport,
  onOpenIncidentResponse,
}: AudioForensicsViewProps) {
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const enhancedWaveformCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const spectrogramCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const decodedBufferRef = useRef<AudioBuffer | null>(null);
  const enhancedBufferRef = useRef<AudioBuffer | null>(null);
  const renderIdRef = useRef(0);

  const [file, setFile] = useState<File | null>(null);
  const [sha256, setSha256] = useState('');
  const [stats, setStats] = useState<AudioAcousticStats | null>(null);
  const [waveform, setWaveform] = useState<number[]>([]);
  const [spectrogram, setSpectrogram] = useState<number[][]>([]);
  const [decoding, setDecoding] = useState(false);

  const [playingMode, setPlayingMode] = useState<'none' | 'original' | 'enhanced'>('none');
  const [clarityStrength, setClarityStrength] = useState<ClarityStrength>('medium');
  const [normalizeVolume, setNormalizeVolume] = useState(true);
  const [enhancedResult, setEnhancedResult] = useState<EnhancedAudioResult | null>(null);
  const [renderingEnhanced, setRenderingEnhanced] = useState(false);
  const [enhanceError, setEnhanceError] = useState<string | null>(null);
  const [sourceBufferVersion, setSourceBufferVersion] = useState(0);

  const [contextNote, setContextNote] = useState('');
  const [language, setLanguage] = useState(defaultLanguage);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisRecord | null>(null);

  const [refMeta, setRefMeta] = useState<{
    name: string;
    durationSec: number;
    sha256: string;
  } | null>(null);

  const stopPlayback = () => {
    try {
      sourceNodeRef.current?.stop();
    } catch {
      // Already stopped
    }
    sourceNodeRef.current = null;
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setPlayingMode('none');
  };

  useEffect(() => {
    return () => stopPlayback();
  }, []);

  // Draw waveform canvas
  useEffect(() => {
    const canvas = waveformCanvasRef.current;
    if (!canvas || waveform.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#060B14';
    ctx.fillRect(0, 0, w, h);

    // Subtle center baseline
    ctx.strokeStyle = 'rgba(148,163,184,0.22)';
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const barW = w / waveform.length;
    waveform.forEach((amp, i) => {
      const barH = Math.max(2, amp * (h - 16));
      const x = i * barW;
      const y = (h - barH) / 2;
      ctx.fillStyle = '#38BDF8';
      ctx.fillRect(x + 1, y, Math.max(1.5, barW - 2), barH);
    });

    // Mark suspicious segments if present
    if (result?.suspiciousSegments && stats?.durationSec) {
      result.suspiciousSegments.forEach((seg) => {
        const ratio = Math.max(0, Math.min(1, seg.timestampSec / Math.max(0.1, stats.durationSec)));
        const x = ratio * w;
        ctx.strokeStyle = seg.severity === 'high' ? '#F87171' : '#F59E0B';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      });
    }
  }, [waveform, result, stats]);

  // Draw enhanced waveform canvas (rendered from real OfflineAudioContext buffer)
  useEffect(() => {
    const canvas = enhancedWaveformCanvasRef.current;
    const enhancedBars = enhancedResult?.waveform || [];
    if (!canvas || enhancedBars.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#060B14';
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = 'rgba(148,163,184,0.22)';
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const barW = w / enhancedBars.length;
    enhancedBars.forEach((amp, i) => {
      const barH = Math.max(2, amp * (h - 16));
      const x = i * barW;
      const y = (h - barH) / 2;
      ctx.fillStyle = '#22D3EE';
      ctx.fillRect(x + 1, y, Math.max(1.5, barW - 2), barH);
    });
  }, [enhancedResult]);

  // Re-render enhanced audio via OfflineAudioContext whenever controls or source file change
  useEffect(() => {
    const sourceBuffer = decodedBufferRef.current;
    if (!sourceBuffer || !stats) {
      enhancedBufferRef.current = null;
      setEnhancedResult(null);
      setEnhanceError(null);
      return;
    }

    const thisRenderId = ++renderIdRef.current;
    setRenderingEnhanced(true);
    setEnhanceError(null);

    const timer = window.setTimeout(() => {
      renderEnhancedAudioBuffer(sourceBuffer, {
        strength: clarityStrength,
        normalizeVolume,
      })
        .then((rendered) => {
          if (renderIdRef.current !== thisRenderId) return;
          enhancedBufferRef.current = rendered.buffer;
          setEnhancedResult(rendered);
        })
        .catch((err) => {
          if (renderIdRef.current !== thisRenderId) return;
          enhancedBufferRef.current = null;
          setEnhancedResult(null);
          setEnhanceError(
            err instanceof Error ? err.message : 'Unable to render enhanced audio buffer.'
          );
        })
        .finally(() => {
          if (renderIdRef.current === thisRenderId) {
            setRenderingEnhanced(false);
          }
        });
    }, 120);

    return () => {
      window.clearTimeout(timer);
    };
  }, [sourceBufferVersion, clarityStrength, normalizeVolume]);

  // Draw DFT spectrogram heatmap
  useEffect(() => {
    const canvas = spectrogramCanvasRef.current;
    if (!canvas || spectrogram.length === 0) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.fillStyle = '#060B14';
    ctx.fillRect(0, 0, w, h);

    const cols = spectrogram.length;
    const bands = spectrogram[0]?.length || 1;
    const cellW = w / cols;
    const cellH = h / bands;

    for (let c = 0; c < cols; c++) {
      for (let b = 0; b < bands; b++) {
        const e = Math.max(0, Math.min(1, spectrogram[c][b]));
        const r = Math.round(e > 0.55 ? 255 * ((e - 0.55) / 0.45) : 14 + e * 60);
        const g = Math.round(e > 0.3 ? 130 + 115 * e : 35 + e * 180);
        const bl = Math.round(80 + 175 * (1 - e * 0.4));
        ctx.fillStyle = `rgb(${r},${g},${bl})`;
        ctx.fillRect(c * cellW, h - (b + 1) * cellH, cellW + 0.5, cellH + 0.5);
      }
    }
  }, [spectrogram]);

  const handleAudioFile = async (selected: File | undefined) => {
    if (!selected) return;
    stopPlayback();
    setError(null);
    setResult(null);

    if (!selected.type.startsWith('audio/') && !/\.(mp3|wav|m4a|aac|ogg|webm)$/i.test(selected.name)) {
      setError('Please upload a valid audio file (MP3, WAV, M4A, AAC, OGG, or WebM).');
      return;
    }
    if (selected.size > MAX_AUDIO_BYTES) {
      setError('Audio clips must be 6 MB or smaller for live analysis.');
      return;
    }

    setFile(selected);
    setDecoding(true);

    try {
      const arrayBuf = await selected.arrayBuffer();
      const [hash, analysis] = await Promise.all([
        sha256Hex(arrayBuf),
        analyzeAudioBuffer(selected),
      ]);
      setSha256(hash);
      setStats(analysis.stats);
      setWaveform(analysis.waveform);
      setSpectrogram(analysis.spectrogramColumns);

      // Decode reusable buffer for Web Audio playback & offline enhancement
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const tmpCtx = new AudioCtx();
      try {
        decodedBufferRef.current = await tmpCtx.decodeAudioData(arrayBuf.slice(0));
        setSourceBufferVersion((v) => v + 1);
      } finally {
        await tmpCtx.close().catch(() => {});
      }
    } catch (err) {
      decodedBufferRef.current = null;
      enhancedBufferRef.current = null;
      setEnhancedResult(null);
      setError(err instanceof Error ? err.message : 'Unable to decode this audio file in your browser.');
    } finally {
      setDecoding(false);
    }
  };

  const playAudio = (mode: 'original' | 'enhanced', startOffsetSec = 0) => {
    const bufferToPlay = mode === 'enhanced' ? enhancedBufferRef.current : decodedBufferRef.current;
    if (!bufferToPlay) return;
    if (playingMode === mode && startOffsetSec === 0) {
      stopPlayback();
      return;
    }
    stopPlayback();

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    audioCtxRef.current = ctx;

    const src = ctx.createBufferSource();
    src.buffer = bufferToPlay;
    src.connect(ctx.destination);

    src.onended = () => setPlayingMode('none');
    sourceNodeRef.current = src;
    setPlayingMode(mode);
    src.start(0, Math.max(0, Math.min(bufferToPlay.duration - 0.1, startOffsetSec)));
  };

  const handleDownloadEnhancedWav = () => {
    if (!enhancedResult || !file) return;
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'audio';
    const url = URL.createObjectURL(enhancedResult.wavBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${baseName}-enhanced.wav`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleReferenceAudio = async (selected: File | undefined) => {
    if (!selected) return;
    try {
      const buf = await selected.arrayBuffer();
      const [hash, analysis] = await Promise.all([sha256Hex(buf), analyzeAudioBuffer(selected)]);
      setRefMeta({
        name: selected.name,
        durationSec: analysis.stats.durationSec,
        sha256: hash,
      });
    } catch {
      setError('Could not inspect the reference audio file.');
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) {
      setError('Upload an audio clip before starting forensic analysis.');
      return;
    }

    setError(null);
    setLoading(true);

    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('Failed to read audio file.'));
        reader.readAsDataURL(file);
      });

      const rawType = (file.type || '').toLowerCase().trim();
      const lowerName = file.name.toLowerCase();
      const audioMimeType =
        rawType ||
        (lowerName.endsWith('.wav')
          ? 'audio/wav'
          : lowerName.endsWith('.m4a')
          ? 'audio/mp4'
          : lowerName.endsWith('.aac')
          ? 'audio/aac'
          : lowerName.endsWith('.ogg')
          ? 'audio/ogg'
          : lowerName.endsWith('.webm')
          ? 'audio/webm'
          : 'audio/mpeg');

      const response = await fetch('/api/analyze/audio', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(45_000),
        body: JSON.stringify({
          audioBase64: dataUrl,
          audioMimeType,
          fileName: file.name,
          acousticStats: stats || undefined,
          notes: contextNote.trim(),
          language,
        }),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Audio forensic analysis failed. Please try again.');
      }

      const clampScore = (v: unknown): number | undefined =>
        typeof v === 'number' && Number.isFinite(v)
          ? Math.max(0, Math.min(100, Math.round(v)))
          : undefined;
      const riskScore = clampScore(data.riskScore);
      const confidence = clampScore(data.confidence);
      const rawVoice =
        data.voiceAuthenticityRisk && typeof data.voiceAuthenticityRisk === 'object'
          ? (data.voiceAuthenticityRisk as Record<string, unknown>)
          : null;
      const rawScam =
        data.scamContentRisk && typeof data.scamContentRisk === 'object'
          ? (data.scamContentRisk as Record<string, unknown>)
          : null;
      const audioDualResults: AnalysisRecord['audioDualResults'] =
        rawVoice && rawScam
          ? {
              voiceAuthenticityRisk: {
                verdict:
                  rawVoice.verdict === 'Likely Authentic' ||
                  rawVoice.verdict === 'Potentially Manipulated' ||
                  rawVoice.verdict === 'Inconclusive'
                    ? rawVoice.verdict
                    : undefined,
                riskScore: clampScore(rawVoice.riskScore),
                confidence: clampScore(rawVoice.confidence),
                summary: typeof rawVoice.summary === 'string' ? rawVoice.summary.trim() : '',
              },
              scamContentRisk: {
                riskLevel:
                  rawScam.riskLevel === 'Low' ||
                  rawScam.riskLevel === 'Medium' ||
                  rawScam.riskLevel === 'High' ||
                  rawScam.riskLevel === 'Critical' ||
                  rawScam.riskLevel === 'Inconclusive'
                    ? rawScam.riskLevel
                    : undefined,
                riskScore: clampScore(rawScam.riskScore),
                confidence: clampScore(rawScam.confidence),
                summary: typeof rawScam.summary === 'string' ? rawScam.summary.trim() : '',
              },
            }
          : undefined;

      const record: AnalysisRecord = {
        id: createId('aud'),
        inputType: 'audio',
        inputLabel: file.name,
        inputPreview: stats
          ? `${formatTimestamp(stats.durationSec)} · ${stats.sampleRate} Hz · Peak ${stats.peakDb} dB`
          : file.name,
        riskLevel: data.riskLevel || (riskScore !== undefined ? getRiskFromScore(riskScore) : 'Inconclusive'),
        riskScore,
        confidence,
        verdict: data.verdict,
        category: data.category || 'Cloned voice / audio',
        summary: typeof data.summary === 'string' ? data.summary.trim() : '',
        transcript: typeof data.transcript === 'string' ? data.transcript : '',
        audioDualResults,
        syntheticVoiceIndicators: Array.isArray(data.syntheticVoiceIndicators) ? data.syntheticVoiceIndicators : [],
        forensicObservations: Array.isArray(data.forensicObservations) ? data.forensicObservations : [],
        suspiciousSegments: Array.isArray(data.suspiciousSegments) ? data.suspiciousSegments : [],
        behavioralSignals: Array.isArray(data.behavioralSignals) ? data.behavioralSignals : [],
        warningSigns: Array.isArray(data.warningSigns) ? data.warningSigns : [],
        recommendedActions: Array.isArray(data.recommendedActions) ? data.recommendedActions : [],
        confidenceNote:
          data.confidenceNote ||
          'Audio authenticity analysis provides probability indicators only and cannot definitively confirm or rule out voice cloning.',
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
        setError('Audio analysis timed out. Try a shorter clip.');
      } else {
        setError(err instanceof Error ? err.message : 'Unable to analyze audio.');
      }
    } finally {
      setLoading(false);
    }
  };

  const hashMatches = refMeta && sha256 && refMeta.sha256 === sha256;

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-6 py-10 space-y-10">
      <header className="space-y-2 max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#38BDF8]">
          Modules 5 &amp; 6 · Audio Forensics Lab
        </p>
        <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-white">
          Voice Cloning &amp; Audio Analysis
        </h1>
        <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
          Inspect suspicious voice notes, phone recordings, or call clips with real waveform and spectrogram visualization, synthetic-speech cues, transcript review, and client-side Web Audio clarity playback.
        </p>
      </header>

      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form
          onSubmit={handleAnalyze}
          className="lg:col-span-5 bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-5"
        >
          <label
            htmlFor="audio-file-input"
            className="flex flex-col items-center justify-center gap-2.5 px-4 py-8 rounded-xl border border-dashed border-slate-700 bg-[#060B14] hover:border-[#38BDF8]/60 hover:bg-[#101A2C]/60 transition-colors cursor-pointer text-center"
          >
            <Upload className="w-6 h-6 text-[#38BDF8]" aria-hidden="true" />
            <div className="space-y-0.5">
              <p className="text-sm font-semibold text-white">
                {file ? file.name : 'Drop or choose an audio clip'}
              </p>
              <p className="text-xs text-slate-400">
                MP3, WAV, M4A, AAC, OGG, or WebM · up to 6 MB
              </p>
            </div>
            <input
              id="audio-file-input"
              type="file"
              accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm"
              className="sr-only"
              onChange={(e) => handleAudioFile(e.target.files?.[0])}
            />
          </label>

          {stats && (
            <div className="grid grid-cols-3 gap-3 text-xs border-y border-slate-800/80 py-3">
              <div>
                <p className="text-slate-400">Duration</p>
                <p className="font-mono tabular-nums text-slate-100 mt-0.5">{formatTimestamp(stats.durationSec)}</p>
              </div>
              <div>
                <p className="text-slate-400">Peak / RMS</p>
                <p className="font-mono tabular-nums text-slate-100 mt-0.5">{stats.peakDb} / {stats.rmsDb} dB</p>
              </div>
              <div>
                <p className="text-slate-400">Silence</p>
                <p className="font-mono tabular-nums text-slate-100 mt-0.5">{Math.round(stats.silenceRatio * 100)}%</p>
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="audio-context" className="text-xs font-semibold text-slate-200 block">
              Context (optional)
            </label>
            <textarea
              id="audio-context"
              rows={2}
              value={contextNote}
              onChange={(e) => setContextNote(e.target.value)}
              placeholder="e.g., Caller claimed to be a relative needing urgent bail transfer or bank fraud desk…"
              className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="audio-lang" className="text-xs font-semibold text-slate-200 block">
              Report language
            </label>
            <select
              id="audio-lang"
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
            disabled={loading || decoding || !file}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] disabled:bg-slate-800 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Analyzing audio &amp; voice cues…</span>
              </>
            ) : decoding ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Computing waveform &amp; spectrogram…</span>
              </>
            ) : (
              <>
                <AudioWaveform className="w-4 h-4" aria-hidden="true" />
                <span>Analyze audio authenticity</span>
              </>
            )}
          </button>

          <p className="text-[11px] text-slate-400 leading-relaxed flex items-start gap-2">
            <Info className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              Voice authenticity is an AI estimate, not a trained deepfake detector. Only duration, sample rate, channel count, peak dB, RMS dB, and silence ratio are calculated in your browser. Language switching (e.g., Tamil and English) and natural pauses are treated as normal. Audio is not stored on the server.
            </span>
          </p>
        </form>

        {/* Waveform & Spectrogram Canvases */}
        <div className="lg:col-span-7 bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-white">Acoustic waveform &amp; DFT spectrogram</h2>
            {stats && (
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {stats.sampleRate} Hz · {stats.channels === 1 ? 'Mono' : `${stats.channels}ch`}
              </span>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <p className="text-slate-300 font-medium">
                Original waveform {result?.suspiciousSegments?.length ? '(vertical markers highlight flagged segments)' : ''}
              </p>
              {stats && (
                <span className="font-mono tabular-nums text-slate-400">
                  Peak {stats.peakDb} dB · RMS {stats.rmsDb} dB
                </span>
              )}
            </div>
            {waveform.length > 0 ? (
              <canvas
                ref={waveformCanvasRef}
                width={640}
                height={100}
                className="w-full h-[100px] rounded-xl border border-slate-800 bg-[#060B14]"
              />
            ) : (
              <div className="h-[100px] rounded-xl border border-slate-800 bg-[#060B14] flex items-center justify-center text-xs text-slate-500">
                Upload an audio clip to render original amplitude waveform
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <p className="text-cyan-300 font-medium">
                Enhanced waveform (OfflineAudioContext buffer — listening/export only)
              </p>
              {renderingEnhanced ? (
                <span className="inline-flex items-center gap-1.5 text-cyan-300">
                  <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                  <span>Rendering…</span>
                </span>
              ) : enhancedResult ? (
                <span className="font-mono tabular-nums text-cyan-200">
                  {enhancedResult.lufs !== null ? `${enhancedResult.lufs} LUFS · ` : ''}
                  Peak {enhancedResult.peakDb} dB · NR −{enhancedResult.noiseReductionDb} dB
                </span>
              ) : null}
            </div>
            {enhancedResult ? (
              <canvas
                ref={enhancedWaveformCanvasRef}
                width={640}
                height={100}
                className="w-full h-[100px] rounded-xl border border-cyan-500/35 bg-[#060B14]"
              />
            ) : (
              <div className="h-[100px] rounded-xl border border-slate-800 bg-[#060B14] flex items-center justify-center text-xs text-slate-500">
                {stats ? 'Rendering enhanced audio buffer…' : 'Enhanced waveform appears after loading an audio clip'}
              </div>
            )}
            {enhanceError && (
              <p className="text-xs text-[#FCA5A5]">{enhanceError}</p>
            )}
          </div>

          <div className="space-y-2">
            <p className="text-xs text-slate-400">Frequency spectrogram heatmap (original audio · 48 time bins × 24 bands)</p>
            {spectrogram.length > 0 ? (
              <canvas
                ref={spectrogramCanvasRef}
                width={640}
                height={140}
                className="w-full h-[140px] rounded-xl border border-slate-800 bg-[#060B14]"
              />
            ) : (
              <div className="h-[140px] rounded-xl border border-slate-800 bg-[#060B14] flex items-center justify-center text-xs text-slate-500">
                Upload an audio clip to inspect spectral energy distribution
              </div>
            )}
          </div>

          {/* Playback comparison & export controls */}
          {stats && (
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={() => playAudio('original')}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border cursor-pointer ${
                  playingMode === 'original'
                    ? 'bg-[#2563EB] border-[#3B82F6] text-white'
                    : 'bg-[#060B14] border-slate-700 text-slate-200 hover:bg-[#101A2C]'
                }`}
              >
                {playingMode === 'original' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{playingMode === 'original' ? 'Stop original' : 'Play original'}</span>
              </button>
              <button
                type="button"
                disabled={!enhancedResult || renderingEnhanced}
                onClick={() => playAudio('enhanced')}
                className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border disabled:opacity-50 cursor-pointer ${
                  playingMode === 'enhanced'
                    ? 'bg-[#0E7490] border-[#22D3EE] text-white'
                    : 'bg-[#060B14] border-slate-700 text-[#38BDF8] hover:bg-[#101A2C]'
                }`}
              >
                {playingMode === 'enhanced' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                <span>{playingMode === 'enhanced' ? 'Stop enhanced' : 'Play clarity-enhanced'}</span>
              </button>
              <button
                type="button"
                disabled={!enhancedResult || renderingEnhanced}
                onClick={handleDownloadEnhancedWav}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-cyan-500/40 bg-[#0A1E32] text-cyan-200 hover:bg-[#0E2B47] disabled:opacity-50 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Download enhanced WAV</span>
              </button>
            </div>
          )}
        </div>
      </section>

      {result && (
        <AnalysisResultView
          record={result}
          onToggleSave={onToggleSave}
          onSubmitCommunityReport={onSubmitCommunityReport}
          onOpenIncidentResponse={onOpenIncidentResponse}
          onSeekToTimestamp={(sec) => playAudio('original', sec)}
        />
      )}

      {/* Module 6: Web Audio Enhancement & Source Comparison */}
      <section className="bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="space-y-1 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#38BDF8]">
            <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Module 6 · Client-Side Audio Clarity &amp; Source Comparison</span>
          </div>
          <h2 className="text-lg font-semibold text-white">OfflineAudioContext clarity filter &amp; integrity check</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-4">
            {(() => {
              const strengthSteps: ClarityStrength[] = ['low', 'medium', 'high'];
              const stepIdx = strengthSteps.indexOf(clarityStrength);
              const preset = CLARITY_PRESETS[clarityStrength];
              return (
                <div className="space-y-3">
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs">
                      <span className="text-slate-300 font-medium">Clarity enhancement strength</span>
                      <span className="font-mono tabular-nums text-[#38BDF8] font-semibold">
                        {preset.label}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={2}
                      step={1}
                      aria-label="Clarity enhancement strength"
                      value={stepIdx === -1 ? 1 : stepIdx}
                      onChange={(e) => {
                        const next = strengthSteps[Number(e.target.value)] ?? 'medium';
                        setClarityStrength(next);
                      }}
                      className="w-full accent-[#22D3EE]"
                    />
                    <div className="flex justify-between text-[11px] text-slate-400">
                      <button
                        type="button"
                        onClick={() => setClarityStrength('low')}
                        className={`cursor-pointer ${clarityStrength === 'low' ? 'text-cyan-300 font-semibold' : ''}`}
                      >
                        Low
                      </button>
                      <button
                        type="button"
                        onClick={() => setClarityStrength('medium')}
                        className={`cursor-pointer ${clarityStrength === 'medium' ? 'text-cyan-300 font-semibold' : ''}`}
                      >
                        Medium
                      </button>
                      <button
                        type="button"
                        onClick={() => setClarityStrength('high')}
                        className={`cursor-pointer ${clarityStrength === 'high' ? 'text-cyan-300 font-semibold' : ''}`}
                      >
                        High
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2 rounded-xl bg-[#060B14] border border-slate-800 p-3 text-[11px]">
                    <div>
                      <span className="text-slate-400 block">High-pass filter</span>
                      <span className="font-mono tabular-nums text-slate-100">{preset.highpassHz} Hz</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Spectral noise reduction</span>
                      <span className="font-mono tabular-nums text-slate-100">~{preset.noiseReductionDb} dB</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Voice presence boost</span>
                      <span className="font-mono tabular-nums text-slate-100">+{preset.presenceBoostDb} dB @ 3 kHz</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block">Light compression</span>
                      <span className="font-mono tabular-nums text-slate-100">Ratio {preset.compressionRatio}:1</span>
                    </div>
                  </div>
                </div>
              );
            })()}

            <label className="flex items-start gap-2.5 text-xs text-slate-200 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={normalizeVolume}
                onChange={(e) => setNormalizeVolume(e.target.checked)}
                className="mt-0.5 accent-[#22D3EE]"
              />
              <span>
                <strong className="font-semibold text-white">Normalize loudness (~−16 LUFS, peak below −1.5 dB)</strong>
                <span className="block text-slate-400 mt-0.5">
                  Balances overall speech loudness while keeping peaks strictly below −1.5 dBFS. Full high-frequency detail is preserved (no 7.5 kHz low-pass).
                </span>
              </span>
            </label>

            <p className="text-xs text-slate-400 leading-relaxed">
              <strong className="text-slate-200">Honesty disclosure:</strong> Processing runs locally with <code className="text-cyan-300">OfflineAudioContext</code> and spectral noise subtraction learned from the clip&apos;s quietest frames. The original file remains unchanged and is always what gets sent for authenticity analysis. Enhancement cannot recover or recreate a real speaker&apos;s unaltered voice.
            </p>
          </div>

          <div className="space-y-3 md:border-l md:border-slate-800 md:pl-6">
            <div className="flex items-center gap-2 text-xs font-semibold text-white">
              <GitCompare className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              <span>Compare against reference recording</span>
            </div>
            <label className="inline-flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-200 bg-[#060B14] border border-slate-700 hover:bg-[#101A2C] rounded-lg cursor-pointer">
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{refMeta ? 'Replace reference audio' : 'Upload reference audio'}</span>
              <input
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm"
                className="sr-only"
                onChange={(e) => handleReferenceAudio(e.target.files?.[0])}
              />
            </label>
            {refMeta && (
              <div className="p-3.5 rounded-xl bg-[#060B14] border border-slate-800 space-y-1.5 text-xs">
                <div className="flex items-center gap-2 font-semibold">
                  {hashMatches ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-[#34D399]" aria-hidden="true" />
                      <span className="text-[#6EE7B7]">Exact SHA-256 byte match</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-4 h-4 text-[#FDE68A]" aria-hidden="true" />
                      <span className="text-[#FDE68A]">Different hash (modified or re-encoded)</span>
                    </>
                  )}
                </div>
                <p className="text-slate-400">
                  {refMeta.name} · {formatTimestamp(refMeta.durationSec)}
                </p>
                <p className="font-mono text-[11px] text-slate-500 truncate">
                  Ref SHA-256: {refMeta.sha256}
                </p>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
