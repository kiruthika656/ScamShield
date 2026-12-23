import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  Globe,
  MessageSquareWarning,
  QrCode,
  Layers,
  Upload,
  X,
  Loader2,
  ShieldAlert,
  Camera,
  Lock,
  Video,
  Mic,
} from 'lucide-react';
import type { AnalysisRecord, AppRoute, ScamReport, ScannerTab } from '../types';
import { SAMPLE_SCAM_PROMPTS, SUPPORTED_LANGUAGES } from '../data/seedData';
import { createId, getRiskFromScore } from '../lib/storage';
import { extractVideoKeyframes, type SampledVideoFrame } from '../lib/mediaForensics';
import { AnalysisResultView } from './AnalysisResultView';

interface ScannerCenterViewProps {
  activeTab: ScannerTab;
  onChangeTab: (tab: ScannerTab) => void;
  onNavigate?: (route: AppRoute) => void;
  initialUrl?: string;
  initialText?: string;
  defaultLanguage: string;
  reports: ScamReport[];
  onAnalysisComplete: (record: AnalysisRecord) => void;
  onToggleSave: (id: string) => void;
  onSubmitCommunityReport: (record: AnalysisRecord) => void;
  onOpenIncidentResponse: () => void;
}

const ACCEPTED_IMAGES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];

function normalizeRiskLevel(level: unknown, score: number): AnalysisRecord['riskLevel'] {
  if (
    level === 'Low' ||
    level === 'Moderate' ||
    level === 'Medium' ||
    level === 'Suspicious' ||
    level === 'High' ||
    level === 'Critical' ||
    level === 'Inconclusive'
  ) {
    return level;
  }
  return getRiskFromScore(score);
}

export function ScannerCenterView({
  activeTab,
  onChangeTab,
  onNavigate,
  initialUrl = '',
  initialText = '',
  defaultLanguage,
  reports,
  onAnalysisComplete,
  onToggleSave,
  onSubmitCommunityReport,
  onOpenIncidentResponse,
}: ScannerCenterViewProps) {
  const [language, setLanguage] = useState(defaultLanguage);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisRecord | null>(null);

  // URL scanner state
  const [urlInput, setUrlInput] = useState(initialUrl);
  const [quickReport, setQuickReport] = useState<AnalysisRecord['staticReport'] | null>(null);
  const [matchedReport, setMatchedReport] = useState<ScamReport | null>(null);

  // Message scanner state
  const [messageText, setMessageText] = useState(initialText);
  const [imageFile, setImageFile] = useState<{ name: string; mime: string; dataUrl: string } | null>(null);

  // QR scanner state
  const [qrPayload, setQrPayload] = useState('');
  const [qrContext, setQrContext] = useState('');
  const [qrDecodeNote, setQrDecodeNote] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  // Cross-media scanner state
  const [cmFrames, setCmFrames] = useState<SampledVideoFrame[]>([]);
  const [cmVideoName, setCmVideoName] = useState('');
  const [cmAudio, setCmAudio] = useState<{ name: string; mime: string; dataUrl: string } | null>(null);
  const [cmNotes, setCmNotes] = useState('');

  useEffect(() => {
    if (initialUrl) setUrlInput(initialUrl);
  }, [initialUrl]);

  useEffect(() => {
    if (initialText) setMessageText(initialText);
  }, [initialText]);

  const stopCamera = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  useEffect(() => {
    if (activeTab !== 'qr') stopCamera();
    setError(null);
  }, [activeTab]);

  const startCameraScan = async () => {
    setError(null);
    setQrDecodeNote(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraActive(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
          const canvas = document.createElement('canvas');
          const ctx = canvas.getContext('2d');
          const tick = () => {
            if (!videoRef.current || !streamRef.current) return;
            const v = videoRef.current;
            if (v.readyState === v.HAVE_ENOUGH_DATA && ctx) {
              canvas.width = v.videoWidth;
              canvas.height = v.videoHeight;
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height);
              if (code?.data) {
                setQrPayload(code.data);
                setQrDecodeNote('QR code captured from camera. Review destination below before scanning.');
                stopCamera();
                return;
              }
            }
            rafRef.current = requestAnimationFrame(tick);
          };
          rafRef.current = requestAnimationFrame(tick);
        }
      }, 100);
    } catch {
      setError('Camera permission denied or unavailable. Upload a QR image or paste the link below instead.');
    }
  };

  const handleImageUpload = (file: File | undefined, forQr = false) => {
    if (!file) return;
    setError(null);
    if (!ACCEPTED_IMAGES.includes(file.type)) {
      setError('Upload a PNG, JPG, WEBP, or GIF image.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image exceeds the 5 MB limit.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const dataUrl = reader.result;
      if (forQr) {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          canvas.width = Math.min(1400, img.width);
          canvas.height = Math.max(1, Math.round((img.height / Math.max(1, img.width)) * canvas.width));
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            const code = jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
            if (code?.data) {
              setQrPayload(code.data);
              setQrDecodeNote('Decoded locally from image. Ready for threat inspection.');
            } else {
              setQrDecodeNote('Could not locate a readable QR code. Crop tighter or paste the link manually.');
            }
          }
        };
        img.src = dataUrl;
      } else {
        setImageFile({ name: file.name, mime: file.type, dataUrl });
      }
    };
    reader.readAsDataURL(file);
  };

  const runUrlScan = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setError('Enter a URL or domain to inspect.');
      return;
    }
    setError(null);
    setResult(null);
    setMatchedReport(null);
    setQuickReport(null);
    setLoading(true);

    const quickP = fetch('/api/analyze/website/quick', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: trimmed }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((qd) => {
        if (qd?.staticReport) {
          setQuickReport(qd.staticReport);
          const host = (qd.staticReport.hostname || '').toLowerCase();
          const hit = reports.find((rep) => {
            if (!rep.indicatorValue) return false;
            const norm = rep.indicatorValue.replace(/\[\.\]/g, '.').toLowerCase();
            return host && (norm.includes(host) || host.includes(norm.split('/')[0]));
          });
          if (hit) setMatchedReport(hit);
        }
      })
      .catch(() => {});

    try {
      const res = await fetch('/api/analyze/website', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: trimmed, language }),
        signal: AbortSignal.timeout(38_000),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'URL scan failed.');
      await quickP;
      const score = Number(data.riskScore) || 0;
      const record: AnalysisRecord = {
        id: createId('url'),
        inputType: 'website',
        inputLabel: data.staticReport?.hostname || trimmed,
        inputPreview: trimmed.slice(0, 220),
        riskLevel: normalizeRiskLevel(data.riskLevel, score),
        riskScore: score,
        confidence:
          typeof data.confidence === 'number' && Number.isFinite(data.confidence)
            ? Math.max(0, Math.min(100, Math.round(data.confidence)))
            : undefined,
        category: data.category || 'URL / phishing assessment',
        summary: data.summary || '',
        brandImpersonation: data.brandImpersonation || '',
        warningSigns: Array.isArray(data.warningSigns) ? data.warningSigns : [],
        recommendedActions: Array.isArray(data.recommendedActions) ? data.recommendedActions : [],
        confidenceNote: data.confidenceNote || '',
        staticReport: data.staticReport,
        inspectionMethod: data.inspectionMethod,
        evidenceProvenance: data.evidenceProvenance,
        eventId: data.eventId,
        decisionPath: data.decisionPath,
        latencyMs: data.latencyMs,
        analyzedAt: data.analyzedAt || new Date().toISOString(),
        saved: false,
        sharedWithFamilyIds: [],
      };
      setResult(record);
      onAnalysisComplete(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete URL scan.');
    } finally {
      setLoading(false);
    }
  };

  const runMessageScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messageText.trim() && !imageFile) {
      setError('Paste a suspicious message or upload a screenshot.');
      return;
    }
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const res = await fetch('/api/analyze/scam', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text: messageText.trim(),
          imageBase64: imageFile?.dataUrl,
          imageMimeType: imageFile?.mime,
          language,
        }),
        signal: AbortSignal.timeout(38_000),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Message scan failed.');
      const score = Number(data.riskScore) || 0;
      const record: AnalysisRecord = {
        id: createId('msg'),
        inputType: imageFile ? 'image' : 'text',
        inputLabel: imageFile ? imageFile.name : messageText.trim().slice(0, 56),
        inputPreview: messageText.trim().slice(0, 220) || data.extractedText?.slice(0, 220) || 'Screenshot scan',
        riskLevel: normalizeRiskLevel(data.riskLevel, score),
        riskScore: score,
        confidence: typeof data.confidence === 'number' ? data.confidence : 82,
        category: data.category || 'Message scam assessment',
        extractedText: data.extractedText || '',
        summary: data.summary || '',
        warningSigns: Array.isArray(data.warningSigns) ? data.warningSigns : [],
        recommendedActions: Array.isArray(data.recommendedActions) ? data.recommendedActions : [],
        behavioralSignals: Array.isArray(data.behavioralSignals) ? data.behavioralSignals : [],
        confidenceNote: data.confidenceNote || '',
        safeToShareSummary: data.safeToShareSummary || '',
        redactedPreview: data.redactedPreview || '',
        evidenceProvenance: data.evidenceProvenance,
        eventId: data.eventId,
        decisionPath: data.decisionPath,
        latencyMs: data.latencyMs,
        analyzedAt: data.analyzedAt || new Date().toISOString(),
        saved: false,
        sharedWithFamilyIds: [],
      };
      setResult(record);
      onAnalysisComplete(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan message.');
    } finally {
      setLoading(false);
    }
  };

  const runQrScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!qrPayload.trim() && !qrContext.trim()) {
      setError('Upload a QR image, scan via camera, or paste a payment/URL payload.');
      return;
    }
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const res = await fetch('/api/analyze/qr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decodedPayload: qrPayload.trim(), contextNotes: qrContext.trim(), language }),
        signal: AbortSignal.timeout(38_000),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'QR scan failed.');
      const score = Number(data.riskScore) || 0;
      const record: AnalysisRecord = {
        id: createId('qr'),
        inputType: 'qr',
        inputLabel: data.payloadKind ? `${data.payloadKind} scan` : qrPayload.trim().slice(0, 48),
        inputPreview: qrPayload.trim().slice(0, 220),
        riskLevel: normalizeRiskLevel(data.riskLevel, score),
        riskScore: score,
        confidence: typeof data.confidence === 'number' ? data.confidence : 80,
        category: data.category || 'QR & payment safety',
        summary: data.summary || '',
        warningSigns: Array.isArray(data.warningSigns) ? data.warningSigns : [],
        recommendedActions: Array.isArray(data.recommendedActions) ? data.recommendedActions : [],
        payloadKind: data.payloadKind,
        parsedPaymentDetails: Array.isArray(data.parsedPaymentDetails) ? data.parsedPaymentDetails : [],
        staticReport: data.staticReport,
        inspectionMethod: data.inspectionMethod,
        behavioralSignals: Array.isArray(data.behavioralSignals) ? data.behavioralSignals : [],
        confidenceNote: data.confidenceNote || '',
        evidenceProvenance: data.evidenceProvenance,
        eventId: data.eventId,
        decisionPath: data.decisionPath,
        latencyMs: data.latencyMs,
        analyzedAt: data.analyzedAt || new Date().toISOString(),
        saved: false,
        sharedWithFamilyIds: [],
      };
      setResult(record);
      onAnalysisComplete(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to scan QR payload.');
    } finally {
      setLoading(false);
    }
  };

  const runCrossMediaScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cmFrames.length === 0 && !cmAudio && !cmNotes.trim()) {
      setError('Attach a video clip, an audio clip, or describe the media scenario.');
      return;
    }
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const res = await fetch('/api/analyze/cross-media', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          frames: cmFrames.slice(0, 4),
          audioBase64: cmAudio?.dataUrl,
          audioMimeType: cmAudio?.mime,
          notes: cmNotes.trim(),
          language,
        }),
        signal: AbortSignal.timeout(45_000),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Cross-media verification failed.');
      const score = Number(data.riskScore) || 0;
      const record: AnalysisRecord = {
        id: createId('xm'),
        inputType: 'cross-media',
        inputLabel: cmVideoName || cmAudio?.name || 'Cross-media verification',
        inputPreview: cmNotes.trim().slice(0, 180) || `${cmFrames.length} frames + ${cmAudio ? 'audio' : 'no audio'}`,
        riskLevel: normalizeRiskLevel(data.riskLevel, score),
        riskScore: score,
        confidence: typeof data.confidence === 'number' ? data.confidence : 60,
        verdict: data.verdict,
        category: 'Cross-media verification',
        summary: data.summary || '',
        crossMediaDetail: {
          videoAssessment: data.videoAssessment || '',
          audioAssessment: data.audioAssessment || '',
          syncAnalysis: data.syncAnalysis || '',
        },
        warningSigns: Array.isArray(data.warningSigns) ? data.warningSigns : [],
        recommendedActions: Array.isArray(data.recommendedActions) ? data.recommendedActions : [],
        confidenceNote: data.confidenceNote || '',
        evidenceProvenance: data.evidenceProvenance,
        eventId: data.eventId,
        decisionPath: data.decisionPath,
        latencyMs: data.latencyMs,
        analyzedAt: data.analyzedAt || new Date().toISOString(),
        saved: false,
        sharedWithFamilyIds: [],
      };
      setResult(record);
      onAnalysisComplete(record);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to complete cross-media verification.');
    } finally {
      setLoading(false);
    }
  };

  const hubTiles: Array<{
    key: string;
    label: string;
    sub: string;
    icon: React.ElementType;
    gradient: string;
    active: boolean;
    onClick: () => void;
  }> = [
    {
      key: 'url',
      label: 'URL Scanner',
      sub: 'Check links instantly',
      icon: Globe,
      gradient: 'from-blue-600/45 via-cyan-600/25 to-[#071026] border-cyan-400/50',
      active: activeTab === 'url',
      onClick: () => { onChangeTab('url'); setResult(null); },
    },
    {
      key: 'message',
      label: 'Message Detector',
      sub: 'SMS, email & OCR',
      icon: MessageSquareWarning,
      gradient: 'from-indigo-600/45 via-blue-600/25 to-[#071026] border-indigo-400/45',
      active: activeTab === 'message',
      onClick: () => { onChangeTab('message'); setResult(null); },
    },
    {
      key: 'video',
      label: 'Video Deepfake',
      sub: 'Verify video clips',
      icon: Video,
      gradient: 'from-violet-600/45 via-fuchsia-600/25 to-[#071026] border-violet-400/45',
      active: false,
      onClick: () => { if (onNavigate) onNavigate('video'); },
    },
    {
      key: 'audio',
      label: 'Audio Forensics',
      sub: 'Detect cloned voice',
      icon: Mic,
      gradient: 'from-sky-600/45 via-blue-600/25 to-[#071026] border-sky-400/45',
      active: false,
      onClick: () => { if (onNavigate) onNavigate('audio'); },
    },
    {
      key: 'qr',
      label: 'QR Scanner',
      sub: 'Check UPI & QR safety',
      icon: QrCode,
      gradient: 'from-teal-600/45 via-emerald-600/20 to-[#071026] border-teal-400/45',
      active: activeTab === 'qr',
      onClick: () => { onChangeTab('qr'); setResult(null); },
    },
    {
      key: 'cross-media',
      label: 'Cross-Media',
      sub: 'Sync video + audio',
      icon: Layers,
      gradient: 'from-emerald-600/40 via-cyan-600/20 to-[#071026] border-emerald-400/45',
      active: activeTab === 'cross-media',
      onClick: () => { onChangeTab('cross-media'); setResult(null); },
    },
  ];

  const handleUniversalDrop = (file: File | undefined) => {
    if (!file) return;
    if (file.type.startsWith('video/')) {
      onNavigate?.('video');
      return;
    }
    if (file.type.startsWith('audio/')) {
      onNavigate?.('audio');
      return;
    }
    if (file.type.startsWith('image/')) {
      onChangeTab('message');
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setImageFile({ dataUrl: reader.result, mime: file.type, name: file.name });
        }
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="max-w-6xl mx-auto px-5 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-cyan-400">Unified Verification Engine</p>
          <h1 className="text-3xl font-bold tracking-tight text-white">Smart Scanner Hub</h1>
          <p className="text-sm text-slate-400">
            Scan anything. Stay safe. Pick a specialized engine or drop any file below to auto-route.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-400 shrink-0">
          <label htmlFor="scanner-lang">Language:</label>
          <select
            id="scanner-lang"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-[#071026] border border-cyan-500/25 text-slate-200 text-xs"
          >
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
        </div>
      </div>

      {/* 6 Neon Gradient Launcher Tiles */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
        {hubTiles.map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.key}
              type="button"
              onClick={tile.onClick}
              className={`group text-left p-4 rounded-2xl border bg-gradient-to-b neon-card-hover flex flex-col gap-3 cursor-pointer ${tile.gradient} ${
                tile.active ? 'ring-2 ring-cyan-300 shadow-[0_0_24px_rgba(34,211,238,0.38)]' : 'opacity-90 hover:opacity-100'
              }`}
            >
              <div className="w-10 h-10 rounded-xl bg-black/35 border border-white/15 flex items-center justify-center">
                <Icon className="w-5 h-5 text-white" aria-hidden="true" />
              </div>
              <div>
                <p className="text-sm font-bold text-white leading-tight">{tile.label}</p>
                <p className="text-[11px] text-slate-300/85 mt-1 leading-snug">{tile.sub}</p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Universal Drag & Drop Smart Zone */}
      <label
        htmlFor="hub-universal-drop"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          handleUniversalDrop(e.dataTransfer.files?.[0]);
        }}
        className="neon-card rounded-2xl px-6 py-7 border-dashed border-cyan-400/40 hover:border-cyan-300/80 transition-colors flex flex-col items-center justify-center text-center gap-2 cursor-pointer"
      >
        <div className="w-11 h-11 rounded-full bg-cyan-500/15 border border-cyan-400/40 flex items-center justify-center">
          <Upload className="w-5 h-5 text-cyan-300" aria-hidden="true" />
        </div>
        <p className="text-sm font-bold text-white">Drag &amp; drop any file here, or click to upload</p>
        <p className="text-xs text-slate-400">
          Auto-routes screenshots (OCR), videos (Deepfake Lab), and audio clips (Audio Forensics)
        </p>
        <input
          id="hub-universal-drop"
          type="file"
          accept="image/*,video/*,audio/*"
          className="sr-only"
          onChange={(e) => handleUniversalDrop(e.target.files?.[0])}
        />
      </label>

      {/* URL Scanner */}
      {activeTab === 'url' && (
        <form onSubmit={runUrlScan} className="neon-card rounded-2xl p-6 space-y-5">
          <label htmlFor="cg-url" className="block text-sm font-semibold text-white">
            Website address or domain
          </label>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              id="cg-url"
              type="text"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              placeholder="https://paypal.com.verify-login.xyz/secure"
              className="flex-1 px-4 py-3 text-sm font-mono rounded-xl bg-[#040B1D] border border-cyan-500/25 text-white placeholder:text-slate-500 focus:border-cyan-300"
            />
            <button
              type="submit"
              disabled={loading}
              className="neon-btn-gradient inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-bold text-white disabled:opacity-60 rounded-xl whitespace-nowrap cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{loading ? 'Scanning...' : 'Scan URL'}</span>
            </button>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="text-slate-500">Examples:</span>
            {['https://paypal.com.verify-login.xyz/secure', 'http://claim-prize-now.top/winner', 'https://www.wikipedia.org'].map((ex) => (
              <button
                key={ex}
                type="button"
                onClick={() => setUrlInput(ex)}
                className="font-mono px-2.5 py-1 rounded-md border border-slate-800 bg-[#060B14] text-slate-300 hover:border-slate-600 cursor-pointer break-all text-left"
              >
                {ex}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-400 flex items-center gap-2 pt-2 border-t border-slate-800/70">
            <Lock className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden="true" />
            <span>Static inspection only — CyberGuard AI never fetches or executes untrusted remote pages.</span>
          </p>
        </form>
      )}

      {/* Message & Screenshot Scanner */}
      {activeTab === 'message' && (
        <form onSubmit={runMessageScan} className="bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="space-y-1.5">
            <label htmlFor="cg-msg" className="text-sm font-semibold text-white">
              Suspicious message, email, SMS, or job offer
            </label>
            <textarea
              id="cg-msg"
              rows={5}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder="Paste WhatsApp message, internship offer, bank alert, or lottery text..."
              className="w-full px-4 py-3 text-sm rounded-lg bg-[#060B14] border border-slate-700 text-white placeholder:text-slate-500 focus:border-[#38BDF8] resize-y"
            />
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="text-slate-500">Examples:</span>
            {SAMPLE_SCAM_PROMPTS.map((s) => (
              <button
                key={s.label}
                type="button"
                onClick={() => setMessageText(s.text)}
                className="px-2.5 py-1 rounded-md border border-slate-800 bg-[#060B14] text-slate-300 hover:border-slate-600 cursor-pointer"
              >
                {s.label}
              </button>
            ))}
          </div>

          {imageFile ? (
            <div className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#060B14] border border-slate-800">
              <div className="flex items-center gap-3 min-w-0">
                <img src={imageFile.dataUrl} alt="Uploaded screenshot" className="w-12 h-12 rounded-md object-cover border border-slate-700" />
                <p className="text-sm text-slate-200 truncate">{imageFile.name}</p>
              </div>
              <button type="button" onClick={() => setImageFile(null)} className="p-1.5 text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <div className="border border-dashed border-slate-700 rounded-xl p-4 bg-[#060B14] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 text-xs text-slate-400">
                <Upload className="w-4 h-4 text-[#38BDF8] shrink-0" aria-hidden="true" />
                <span>Optional screenshot for OCR extraction (PNG, JPG, WEBP, GIF ≤ 5 MB)</span>
              </div>
              <label className="px-3 py-1.5 text-xs font-semibold text-white bg-[#101A2C] border border-slate-700 hover:border-slate-500 rounded-lg cursor-pointer whitespace-nowrap">
                Choose screenshot
                <input type="file" accept={ACCEPTED_IMAGES.join(',')} className="sr-only" onChange={(e) => handleImageUpload(e.target.files?.[0], false)} />
              </label>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{loading ? 'Analyzing...' : 'Analyze message'}</span>
            </button>
          </div>
        </form>
      )}

      {/* QR & Payment Scanner */}
      {activeTab === 'qr' && (
        <form onSubmit={runQrScan} className="bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-semibold text-white">Decode QR image or live camera feed</p>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-200 bg-[#060B14] border border-slate-700 hover:border-slate-500 rounded-lg cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>Upload QR image</span>
                <input type="file" accept={ACCEPTED_IMAGES.join(',')} className="sr-only" onChange={(e) => handleImageUpload(e.target.files?.[0], true)} />
              </label>
              <button
                type="button"
                onClick={cameraActive ? stopCamera : startCameraScan}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#101A2C] border border-slate-700 hover:border-[#38BDF8] rounded-lg cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-[#38BDF8]" />
                <span>{cameraActive ? 'Stop camera' : 'Scan with camera'}</span>
              </button>
            </div>
          </div>

          {cameraActive && (
            <div className="rounded-xl overflow-hidden border border-[#38BDF8]/40 bg-black max-w-sm">
              <video ref={videoRef} className="w-full h-56 object-cover" muted playsInline />
            </div>
          )}

          {qrDecodeNote && <p className="text-xs text-[#38BDF8]">{qrDecodeNote}</p>}

          <div className="space-y-1.5">
            <label htmlFor="cg-qr-payload" className="text-xs font-medium text-slate-300">Decoded QR content or payment URI</label>
            <input
              id="cg-qr-payload"
              type="text"
              value={qrPayload}
              onChange={(e) => setQrPayload(e.target.value)}
              placeholder="upi://pay?pa=... or https://..."
              className="w-full px-4 py-2.5 text-sm font-mono rounded-lg bg-[#060B14] border border-slate-700 text-white placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="cg-qr-ctx" className="text-xs font-medium text-slate-300">Context (optional)</label>
            <textarea
              id="cg-qr-ctx"
              rows={2}
              value={qrContext}
              onChange={(e) => setQrContext(e.target.value)}
              placeholder="e.g., Seller asked me to scan this and enter my UPI PIN to receive a refund..."
              className="w-full px-4 py-2.5 text-sm rounded-lg bg-[#060B14] border border-slate-700 text-white placeholder:text-slate-500"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/70">
            <button
              type="button"
              onClick={() => {
                setQrPayload('upi://pay?pa=refund-desk@okaxis&pn=Refund&am=4999&tn=EnterPINToReceive');
                setQrContext('Received on a marketplace asking me to enter my UPI PIN for a refund.');
              }}
              className="text-xs text-[#38BDF8] hover:underline cursor-pointer"
            >
              Load UPI refund lure example
            </button>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{loading ? 'Checking...' : 'Inspect QR payload'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Cross-Media Verification Engine */}
      {activeTab === 'cross-media' && (
        <form onSubmit={runCrossMediaScan} className="bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-5">
          <p className="text-sm text-slate-300 leading-relaxed">
            Pair a video clip (frames sampled locally) with an audio track to cross-check visual identity, voice cues, and timing consistency together.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="p-4 rounded-xl border border-dashed border-slate-700 bg-[#060B14] hover:border-[#38BDF8]/60 cursor-pointer space-y-1">
              <p className="text-sm font-semibold text-white">1. Upload video (MP4/WebM/MOV)</p>
              <p className="text-xs text-slate-400">
                {cmVideoName ? `${cmVideoName} · ${cmFrames.length} frames sampled` : 'Samples up to 4 keyframes in-browser'}
              </p>
              <input
                type="file"
                accept="video/*"
                className="sr-only"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  setError(null);
                  try {
                    const extracted = await extractVideoKeyframes(file, 4);
                    setCmFrames(extracted.frames);
                    setCmVideoName(file.name);
                  } catch (err) {
                    setError(err instanceof Error ? err.message : 'Could not read video frames.');
                  }
                }}
              />
            </label>

            <label className="p-4 rounded-xl border border-dashed border-slate-700 bg-[#060B14] hover:border-[#38BDF8]/60 cursor-pointer space-y-1">
              <p className="text-sm font-semibold text-white">2. Upload audio track (≤ 6 MB)</p>
              <p className="text-xs text-slate-400">
                {cmAudio ? cmAudio.name : 'MP3, WAV, M4A, AAC, OGG, or WebM'}
              </p>
              <input
                type="file"
                accept="audio/*,.mp3,.wav,.m4a,.aac,.ogg,.webm"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 6 * 1024 * 1024) {
                    setError('Audio exceeds the 6 MB limit.');
                    return;
                  }
                  const reader = new FileReader();
                  reader.onload = () => {
                    if (typeof reader.result === 'string') {
                      setCmAudio({ name: file.name, mime: file.type || 'audio/mpeg', dataUrl: reader.result });
                    }
                  };
                  reader.readAsDataURL(file);
                }}
              />
            </label>
          </div>

          <textarea
            rows={2}
            value={cmNotes}
            onChange={(e) => setCmNotes(e.target.value)}
            placeholder="Optional context (e.g., Executive announcement video claiming urgent wire transfer)..."
            className="w-full px-4 py-2.5 text-sm rounded-lg bg-[#060B14] border border-slate-700 text-white placeholder:text-slate-500"
          />

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] disabled:opacity-60 rounded-lg cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{loading ? 'Correlating streams...' : 'Verify cross-media'}</span>
            </button>
          </div>
        </form>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-2.5 p-4 rounded-xl bg-[#2A0E14] border border-[#F87171]/35 text-sm text-[#FCA5A5]">
          <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {matchedReport && activeTab === 'url' && (
        <div className="p-4 rounded-xl bg-[#2A150B] border border-[#FB923C]/40 text-sm text-[#FDBA74]">
          <p className="font-semibold">Matched Threat Intelligence entry</p>
          <p className="text-xs mt-1">{matchedReport.title} ({matchedReport.country}) · {matchedReport.status === 'verified' ? 'Verified threat' : 'Community report'}</p>
        </div>
      )}

      {quickReport && !result && activeTab === 'url' && (
        <div className="p-5 rounded-2xl bg-[#0B1220] border border-slate-800 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="font-mono text-sm font-semibold text-white break-all">{quickReport.hostname}</p>
            <span className="text-xs text-[#38BDF8]">Instant static breakdown</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div><span className="text-slate-400">HTTPS:</span> <span className="text-white">{quickReport.hasHttps ? 'Yes' : 'No'}</span></div>
            <div><span className="text-slate-400">Subdomains:</span> <span className="font-mono tabular-nums text-white">{quickReport.isIpLiteral ? 'Not applicable' : quickReport.subdomainCount}</span></div>
            <div><span className="text-slate-400">Lookalike:</span> <span className="text-white">{quickReport.lookalikeBrand || 'None detected'}</span></div>
            <div><span className="text-slate-400">Flags:</span> <span className="font-mono tabular-nums text-white">{quickReport.heuristicFlags.length}</span></div>
          </div>
        </div>
      )}

      {!loading && result && (
        <AnalysisResultView
          record={result}
          onToggleSave={(id) => {
            setResult((prev) => (prev && prev.id === id ? { ...prev, saved: !prev.saved } : prev));
            onToggleSave(id);
          }}
          onSubmitCommunityReport={onSubmitCommunityReport}
          onOpenIncidentResponse={onOpenIncidentResponse}
        />
      )}
    </div>
  );
}
