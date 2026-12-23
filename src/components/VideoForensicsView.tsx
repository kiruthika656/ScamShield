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
  Image as ImageIcon,
  RefreshCw,
  Download,
  FileText,
  Trash2,
  XCircle,
} from 'lucide-react';
import type { AnalysisRecord } from '../types';
import {
  MAX_VIDEO_FRAMES,
  decodeImageForInspection,
  extractVideoKeyframes,
  formatFileSize,
  validateMediaFile,
  type FaceDetectionStatus,
  type SampledVideoFrame,
  type ValidatedMediaKind,
} from '../lib/mediaForensics';
import {
  runVideoChangeCheck,
  type VideoChangeCheckResult,
} from '../lib/videoChangeCheck';
import {
  exportComparisonPng,
  exportEnhancedPng,
  exportForensicPdf,
} from '../lib/mediaExport';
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

export function VideoForensicsView({
  defaultLanguage,
  onSaveAnalysis,
  onToggleSave,
  onSubmitCommunityReport,
  onOpenIncidentResponse,
}: VideoForensicsViewProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  const [file, setFile] = useState<File | null>(null);
  const [mediaKind, setMediaKind] = useState<ValidatedMediaKind | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [sha256, setSha256] = useState<string>('');
  const [durationSec, setDurationSec] = useState<number>(0);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [frames, setFrames] = useState<SampledVideoFrame[]>([]);
  const [faceCrops, setFaceCrops] = useState<SampledVideoFrame[]>([]);
  const [faceDetectionStatus, setFaceDetectionStatus] = useState<FaceDetectionStatus | null>(null);
  const [activeFrameIdx, setActiveFrameIdx] = useState<number>(0);
  const [extracting, setExtracting] = useState(false);
  const [changeCheck, setChangeCheck] = useState<VideoChangeCheckResult | null>(null);
  const [changeCheckLoading, setChangeCheckLoading] = useState(false);
  const [changeCheckError, setChangeCheckError] = useState<string | null>(null);
  const changeCheckRunIdRef = useRef(0);

  const analysisAbortRef = useRef<AbortController | null>(null);
  const analysisTimedOutRef = useRef(false);
  const analysisTimerRef = useRef<number | null>(null);
  const [contextNote, setContextNote] = useState('');
  const [language, setLanguage] = useState(defaultLanguage);
  const [loading, setLoading] = useState(false);
  const [analysisStage, setAnalysisStage] = useState<'' | 'preparing' | 'inspecting' | 'finalizing'>('');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [cancelMessage, setCancelMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisRecord | null>(null);

  // Client-side visual enhancement & comparison state
  const [brightness, setBrightness] = useState(105);
  const [contrast, setContrast] = useState(112);
  const [saturate, setSaturate] = useState(104);
  const [blurNoise, setBlurNoise] = useState(0);
  const [showCropGuide, setShowCropGuide] = useState(false);
  const [splitPct, setSplitPct] = useState(50);

  // Optional user-supplied reference comparison
  const refInputRef = useRef<HTMLInputElement | null>(null);
  const cmpUploadedVideoRef = useRef<HTMLVideoElement | null>(null);
  const cmpRefVideoRef = useRef<HTMLVideoElement | null>(null);
  const syncingCmpRef = useRef(false);
  const [refMeta, setRefMeta] = useState<{
    name: string;
    kind: ValidatedMediaKind;
    url: string;
    sizeBytes: number;
    durationSec: number;
    width: number;
    height: number;
    sha256: string;
  } | null>(null);
  const [refLoading, setRefLoading] = useState(false);
  const [refError, setRefError] = useState<string | null>(null);
  const [compareTimeSec, setCompareTimeSec] = useState(0);

  // Client-side export state
  const [exportingKind, setExportingKind] = useState<null | 'enhanced' | 'comparison' | 'pdf'>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    };
  }, [mediaUrl]);

  useEffect(() => {
    return () => {
      if (refMeta?.url) URL.revokeObjectURL(refMeta.url);
    };
  }, [refMeta]);

  useEffect(() => {
    return () => {
      if (analysisAbortRef.current) {
        analysisAbortRef.current.abort();
        analysisAbortRef.current = null;
      }
      if (analysisTimerRef.current !== null) {
        window.clearInterval(analysisTimerRef.current);
        analysisTimerRef.current = null;
      }
    };
  }, []);

  const updateSplitFromClientX = (clientX: number) => {
    const rect = splitContainerRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const pct = ((clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.max(5, Math.min(95, Math.round(pct))));
  };

  useEffect(() => {
    if (!draggingSplit) return;
    const handleMove = (e: PointerEvent) => {
      updateSplitFromClientX(e.clientX);
    };
    const handleUp = () => setDraggingSplit(false);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    window.addEventListener('pointercancel', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
      window.removeEventListener('pointercancel', handleUp);
    };
  }, [draggingSplit]);

  const filterCss = useMemo(() => {
    const blurPart = blurNoise > 0 ? ` blur(${blurNoise.toFixed(1)}px)` : '';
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

  const stopAnalysisTimer = () => {
    if (analysisTimerRef.current !== null) {
      window.clearInterval(analysisTimerRef.current);
      analysisTimerRef.current = null;
    }
  };

  const handleCancelAnalysis = () => {
    if (!analysisAbortRef.current) return;
    analysisTimedOutRef.current = false;
    analysisAbortRef.current.abort();
    analysisAbortRef.current = null;
    stopAnalysisTimer();
    setLoading(false);
    setAnalysisStage('');
    setCancelMessage('Analysis cancelled. No result was saved.');
    setError(null);
  };

  const clearLoadedMedia = () => {
    if (analysisAbortRef.current) {
      analysisTimedOutRef.current = false;
      analysisAbortRef.current.abort();
      analysisAbortRef.current = null;
    }
    stopAnalysisTimer();
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    setFile(null);
    setMediaKind(null);
    setMediaUrl(null);
    setSha256('');
    setDurationSec(0);
    setDimensions(null);
    setFrames([]);
    setFaceCrops([]);
    setFaceDetectionStatus(null);
    setActiveFrameIdx(0);
    changeCheckRunIdRef.current += 1;
    setChangeCheck(null);
    setChangeCheckLoading(false);
    setChangeCheckError(null);
    setLoading(false);
    setAnalysisStage('');
    setElapsedSec(0);
    setCancelMessage(null);
    setResult(null);
    setError(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleMediaFile = async (selected: File | undefined) => {
    if (!selected) return;
    if (fileInputRef.current) fileInputRef.current.value = '';

    const check = validateMediaFile(selected);
    if (!check.ok) {
      setError(check.error);
      return;
    }

    if (analysisAbortRef.current) {
      analysisTimedOutRef.current = false;
      analysisAbortRef.current.abort();
      analysisAbortRef.current = null;
    }
    stopAnalysisTimer();
    setLoading(false);
    setAnalysisStage('');
    setCancelMessage(null);
    setError(null);
    setResult(null);
    setExtracting(true);

    try {
      const hashPromise = selected.arrayBuffer().then((buf) => sha256Hex(buf));

      if (check.kind === 'image') {
        const [hash, decoded] = await Promise.all([
          hashPromise,
          decodeImageForInspection(selected),
        ]);
        if (mediaUrl) URL.revokeObjectURL(mediaUrl);
        const nextUrl = URL.createObjectURL(selected);
        setFile(selected);
        setMediaKind('image');
        setMediaUrl(nextUrl);
        setSha256(hash);
        setDurationSec(0);
        setDimensions({ width: decoded.width, height: decoded.height });
        setFrames([decoded.frame]);
        setFaceCrops([]);
        setFaceDetectionStatus(null);
        setActiveFrameIdx(0);
        changeCheckRunIdRef.current += 1;
        setChangeCheck(null);
        setChangeCheckLoading(false);
        setChangeCheckError(null);
      } else {
        const [hash, extracted] = await Promise.all([
          hashPromise,
          extractVideoKeyframes(selected, MAX_VIDEO_FRAMES),
        ]);
        if (mediaUrl) URL.revokeObjectURL(mediaUrl);
        const nextUrl = URL.createObjectURL(selected);
        setFile(selected);
        setMediaKind('video');
        setMediaUrl(nextUrl);
        setSha256(hash);
        setDurationSec(extracted.durationSec);
        setDimensions({ width: extracted.width, height: extracted.height });
        setFrames(extracted.frames);
        setFaceCrops(extracted.faceCrops);
        setFaceDetectionStatus(extracted.faceDetectionStatus);
        setActiveFrameIdx(0);

        // Run code-based 0.25s sudden visual change & frozen frame check in-browser (no AI)
        const thisRunId = ++changeCheckRunIdRef.current;
        setChangeCheck(null);
        setChangeCheckError(null);
        setChangeCheckLoading(true);
        void runVideoChangeCheck(selected, extracted.durationSec)
          .then((res) => {
            if (changeCheckRunIdRef.current !== thisRunId) return;
            setChangeCheck(res);
          })
          .catch((err) => {
            if (changeCheckRunIdRef.current !== thisRunId) return;
            setChangeCheckError(
              err instanceof Error ? err.message : 'Unable to run local sudden-change check.'
            );
          })
          .finally(() => {
            if (changeCheckRunIdRef.current === thisRunId) {
              setChangeCheckLoading(false);
            }
          });
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'This file appears to be damaged or unreadable in your browser.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleDropFile = (e: React.DragEvent<HTMLElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);
    const dropped = e.dataTransfer.files?.[0];
    if (!dropped) {
      setError('No readable file was dropped. Please try again.');
      return;
    }
    void handleMediaFile(dropped);
  };

  const clearReferenceMedia = () => {
    if (refMeta?.url) URL.revokeObjectURL(refMeta.url);
    setRefMeta(null);
    setRefError(null);
    setCompareTimeSec(0);
    if (refInputRef.current) refInputRef.current.value = '';
  };

  const handleReferenceFile = async (selected: File | undefined) => {
    if (!selected) return;
    if (refInputRef.current) refInputRef.current.value = '';

    const check = validateMediaFile(selected);
    if (!check.ok) {
      setRefError(check.error);
      return;
    }

    setRefError(null);
    setRefLoading(true);
    const nextUrl = URL.createObjectURL(selected);
    try {
      const hashPromise = selected.arrayBuffer().then((buf) => sha256Hex(buf));
      let dur = 0;
      let w = 0;
      let h = 0;

      if (check.kind === 'image') {
        const img = await new Promise<HTMLImageElement>((resolve, reject) => {
          const el = new Image();
          const timer = window.setTimeout(() => {
            reject(new Error(`Timed out reading reference image "${selected.name}".`));
          }, 8000);
          el.onload = () => {
            window.clearTimeout(timer);
            resolve(el);
          };
          el.onerror = () => {
            window.clearTimeout(timer);
            reject(new Error(`Reference image "${selected.name}" appears to be damaged or unreadable.`));
          };
          el.src = nextUrl;
        });
        w = img.naturalWidth;
        h = img.naturalHeight;
        if (!w || !h) {
          throw new Error(`Reference image "${selected.name}" has no readable dimensions.`);
        }
      } else {
        const tempVideo = document.createElement('video');
        tempVideo.preload = 'metadata';
        tempVideo.muted = true;
        tempVideo.src = nextUrl;
        await new Promise<void>((resolve, reject) => {
          const timer = window.setTimeout(() => {
            reject(new Error(`Timed out reading reference video "${selected.name}".`));
          }, 8000);
          tempVideo.onloadedmetadata = () => {
            window.clearTimeout(timer);
            dur = Number.isFinite(tempVideo.duration) ? tempVideo.duration : 0;
            w = tempVideo.videoWidth || 0;
            h = tempVideo.videoHeight || 0;
            resolve();
          };
          tempVideo.onerror = () => {
            window.clearTimeout(timer);
            reject(new Error(`Reference video "${selected.name}" appears to be damaged or use an unsupported codec.`));
          };
        });
        tempVideo.removeAttribute('src');
        tempVideo.load();
        if (!w || !h || dur <= 0) {
          throw new Error(`Reference video "${selected.name}" has no valid video track or duration.`);
        }
      }

      const hash = await hashPromise;
      if (refMeta?.url) URL.revokeObjectURL(refMeta.url);
      setRefMeta({
        name: selected.name,
        kind: check.kind,
        url: nextUrl,
        sizeBytes: selected.size,
        durationSec: dur,
        width: w,
        height: h,
        sha256: hash,
      });
      setCompareTimeSec(check.kind === 'video' && mediaKind === 'video' && frames[activeFrameIdx] ? frames[activeFrameIdx].timestampSec : 0);
    } catch (err) {
      URL.revokeObjectURL(nextUrl);
      setRefError(
        err instanceof Error
          ? err.message
          : 'Could not read the reference file metadata.'
      );
    } finally {
      setRefLoading(false);
    }
  };

  const seekBothComparisonVideos = (targetSec: number) => {
    const maxShared = Math.max(durationSec || 0, refMeta?.durationSec || 0);
    const clamped = Math.max(0, Math.min(maxShared, targetSec));
    setCompareTimeSec(clamped);
    syncingCmpRef.current = true;
    if (cmpUploadedVideoRef.current && durationSec > 0) {
      cmpUploadedVideoRef.current.currentTime = Math.min(durationSec, clamped);
    }
    if (cmpRefVideoRef.current && refMeta && refMeta.durationSec > 0) {
      cmpRefVideoRef.current.currentTime = Math.min(refMeta.durationSec, clamped);
    }
    window.setTimeout(() => {
      syncingCmpRef.current = false;
    }, 100);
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
    if (!file || frames.length === 0 || !mediaKind) {
      setError('Upload an image or video and wait for loading to finish first.');
      return;
    }

    if (analysisAbortRef.current) {
      analysisAbortRef.current.abort();
    }
    stopAnalysisTimer();

    const controller = new AbortController();
    analysisAbortRef.current = controller;
    analysisTimedOutRef.current = false;
    const timeoutId = window.setTimeout(() => {
      analysisTimedOutRef.current = true;
      controller.abort();
    }, 90_000);

    const startedAt = Date.now();
    setElapsedSec(0);
    setCancelMessage(null);
    setError(null);
    setResult(null);
    setLoading(true);
    setAnalysisStage('preparing');

    analysisTimerRef.current = window.setInterval(() => {
      setElapsedSec((Date.now() - startedAt) / 1000);
    }, 100);

    try {
      const payload = {
        mediaKind,
        frames: frames.map((f) => ({
          timestampSec: f.timestampSec,
          mimeType: f.mimeType,
          dataUrl: f.dataUrl,
        })),
        ...(mediaKind === 'video'
          ? {
              faceCrops: faceCrops.map((c) => ({
                timestampSec: c.timestampSec,
                mimeType: c.mimeType,
                dataUrl: c.dataUrl,
              })),
              faceDetectionStatus: faceDetectionStatus ?? 'unsupported',
            }
          : {}),
        metadata: {
          fileName: file.name,
          durationSec: mediaKind === 'video' ? durationSec : 0,
          width: dimensions?.width || 0,
          height: dimensions?.height || 0,
          fileSizeBytes: file.size,
          sha256,
        },
        notes: contextNote.trim(),
        language,
      };

      setAnalysisStage('inspecting');
      const response = await fetch('/api/analyze/video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify(payload),
      });

      if (controller.signal.aborted) return;

      setAnalysisStage('finalizing');
      const data = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(
          data && typeof data.error === 'string' && data.error.trim()
            ? data.error
            : `Server returned an error (HTTP ${response.status}). No result was created.`
        );
      }

      if (
        !data ||
        typeof data.verdict !== 'string' ||
        typeof data.summary !== 'string' ||
        !data.summary.trim()
      ) {
        throw new Error('The server returned an incomplete analysis response. No result was created.');
      }

      const allowedVerdicts = new Set(['Likely Authentic', 'Potentially Manipulated', 'Inconclusive']);
      const validVerdict = allowedVerdicts.has(data.verdict) ? data.verdict : undefined;
      const noFaceFound =
        mediaKind === 'video' &&
        (data.faceVisible === false || /no face found, deepfake check not possible/i.test(data.summary));
      const riskScore =
        !noFaceFound && typeof data.riskScore === 'number' && Number.isFinite(data.riskScore)
          ? Math.max(0, Math.min(100, Math.round(data.riskScore)))
          : undefined;
      const confidence =
        !noFaceFound && typeof data.confidence === 'number' && Number.isFinite(data.confidence)
          ? Math.max(0, Math.min(100, Math.round(data.confidence)))
          : undefined;

      const framesChecked =
        typeof data.framesChecked === 'number' && Number.isFinite(data.framesChecked)
          ? Math.max(0, Math.round(data.framesChecked))
          : undefined;
      const faceCropsChecked =
        typeof data.faceCropsChecked === 'number' && Number.isFinite(data.faceCropsChecked)
          ? Math.max(0, Math.round(data.faceCropsChecked))
          : undefined;

      const record: AnalysisRecord = {
        id: createId(mediaKind === 'image' ? 'img' : 'vid'),
        inputType: mediaKind === 'image' ? 'image' : 'video',
        inputLabel: file.name,
        inputPreview:
          mediaKind === 'image'
            ? `${dimensions ? `${dimensions.width}×${dimensions.height} · ` : ''}${formatFileSize(file.size)} · image upload`
            : `${dimensions ? `${dimensions.width}×${dimensions.height} · ` : ''}${formatTimestamp(durationSec)} · ${framesChecked ?? frames.length} frames checked${
                faceCropsChecked ? ` · ${faceCropsChecked} face close-ups` : ''
              }`,
        riskLevel:
          noFaceFound || (validVerdict === 'Inconclusive' && (!data.riskLevel || data.riskLevel === 'Low'))
            ? 'Inconclusive'
            : data.riskLevel || (riskScore !== undefined ? getRiskFromScore(riskScore) : 'Inconclusive'),
        riskScore,
        confidence,
        verdict: validVerdict,
        category: typeof data.category === 'string' && data.category.trim() ? data.category.trim() : '',
        summary: data.summary.trim(),
        warningSigns: Array.isArray(data.warningSigns) ? data.warningSigns : [],
        forensicObservations: Array.isArray(data.forensicObservations) ? data.forensicObservations : [],
        suspiciousSegments: Array.isArray(data.suspiciousSegments) ? data.suspiciousSegments : [],
        recommendedActions: Array.isArray(data.recommendedActions) ? data.recommendedActions : [],
        confidenceNote: typeof data.confidenceNote === 'string' ? data.confidenceNote.trim() : '',
        checksPerformed: Array.isArray(data.checksPerformed) ? data.checksPerformed : undefined,
        framesChecked,
        faceCropsChecked,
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
      if (err instanceof DOMException && err.name === 'AbortError') {
        if (analysisTimedOutRef.current) {
          setError('Analysis timed out after 90 seconds. No result was created. Please try again.');
        }
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to complete analysis right now. No result was created.'
      );
    } finally {
      window.clearTimeout(timeoutId);
      if (analysisAbortRef.current === controller) {
        analysisAbortRef.current = null;
        stopAnalysisTimer();
        setLoading(false);
        setAnalysisStage('');
      }
    }
  };

  const activeFrame = frames[activeFrameIdx];
  const studioSrc = mediaKind === 'image' && mediaUrl ? mediaUrl : activeFrame?.dataUrl || null;
  const studioSourceLabel =
    mediaKind === 'image'
      ? `Uploaded image${dimensions ? ` · ${dimensions.width} × ${dimensions.height}` : ''}`
      : activeFrame
      ? `Selected video frame · ${formatTimestamp(activeFrame.timestampSec)}`
      : null;
  const hashMatches = refMeta && sha256 && refMeta.sha256 === sha256;

  const handleExportEnhancedPng = async () => {
    if (!file || !studioSrc) {
      setExportError('Upload an image or video first to export an enhanced PNG.');
      return;
    }
    setExportError(null);
    setExportNotice(null);
    setExportingKind('enhanced');
    try {
      await exportEnhancedPng({
        src: studioSrc,
        fileName: file.name,
        enhancements: { brightness, contrast, saturate, blurNoise },
        frameLabel: mediaKind === 'video' && activeFrame ? `frame-${formatTimestamp(activeFrame.timestampSec)}` : undefined,
      });
      setExportNotice('Enhanced PNG downloaded (crop guide excluded; original file unchanged).');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export enhanced PNG.');
    } finally {
      setExportingKind(null);
    }
  };

  const handleExportComparisonPng = async () => {
    if (!file || !studioSrc) {
      setExportError('Upload an image or video first to export a comparison PNG.');
      return;
    }
    setExportError(null);
    setExportNotice(null);
    setExportingKind('comparison');
    try {
      await exportComparisonPng({
        src: studioSrc,
        fileName: file.name,
        enhancements: { brightness, contrast, saturate, blurNoise },
        sourceLabel: studioSourceLabel || undefined,
      });
      setExportNotice('Before / After comparison PNG downloaded (crop guide excluded; original file unchanged).');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to export comparison PNG.');
    } finally {
      setExportingKind(null);
    }
  };

  const handleExportPdf = async () => {
    if (!file || !mediaKind || !studioSrc) {
      setExportError('Upload an image or video first to generate a PDF report.');
      return;
    }
    setExportError(null);
    setExportNotice(null);
    setExportingKind('pdf');
    try {
      await exportForensicPdf({
        fileName: file.name,
        fileSizeBytes: file.size,
        mediaKind,
        width: dimensions?.width || 0,
        height: dimensions?.height || 0,
        durationSec: mediaKind === 'video' ? durationSec : 0,
        sha256,
        studioSrc,
        selectedFrameTimestampSec: mediaKind === 'video' && activeFrame ? activeFrame.timestampSec : undefined,
        frames,
        enhancements: { brightness, contrast, saturate, blurNoise },
        result,
        reference: refMeta
          ? {
              name: refMeta.name,
              kind: refMeta.kind,
              sizeBytes: refMeta.sizeBytes,
              durationSec: refMeta.durationSec,
              width: refMeta.width,
              height: refMeta.height,
              sha256: refMeta.sha256,
              hashMatches: Boolean(hashMatches),
            }
          : null,
      });
      setExportNotice(
        result
          ? 'PDF forensic report downloaded.'
          : 'PDF report downloaded (notes that no analysis has been run yet).'
      );
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Failed to generate PDF report.');
    } finally {
      setExportingKind(null);
    }
  };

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
          <div className="space-y-3">
            <div
              onDragEnter={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingFile(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setIsDraggingFile(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  setIsDraggingFile(false);
                }
              }}
              onDrop={handleDropFile}
              className={`rounded-xl border border-dashed transition-colors ${
                isDraggingFile
                  ? 'border-[#38BDF8] bg-[#0E2447]/70'
                  : 'border-slate-700 bg-[#060B14] hover:border-[#38BDF8]/60 hover:bg-[#101A2C]/60'
              }`}
            >
              <label
                htmlFor="video-file-input"
                className="flex flex-col items-center justify-center gap-2.5 px-4 py-7 cursor-pointer text-center"
              >
                <Upload className={`w-6 h-6 ${isDraggingFile ? 'text-cyan-300' : 'text-[#38BDF8]'}`} aria-hidden="true" />
                <div className="space-y-0.5 max-w-full">
                  <p className="text-sm font-semibold text-white truncate px-2">
                    {extracting
                      ? 'Reading and validating media…'
                      : isDraggingFile
                      ? 'Drop file to upload'
                      : file
                      ? file.name
                      : 'Drag & drop an image or video here'}
                  </p>
                  <p className="text-xs text-slate-400">
                    JPG, PNG, WEBP, MP4, MOV, or WEBM · max 45 MB · processed in-browser
                  </p>
                </div>
              </label>
              <input
                ref={fileInputRef}
                id="video-file-input"
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.mp4,.mov,.webm,image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
                className="sr-only"
                onChange={(e) => void handleMediaFile(e.target.files?.[0])}
              />
            </div>

            {file && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={extracting || loading}
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#060B14] border border-slate-700 hover:border-[#38BDF8]/60 hover:bg-[#101A2C] rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Replace file</span>
                </button>
                <button
                  type="button"
                  disabled={extracting || loading}
                  onClick={clearLoadedMedia}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#FCA5A5] bg-[#2A0E14]/70 border border-[#F87171]/35 hover:bg-[#3F131C] rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            )}
          </div>

          {file && (
            <div className="grid grid-cols-2 gap-3 text-xs border-y border-slate-800/80 py-3">
              <div className="col-span-2">
                <p className="text-slate-400">File name</p>
                <p className="text-slate-100 font-medium break-all mt-0.5" title={file.name}>
                  {file.name}
                </p>
              </div>
              <div>
                <p className="text-slate-400">File size</p>
                <p className="font-mono tabular-nums text-slate-100 mt-0.5">
                  {formatFileSize(file.size)}
                </p>
              </div>
              <div>
                <p className="text-slate-400">Resolution</p>
                <p className="font-mono tabular-nums text-slate-100 mt-0.5">
                  {dimensions ? `${dimensions.width} × ${dimensions.height}` : 'Reading…'}
                </p>
              </div>
              {mediaKind === 'video' && (
                <div>
                  <p className="text-slate-400">Duration</p>
                  <p className="font-mono tabular-nums text-slate-100 mt-0.5">
                    {durationSec > 0 ? formatTimestamp(durationSec) : 'Reading…'}
                  </p>
                </div>
              )}
              <div>
                <p className="text-slate-400">Type</p>
                <p className="font-mono text-slate-100 mt-0.5 uppercase">
                  {mediaKind === 'image' ? 'Image' : 'Video'}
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

          {cancelMessage && !loading && !error && (
            <div role="status" className="flex items-start gap-2 p-3 rounded-lg bg-[#0E1E38] border border-cyan-500/35 text-xs text-cyan-200">
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-cyan-300" aria-hidden="true" />
              <span>{cancelMessage}</span>
            </div>
          )}

          {error && (
            <div role="alert" className="flex items-start gap-2 p-3 rounded-lg bg-[#2A0E14] border border-[#F87171]/35 text-xs text-[#FCA5A5]">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {loading ? (
            <div
              role="status"
              aria-live="polite"
              className="rounded-xl border border-cyan-500/35 bg-[#07132A] p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-2 font-semibold text-white">
                  <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8]" aria-hidden="true" />
                  <span>
                    {analysisStage === 'preparing'
                      ? `Preparing ${
                          mediaKind === 'image'
                            ? 'image'
                            : `${frames.length} video keyframes${faceCrops.length > 0 ? ` + ${faceCrops.length} face close-ups` : ''}`
                        }…`
                      : analysisStage === 'finalizing'
                      ? 'Validating server response…'
                      : mediaKind === 'image'
                      ? 'Checking image on server…'
                      : `Comparing ${frames.length} sampled keyframes${faceCrops.length > 0 ? ` + ${faceCrops.length} face close-ups` : ''} on server…`}
                  </span>
                </span>
                <span className="font-mono tabular-nums text-cyan-300 shrink-0">
                  {Math.floor(elapsedSec)}s / 90s
                </span>
              </div>

              <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#38BDF8] transition-all duration-300"
                  style={{
                    width:
                      analysisStage === 'preparing'
                        ? '22%'
                        : analysisStage === 'finalizing'
                        ? '88%'
                        : '62%',
                  }}
                />
              </div>

              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] text-slate-400">
                  Elapsed: {elapsedSec.toFixed(1)}s · Lip-sync &amp; audio are not checked in this scan.
                </p>
                <button
                  type="button"
                  onClick={handleCancelAnalysis}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#FCA5A5] bg-[#2A0E14] border border-[#F87171]/40 hover:bg-[#3F131C] rounded-lg transition-colors cursor-pointer shrink-0"
                >
                  <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              </div>
            </div>
          ) : (
            <button
              type="submit"
              disabled={extracting || frames.length === 0}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] disabled:bg-slate-800 disabled:text-slate-500 rounded-lg transition-colors cursor-pointer"
            >
              {extracting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  <span>Reading media locally…</span>
                </>
              ) : (
                <>
                  {mediaKind === 'image' ? (
                    <ImageIcon className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Film className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>
                    {mediaKind === 'image' ? 'Analyze image authenticity' : 'Analyze video authenticity'}
                  </span>
                </>
              )}
            </button>
          )}

          <p className="text-[11px] text-slate-400 leading-relaxed flex items-start gap-2">
            <Info className="w-3.5 h-3.5 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              {mediaKind === 'image'
                ? 'A resized inspection copy of your image is sent to the server for visual checking and is not stored. Lip-sync and audio are not checked.'
                : `Up to ${MAX_VIDEO_FRAMES} sampled keyframes (max 480 px wide, plus up to 6 face close-ups when a face is detected) are extracted in your browser and sent to the server for visual checking without storing your video. Lip-sync and audio are not checked.`}
            </span>
          </p>
        </form>

        {/* Video Preview & Sampled Keyframe Strip */}
        <div className="lg:col-span-7 bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-white">Preview &amp; sampled keyframes</h2>
            {frames.length > 0 && (
              <span className="text-xs font-mono tabular-nums text-slate-400">
                {frames.length} frame{frames.length === 1 ? '' : 's'} sampled
                {mediaKind === 'video' && faceCrops.length > 0
                  ? ` · ${faceCrops.length} face close-up${faceCrops.length === 1 ? '' : 's'}`
                  : ''}
              </span>
            )}
          </div>

          {mediaUrl && mediaKind === 'video' ? (
            <video
              ref={videoRef}
              src={mediaUrl}
              controls
              onError={() => {
                setError('Playback failed: this video file may be damaged or use an unsupported codec.');
              }}
              className="w-full max-h-[320px] rounded-xl bg-black border border-slate-800"
            />
          ) : mediaUrl && mediaKind === 'image' ? (
            <div className="rounded-xl bg-black border border-slate-800 overflow-hidden flex items-center justify-center max-h-[320px]">
              <img
                src={mediaUrl}
                alt={file?.name || 'Uploaded image preview'}
                className="w-full max-h-[320px] object-contain"
              />
            </div>
          ) : (
            <div className="aspect-video rounded-xl bg-[#060B14] border border-slate-800 flex flex-col items-center justify-center gap-2 text-slate-500 p-6 text-center">
              <div className="flex items-center gap-2 text-slate-600">
                <ImageIcon className="w-7 h-7" aria-hidden="true" />
                <Play className="w-7 h-7" aria-hidden="true" />
              </div>
              <p className="text-sm text-slate-400">
                Drop or select a JPG, PNG, WEBP, MP4, MOV, or WEBM file to preview
              </p>
            </div>
          )}

          {mediaKind === 'video' && frames.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">Click any sampled keyframe to jump to that moment and inspect it in the comparison studio below.</p>
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2 max-h-[260px] overflow-y-auto pr-1">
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
                    <span className="block px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-slate-300 bg-[#060B14]">
                      {formatTimestamp(frame.timestampSec)}
                    </span>
                  </button>
                ))}
              </div>

              {faceCrops.length > 0 ? (
                <div className="pt-2 border-t border-slate-800/80 space-y-2">
                  <p className="text-xs text-slate-400">
                    Detected face close-ups ({faceCrops.length}) sent with full frames for edge, eye, teeth, and lighting checks:
                  </p>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {faceCrops.map((crop, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleSeek(crop.timestampSec)}
                        className="rounded-lg overflow-hidden border border-slate-800 hover:border-[#38BDF8] text-left transition-colors cursor-pointer"
                      >
                        <img
                          src={crop.dataUrl}
                          alt={`Face close-up at ${formatTimestamp(crop.timestampSec)}`}
                          className="w-full aspect-square object-cover bg-black"
                        />
                        <span className="block px-1.5 py-0.5 text-[10px] font-mono tabular-nums text-cyan-300 bg-[#060B14]">
                          {formatTimestamp(crop.timestampSec)}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : faceDetectionStatus === 'none_detected' ? (
                <p className="text-[11px] text-slate-400 pt-1">
                  No face detected in the sampled frames — only full frames will be sent.
                </p>
              ) : faceDetectionStatus === 'unsupported' ? (
                <p className="text-[11px] text-slate-400 pt-1">
                  Automatic face close-up detection is not supported in this browser — full frames will still be checked.
                </p>
              ) : null}
            </div>
          )}
        </div>
      </section>

      {/* Real-Timestamp Video Timeline (local code check + optional AI flags) & Result */}
      {((mediaKind === 'video' && durationSec > 0) || result) && (
        <section className="space-y-5">
          {mediaKind === 'video' && durationSec > 0 && (() => {
            const flaggedSegments = (result?.suspiciousSegments || [])
              .filter((s) => typeof s.timestampSec === 'number' && Number.isFinite(s.timestampSec))
              .map((s) => ({
                ...s,
                clampedSec: Math.max(0, Math.min(durationSec, s.timestampSec)),
              }))
              .sort((a, b) => a.clampedSec - b.clampedSec);
            const suddenChanges = changeCheck?.suddenChanges || [];
            const frozenSegments = changeCheck?.frozenSegments || [];

            return (
              <div className="neon-card rounded-2xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="font-semibold text-white">Video timeline</span>
                    <span className="inline-flex items-center gap-1.5 text-slate-300">
                      <span className="w-2.5 h-2.5 rounded-sm bg-blue-500 inline-block" aria-hidden="true" />
                      <span>Not flagged</span>
                    </span>
                    {result && (
                      <span className="inline-flex items-center gap-1.5 text-slate-300">
                        <span className="w-2.5 h-2.5 rounded-sm bg-rose-500 inline-block" aria-hidden="true" />
                        <span>AI flagged</span>
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 text-amber-200">
                      <span className="w-2.5 h-2.5 rounded-sm bg-amber-400 inline-block" aria-hidden="true" />
                      <span>Sudden visual change (no AI)</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 text-violet-200">
                      <span className="w-2.5 h-2.5 rounded-sm bg-violet-400 inline-block" aria-hidden="true" />
                      <span>Frozen / repeated frames</span>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    {result && (
                      <span className={`font-semibold ${flaggedSegments.length > 0 ? 'text-rose-300' : 'text-blue-300'}`}>
                        {flaggedSegments.length} AI flagged
                      </span>
                    )}
                    {changeCheckLoading ? (
                      <span className="inline-flex items-center gap-1.5 text-amber-200">
                        <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
                        <span>Checking every 0.25s…</span>
                      </span>
                    ) : changeCheck ? (
                      <span className="font-mono tabular-nums text-amber-200">
                        {suddenChanges.length} sudden · {frozenSegments.length} frozen
                      </span>
                    ) : null}
                  </div>
                </div>

                {/* Uniform-height real-timestamp timeline track (no decorative bars) */}
                <div className="space-y-1.5">
                  <div
                    role="region"
                    aria-label="Video analysis timeline"
                    className="relative h-10 rounded-lg bg-[#040B1D] border border-slate-800 px-3 flex items-center"
                  >
                    {/* Base uniform blue bar representing unflagged video duration */}
                    <div className="relative w-full h-3 rounded-full bg-blue-500/80">
                      {/* Frozen / repeated frame spans (violet, code-based local check) */}
                      {frozenSegments.map((fz, i) => {
                        const leftPct = Math.max(0, Math.min(100, (fz.startSec / durationSec) * 100));
                        const widthPct = Math.max(
                          1.2,
                          Math.min(100 - leftPct, (Math.max(0.25, fz.durationSec) / durationSec) * 100)
                        );
                        return (
                          <button
                            key={`frozen-${i}`}
                            type="button"
                            title={`Frozen / repeated frames: ${formatTimestamp(fz.startSec)} – ${formatTimestamp(fz.endSec)} (${fz.repeatedCount} repeat${fz.repeatedCount === 1 ? '' : 's'})`}
                            aria-label={`Jump to frozen or repeated frames from ${formatTimestamp(fz.startSec)} to ${formatTimestamp(fz.endSec)}`}
                            onClick={() => handleSeek(fz.startSec)}
                            style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                            className="absolute top-0 h-3 rounded-sm bg-violet-400/90 hover:bg-violet-300 border border-violet-200/70 transition-colors cursor-pointer z-[5]"
                          />
                        );
                      })}

                      {/* Uniform blue tick marks for actual sampled keyframes */}
                      {frames.map((frame, idx) => {
                        const pct = Math.max(0, Math.min(100, (frame.timestampSec / durationSec) * 100));
                        const isNearFlagged = flaggedSegments.some(
                          (s) => Math.abs(s.clampedSec - frame.timestampSec) <= Math.max(0.25, durationSec * 0.02)
                        );
                        if (isNearFlagged) return null;
                        return (
                          <button
                            key={`kf-${idx}`}
                            type="button"
                            title={`Sampled frame at ${formatTimestamp(frame.timestampSec)} (not flagged)`}
                            aria-label={`Jump to unflagged sampled frame at ${formatTimestamp(frame.timestampSec)}`}
                            onClick={() => handleSeek(frame.timestampSec)}
                            style={{ left: `${pct}%` }}
                            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2 h-5 rounded-sm bg-blue-400 hover:bg-blue-200 border border-[#040B1D] transition-colors cursor-pointer"
                          />
                        );
                      })}

                      {/* Clickable amber marks for code-based Sudden visual changes (no AI) */}
                      {suddenChanges.map((chg, i) => {
                        const pct = Math.max(0, Math.min(100, (chg.timestampSec / durationSec) * 100));
                        return (
                          <button
                            key={`sudden-${i}`}
                            type="button"
                            title={`${formatTimestamp(chg.timestampSec)} · Sudden visual change (${chg.changedArea}, pixel ${(chg.pixelDiff * 100).toFixed(0)}%, histogram ${(chg.histDiff * 100).toFixed(0)}%)`}
                            aria-label={`Jump to sudden visual change at ${formatTimestamp(chg.timestampSec)} in ${chg.changedArea}`}
                            onClick={() => handleSeek(chg.timestampSec)}
                            style={{ left: `${pct}%` }}
                            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-6 rounded-sm bg-amber-400 hover:bg-amber-300 border border-slate-950 shadow-[0_0_8px_rgba(251,191,36,0.75)] transition-transform hover:scale-110 cursor-pointer z-[8]"
                          />
                        );
                      })}

                      {/* Clickable red marks positioned at exact real AI-flagged timestamps */}
                      {flaggedSegments.map((seg, i) => {
                        const pct = Math.max(0, Math.min(100, (seg.clampedSec / durationSec) * 100));
                        const concernText = seg.severity ? `${seg.severity} concern` : 'concern level unavailable';
                        return (
                          <button
                            key={`flag-${i}`}
                            type="button"
                            title={`${formatTimestamp(seg.clampedSec)} · ${seg.label || 'Flagged segment'} (${concernText})`}
                            aria-label={`Jump to flagged timestamp ${formatTimestamp(seg.clampedSec)}: ${seg.label || 'Flagged segment'}, ${concernText}`}
                            onClick={() => handleSeek(seg.clampedSec)}
                            style={{ left: `${pct}%` }}
                            className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-3.5 h-7 rounded-sm bg-rose-500 hover:bg-rose-400 border border-white/80 shadow-[0_0_10px_rgba(244,63,94,0.75)] transition-transform hover:scale-110 cursor-pointer z-10"
                          />
                        );
                      })}
                    </div>
                  </div>

                  {/* Real timeline axis timestamps */}
                  <div className="flex items-center justify-between px-1 font-mono text-[10px] tabular-nums text-slate-400">
                    <span>{formatTimestamp(0)}</span>
                    <span>{formatTimestamp(durationSec / 2)}</span>
                    <span>{formatTimestamp(durationSec)}</span>
                  </div>
                </div>

                {/* Local Code-Based Sudden Visual Change & Frozen Frame Report (No AI) */}
                <div className="space-y-2.5 pt-2 border-t border-slate-800/80">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-amber-200">
                      Sudden visual change check (full-frame &amp; 4×4 block diff every 0.25s · no AI)
                    </span>
                    {changeCheck && (
                      <span className="font-mono text-[11px] tabular-nums text-slate-400">
                        {changeCheck.samplesChecked} samples checked
                        {changeCheck.truncated ? ' (first 60s)' : ''}
                      </span>
                    )}
                  </div>

                  {changeCheckError ? (
                    <p className="text-xs text-[#FCA5A5]">{changeCheckError}</p>
                  ) : changeCheckLoading ? (
                    <p className="text-xs text-slate-400">Comparing consecutive frames every 0.25 seconds locally…</p>
                  ) : changeCheck ? (
                    suddenChanges.length > 0 || frozenSegments.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {suddenChanges.map((chg, i) => (
                          <button
                            key={`chg-card-${i}`}
                            type="button"
                            onClick={() => handleSeek(chg.timestampSec)}
                            className="text-left p-2.5 rounded-xl bg-[#1A1506] border border-amber-400/40 hover:border-amber-300 transition-colors cursor-pointer space-y-0.5"
                          >
                            <p className="text-xs font-semibold text-amber-200">Sudden visual change</p>
                            <p className="font-mono text-[11px] text-white tabular-nums">
                              {formatTimestamp(chg.timestampSec)} · {chg.ratioToNormal}× normal motion
                            </p>
                            <p className="font-mono text-[10px] text-amber-100/90">
                              Area: {chg.changedArea}
                              {chg.source === 'block' && chg.changedBlocks.length > 0
                                ? ` (${chg.changedBlocks.length}/16 blocks)`
                                : ''}
                            </p>
                            <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                              Pixel {(chg.pixelDiff * 100).toFixed(1)}% · Histogram {(chg.histDiff * 100).toFixed(1)}%
                            </p>
                          </button>
                        ))}
                        {frozenSegments.map((fz, i) => (
                          <button
                            key={`fz-card-${i}`}
                            type="button"
                            onClick={() => handleSeek(fz.startSec)}
                            className="text-left p-2.5 rounded-xl bg-[#171029] border border-violet-400/40 hover:border-violet-300 transition-colors cursor-pointer space-y-0.5"
                          >
                            <p className="text-xs font-semibold text-violet-200">Frozen / repeated frames</p>
                            <p className="font-mono text-[11px] text-white tabular-nums">
                              {formatTimestamp(fz.startSec)} – {formatTimestamp(fz.endSec)}
                            </p>
                            <p className="font-mono text-[10px] text-slate-400 tabular-nums">
                              {fz.durationSec.toFixed(2)}s · {fz.repeatedCount} repeated step{fz.repeatedCount === 1 ? '' : 's'}
                            </p>
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-slate-300 bg-[#040B1D] border border-slate-800 rounded-xl px-3.5 py-2.5">
                        No sudden visual changes or frozen frames detected in the 0.25s samples.
                      </p>
                    )
                  ) : null}

                  <p className="text-[11px] text-slate-400 leading-relaxed">
                    A scene cut or sudden visual change is normal editing and does not prove a deepfake. This code-based check does not change the AI verdict or risk score.
                  </p>
                </div>

                {/* AI Flagged Segment Details or Clear Empty State */}
                {result && (
                  flaggedSegments.length > 0 ? (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-2 border-t border-slate-800/80">
                      {flaggedSegments.map((seg, i) => {
                        const nearest =
                          frames.length > 0
                            ? frames.reduce((best, curr) =>
                                Math.abs(curr.timestampSec - seg.clampedSec) < Math.abs(best.timestampSec - seg.clampedSec)
                                  ? curr
                                  : best
                              )
                            : null;
                        return (
                          <button
                            key={i}
                            type="button"
                            onClick={() => handleSeek(seg.clampedSec)}
                            className="text-left flex items-center gap-3 p-2.5 rounded-xl bg-[#040B1D] border border-rose-500/35 hover:border-rose-400 transition-colors cursor-pointer"
                          >
                            {nearest && (
                              <img
                                src={nearest.dataUrl}
                                alt={`Flagged frame near ${formatTimestamp(seg.clampedSec)}`}
                                className="w-16 h-12 rounded-lg object-cover bg-black shrink-0 border border-rose-500/40"
                              />
                            )}
                            <div className="min-w-0 space-y-0.5">
                              <p className="text-xs font-semibold text-white truncate">
                                {seg.label || 'Not available'}
                              </p>
                              <p className="font-mono text-[11px] text-rose-300 tabular-nums">
                                {formatTimestamp(seg.clampedSec)} · {seg.severity ? `${seg.severity} concern` : 'Not available'}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-xs text-blue-200 bg-[#07152B] border border-blue-500/30 rounded-xl px-3.5 py-2.5">
                      No suspicious segments flagged in the sampled frames
                    </p>
                  )
                )}
              </div>
            );
          })()}

          {result && (
            <AnalysisResultView
              record={result}
              onToggleSave={onToggleSave}
              onSubmitCommunityReport={onSubmitCommunityReport}
              onOpenIncidentResponse={onOpenIncidentResponse}
              onSeekToTimestamp={handleSeek}
            />
          )}
        </section>
      )}

      {/* Module 4: Transparent Enhancement & Before/After Studio */}
      <section className="bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#38BDF8]">
              <Sliders className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Module 4 · Client-Side Enhancement &amp; Comparison Studio</span>
            </div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-lg font-semibold text-white">Before / After inspection</h2>
              {studioSourceLabel && (
                <span className="text-xs font-mono text-slate-400">({studioSourceLabel})</span>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={handleResetEnhancement}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 border border-slate-700 bg-[#060B14] hover:bg-[#101A2C] rounded-lg cursor-pointer self-start"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset controls</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Interactive Split Comparison Canvas */}
          <div className="lg:col-span-7 space-y-3">
            {studioSrc ? (
              <div
                ref={splitContainerRef}
                role="slider"
                tabIndex={0}
                aria-label="Before and after comparison divider"
                aria-valuemin={5}
                aria-valuemax={95}
                aria-valuenow={splitPct}
                onPointerDown={(e) => {
                  updateSplitFromClientX(e.clientX);
                  setDraggingSplit(true);
                }}
                onKeyDown={(e) => {
                  const step = e.shiftKey ? 10 : 2;
                  if (e.key === 'ArrowLeft') {
                    e.preventDefault();
                    setSplitPct((prev) => Math.max(5, prev - step));
                  } else if (e.key === 'ArrowRight') {
                    e.preventDefault();
                    setSplitPct((prev) => Math.min(95, prev + step));
                  }
                }}
                className="relative aspect-video rounded-xl overflow-hidden bg-black border border-slate-800 select-none touch-none cursor-ew-resize focus:outline-none focus-visible:ring-2 focus-visible:ring-[#38BDF8]"
              >
                {/* Client-enhanced (Full Background Layer) */}
                <img
                  src={studioSrc}
                  alt="Client-enhanced preview"
                  draggable={false}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                  style={{ filter: filterCss }}
                />

                {/* Original (Pixel-aligned clipped left layer) */}
                <img
                  src={studioSrc}
                  alt="Original unmodified preview"
                  draggable={false}
                  className="absolute inset-0 w-full h-full object-contain pointer-events-none"
                  style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
                />

                {/* Optional 6% Safe-Crop Guide Overlay */}
                {showCropGuide && (
                  <div className="absolute inset-[6%] border border-dashed border-[#38BDF8]/85 pointer-events-none">
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 text-[10px] font-mono bg-black/75 text-[#38BDF8] rounded">
                      6% safe crop
                    </span>
                  </div>
                )}

                {/* Draggable Vertical Divider */}
                <div
                  className="absolute inset-y-0 w-0.5 bg-[#38BDF8] pointer-events-none"
                  style={{ left: `${splitPct}%` }}
                >
                  <div className="w-7 h-7 -ml-3.5 rounded-full bg-[#060B14] border-2 border-[#38BDF8] absolute top-1/2 -translate-y-1/2 flex items-center justify-center text-[10px] font-bold text-[#38BDF8] shadow-[0_0_10px_rgba(56,189,248,0.45)]">
                    ↔
                  </div>
                </div>

                <span className="absolute top-3 left-3 px-2 py-0.5 text-[10px] font-semibold bg-black/75 text-slate-200 border border-white/10 rounded pointer-events-none">
                  Original
                </span>
                <span className="absolute top-3 right-3 px-2 py-0.5 text-[10px] font-semibold bg-[#0B1220]/90 text-[#38BDF8] border border-cyan-500/30 rounded pointer-events-none">
                  Client-enhanced
                </span>
              </div>
            ) : (
              <div className="aspect-video rounded-xl bg-[#060B14] border border-slate-800 flex items-center justify-center text-sm text-slate-500 p-6 text-center">
                Upload an image or video above to unlock the draggable Before / After studio.
              </div>
            )}

            <p className="text-xs text-slate-400 leading-relaxed">
              <strong className="text-slate-200">Transparency note:</strong> Controls run purely in your browser as visual preview filters—your original uploaded file stays unchanged. Enhancement does not recover the original or reveal hidden authentic details from a manipulated file.
            </p>
          </div>

          {/* Filter Sliders + Optional Reference Source Comparison */}
          <div className="lg:col-span-5 space-y-5">
            <div className="space-y-4">
              {[
                { label: 'Brightness', value: brightness, display: `${brightness}%`, min: 60, max: 160, step: 1, setter: setBrightness },
                { label: 'Contrast', value: contrast, display: `${contrast}%`, min: 60, max: 180, step: 1, setter: setContrast },
                { label: 'Saturation', value: saturate, display: `${saturate}%`, min: 0, max: 160, step: 1, setter: setSaturate },
                { label: 'Noise softening', value: blurNoise, display: `${blurNoise.toFixed(1)} px`, min: 0, max: 3, step: 0.1, setter: setBlurNoise },
              ].map((ctrl) => (
                <div key={ctrl.label} className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <label htmlFor={`studio-${ctrl.label}`} className="text-slate-300">
                      {ctrl.label}
                    </label>
                    <span className="font-mono tabular-nums text-[#38BDF8]">
                      {ctrl.display}
                    </span>
                  </div>
                  <input
                    id={`studio-${ctrl.label}`}
                    type="range"
                    min={ctrl.min}
                    max={ctrl.max}
                    step={ctrl.step}
                    value={ctrl.value}
                    onChange={(e) => ctrl.setter(Number(e.target.value))}
                    className="w-full accent-[#3B82F6] cursor-pointer"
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
                <span>Show 6% safe-crop guide</span>
              </label>
            </div>

          </div>
        </div>
      </section>

      {/* Feature 6: Side-by-Side Reference Comparison */}
      <section className="bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#38BDF8]">
              <GitCompare className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Reference Comparison</span>
            </div>
            <h2 className="text-lg font-semibold text-white">Compare against a user-supplied reference</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="inline-flex items-center gap-2 px-3 py-1.5 text-xs font-semibold text-slate-100 bg-[#060B14] border border-slate-700 hover:border-[#38BDF8]/60 hover:bg-[#101A2C] rounded-lg cursor-pointer">
              {refLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" /> : <Upload className="w-3.5 h-3.5" aria-hidden="true" />}
              <span>{refMeta ? 'Replace reference' : 'Upload reference image or video'}</span>
              <input
                ref={refInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp,.mp4,.mov,.webm,image/jpeg,image/png,image/webp,video/mp4,video/quicktime,video/webm"
                className="sr-only"
                onChange={(e) => void handleReferenceFile(e.target.files?.[0])}
              />
            </label>
            {refMeta && (
              <button
                type="button"
                onClick={clearReferenceMedia}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#FCA5A5] bg-[#2A0E14]/70 border border-[#F87171]/35 hover:bg-[#3F131C] rounded-lg cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Remove</span>
              </button>
            )}
          </div>
        </div>

        {/* Honesty note: reference authenticity is user-supplied */}
        <p className="text-xs text-slate-400 leading-relaxed flex items-start gap-2">
          <Info className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            This tool cannot verify whether the reference file itself is genuine—it only compares the two files you supplied. A SHA-256 mismatch alone does not mean the file is fake.
          </span>
        </p>

        {refError && (
          <div role="alert" className="flex items-start gap-2 p-3 rounded-lg bg-[#2A0E14] border border-[#F87171]/35 text-xs text-[#FCA5A5]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{refError}</span>
          </div>
        )}

        {refMeta && (() => {
          const bothVideos = mediaKind === 'video' && refMeta.kind === 'video' && durationSec > 0 && refMeta.durationSec > 0;
          const maxSharedDur = bothVideos ? Math.max(durationSec, refMeta.durationSec) : 0;
          const sizeDiffers = file ? file.size !== refMeta.sizeBytes : false;
          const durationDiffers = bothVideos ? Math.abs(durationSec - refMeta.durationSec) >= 0.1 : false;
          const resolutionDiffers =
            dimensions && refMeta.width > 0 && refMeta.height > 0
              ? dimensions.width !== refMeta.width || dimensions.height !== refMeta.height
              : false;
          const typeDiffers = mediaKind !== null && mediaKind !== refMeta.kind;

          return (
            <div className="space-y-5">
              {/* SHA-256 Fingerprint Comparison Banner */}
              <div
                className={`p-4 rounded-xl border space-y-2 text-xs ${
                  !file || !sha256
                    ? 'bg-[#060B14] border-slate-800'
                    : hashMatches
                    ? 'bg-[#09211B]/70 border-[#34D399]/35'
                    : 'bg-[#261D09]/70 border-[#F59E0B]/35'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-sm">
                  {!file || !sha256 ? (
                    <span className="text-slate-300">Upload a file above to compare SHA-256 fingerprints.</span>
                  ) : hashMatches ? (
                    <>
                      <CheckCircle2 className="w-4 h-4 text-[#34D399] shrink-0" aria-hidden="true" />
                      <span className="text-[#6EE7B7]">SHA-256 fingerprints match (identical bytes)</span>
                    </>
                  ) : (
                    <>
                      <AlertCircle className="w-4 h-4 text-[#FDE68A] shrink-0" aria-hidden="true" />
                      <span className="text-[#FDE68A]">SHA-256 fingerprints do not match</span>
                    </>
                  )}
                </div>

                {file && sha256 && !hashMatches && (
                  <p className="text-amber-100/90 leading-relaxed">
                    A mismatch alone does not mean the file is fake. Re-encoding, compression, resizing, or stripping metadata (for example, through messaging apps or editors) changes the SHA-256 hash.
                  </p>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 pt-1 font-mono text-[11px]">
                  <div className="p-2 rounded-lg bg-[#040A16] border border-slate-800/90 overflow-hidden">
                    <span className="text-slate-400 block">Uploaded SHA-256</span>
                    <span className="text-slate-200 break-all">{sha256 || 'Not available'}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-[#040A16] border border-slate-800/90 overflow-hidden">
                    <span className="text-slate-400 block">User-supplied reference SHA-256</span>
                    <span className="text-slate-200 break-all">{refMeta.sha256}</span>
                  </div>
                </div>
              </div>

              {/* Clear Difference Notes (Size, Duration, Resolution, Type) */}
              {(typeDiffers || sizeDiffers || durationDiffers || resolutionDiffers) && (
                <div className="p-3.5 rounded-xl bg-[#07132A] border border-amber-500/30 space-y-1.5 text-xs text-amber-200">
                  <p className="font-semibold text-amber-100">Detected file differences</p>
                  <ul className="space-y-1 list-disc list-inside text-amber-200/90">
                    {typeDiffers && (
                      <li>
                        File type differs: uploaded is <strong className="uppercase">{mediaKind}</strong>, user-supplied reference is <strong className="uppercase">{refMeta.kind}</strong>. Timestamp syncing is only available when both are videos.
                      </li>
                    )}
                    {sizeDiffers && file && (
                      <li>
                        File size differs: uploaded <span className="font-mono tabular-nums">{formatFileSize(file.size)}</span> vs reference <span className="font-mono tabular-nums">{formatFileSize(refMeta.sizeBytes)}</span>.
                      </li>
                    )}
                    {durationDiffers && (
                      <li>
                        Duration differs: uploaded <span className="font-mono tabular-nums">{formatTimestamp(durationSec)}</span> vs reference <span className="font-mono tabular-nums">{formatTimestamp(refMeta.durationSec)}</span>.
                      </li>
                    )}
                    {resolutionDiffers && dimensions && (
                      <li>
                        Resolution differs: uploaded <span className="font-mono tabular-nums">{dimensions.width} × {dimensions.height}</span> vs reference <span className="font-mono tabular-nums">{refMeta.width} × {refMeta.height}</span>.
                      </li>
                    )}
                  </ul>
                </div>
              )}

              {/* Shared Video Timestamp Control (when both are videos) */}
              {bothVideos && (
                <div className="p-4 rounded-xl bg-[#060B14] border border-slate-800 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <label htmlFor="ref-sync-slider" className="font-semibold text-white">
                      Synced timestamp
                    </label>
                    <div className="flex items-center gap-3">
                      <span className="font-mono tabular-nums text-[#38BDF8]">
                        {formatTimestamp(compareTimeSec)} / {formatTimestamp(maxSharedDur)}
                      </span>
                      {frames[activeFrameIdx] && (
                        <button
                          type="button"
                          onClick={() => seekBothComparisonVideos(frames[activeFrameIdx].timestampSec)}
                          className="px-2.5 py-1 text-[11px] font-medium text-cyan-300 border border-cyan-500/35 hover:bg-cyan-500/10 rounded-md cursor-pointer"
                        >
                          Jump both to {formatTimestamp(frames[activeFrameIdx].timestampSec)}
                        </button>
                      )}
                    </div>
                  </div>
                  <input
                    id="ref-sync-slider"
                    type="range"
                    min={0}
                    max={maxSharedDur}
                    step={0.05}
                    value={Math.min(compareTimeSec, maxSharedDur)}
                    onChange={(e) => seekBothComparisonVideos(Number(e.target.value))}
                    className="w-full accent-[#38BDF8] cursor-pointer"
                  />
                  {durationDiffers && compareTimeSec > Math.min(durationSec, refMeta.durationSec) && (
                    <p className="text-[11px] text-amber-200">
                      One clip ends at {formatTimestamp(Math.min(durationSec, refMeta.durationSec))}; its preview is held at its final frame.
                    </p>
                  )}
                </div>
              )}

              {/* Side-by-Side Media View */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Left: Uploaded File */}
                <div className="p-3.5 rounded-xl bg-[#060B14] border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-white">Uploaded file</span>
                    <span className="font-mono text-[11px] text-slate-400 truncate max-w-[60%]">
                      {file ? file.name : 'None uploaded'}
                    </span>
                  </div>
                  {mediaUrl && mediaKind === 'video' ? (
                    <video
                      ref={cmpUploadedVideoRef}
                      src={mediaUrl}
                      controls
                      onSeeked={(e) => {
                        if (!bothVideos || syncingCmpRef.current) return;
                        const t = e.currentTarget.currentTime;
                        setCompareTimeSec(t);
                        if (cmpRefVideoRef.current && refMeta.durationSec > 0) {
                          syncingCmpRef.current = true;
                          cmpRefVideoRef.current.currentTime = Math.min(refMeta.durationSec, t);
                          window.setTimeout(() => {
                            syncingCmpRef.current = false;
                          }, 100);
                        }
                      }}
                      className="w-full aspect-video rounded-lg bg-black border border-slate-800 object-contain"
                    />
                  ) : mediaUrl && mediaKind === 'image' ? (
                    <div className="aspect-video rounded-lg bg-black border border-slate-800 overflow-hidden flex items-center justify-center">
                      <img
                        src={mediaUrl}
                        alt={file?.name || 'Uploaded image'}
                        className="w-full h-full object-contain"
                      />
                    </div>
                  ) : (
                    <div className="aspect-video rounded-lg bg-[#040A16] border border-dashed border-slate-800 flex items-center justify-center text-xs text-slate-500 p-4 text-center">
                      Upload a file at the top of the page to compare side by side.
                    </div>
                  )}
                  {file && (
                    <p className="text-[11px] font-mono tabular-nums text-slate-400">
                      {dimensions ? `${dimensions.width} × ${dimensions.height}` : 'Dimensions unavailable'} · {formatFileSize(file.size)}
                      {mediaKind === 'video' && durationSec > 0 ? ` · ${formatTimestamp(durationSec)}` : ''}
                    </p>
                  )}
                </div>

                {/* Right: User-Supplied Reference */}
                <div className="p-3.5 rounded-xl bg-[#060B14] border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#38BDF8]">User-supplied reference</span>
                    <span className="font-mono text-[11px] text-slate-400 truncate max-w-[60%]">
                      {refMeta.name}
                    </span>
                  </div>
                  {refMeta.kind === 'video' ? (
                    <video
                      ref={cmpRefVideoRef}
                      src={refMeta.url}
                      controls
                      onSeeked={(e) => {
                        if (!bothVideos || syncingCmpRef.current) return;
                        const t = e.currentTarget.currentTime;
                        setCompareTimeSec(t);
                        if (cmpUploadedVideoRef.current && durationSec > 0) {
                          syncingCmpRef.current = true;
                          cmpUploadedVideoRef.current.currentTime = Math.min(durationSec, t);
                          window.setTimeout(() => {
                            syncingCmpRef.current = false;
                          }, 100);
                        }
                      }}
                      className="w-full aspect-video rounded-lg bg-black border border-slate-800 object-contain"
                    />
                  ) : (
                    <div className="aspect-video rounded-lg bg-black border border-slate-800 overflow-hidden flex items-center justify-center">
                      <img
                        src={refMeta.url}
                        alt={refMeta.name}
                        className="w-full h-full object-contain"
                      />
                    </div>
                  )}
                  <p className="text-[11px] font-mono tabular-nums text-slate-400">
                    {refMeta.width} × {refMeta.height} · {formatFileSize(refMeta.sizeBytes)}
                    {refMeta.kind === 'video' && refMeta.durationSec > 0 ? ` · ${formatTimestamp(refMeta.durationSec)}` : ''}
                  </p>
                </div>
              </div>
            </div>
          );
        })()}
      </section>

      {/* Feature 7: Client-Side Export (Enhanced PNG, Comparison PNG, PDF Report) */}
      <section className="bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="space-y-1 border-b border-slate-800 pb-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#38BDF8]">
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Export Results</span>
          </div>
          <h2 className="text-lg font-semibold text-white">Download enhanced image, comparison PNG, or PDF report</h2>
          <p className="text-xs text-slate-400">
            All exports are generated locally in your browser. The 6% safe-crop guide is never included in exported images, and your original uploaded file stays unchanged.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button
            type="button"
            disabled={!studioSrc || exportingKind !== null}
            onClick={() => void handleExportEnhancedPng()}
            className="text-left p-4 rounded-xl bg-[#060B14] border border-slate-800 hover:border-[#38BDF8]/60 hover:bg-[#0E182B] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              {exportingKind === 'enhanced' ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8]" aria-hidden="true" />
              ) : (
                <ImageIcon className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
              )}
              <span>Enhanced PNG</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Current {mediaKind === 'video' ? 'selected frame' : 'image'} with your brightness, contrast, saturation, and noise softening applied.
            </p>
          </button>

          <button
            type="button"
            disabled={!studioSrc || exportingKind !== null}
            onClick={() => void handleExportComparisonPng()}
            className="text-left p-4 rounded-xl bg-[#060B14] border border-slate-800 hover:border-[#38BDF8]/60 hover:bg-[#0E182B] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              {exportingKind === 'comparison' ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8]" aria-hidden="true" />
              ) : (
                <GitCompare className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
              )}
              <span>Comparison PNG</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Side-by-side PNG labeled <strong className="text-slate-200">Original</strong> and <strong className="text-slate-200">Client-enhanced</strong> with current adjustment values.
            </p>
          </button>

          <button
            type="button"
            disabled={!file || !studioSrc || exportingKind !== null}
            onClick={() => void handleExportPdf()}
            className="text-left p-4 rounded-xl bg-[#060B14] border border-slate-800 hover:border-[#38BDF8]/60 hover:bg-[#0E182B] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              {exportingKind === 'pdf' ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#38BDF8]" aria-hidden="true" />
              ) : (
                <FileText className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
              )}
              <span>PDF report</span>
            </div>
            <p className="text-xs text-slate-400 leading-relaxed">
              Verdict, risk score, confidence, reasons, timestamps, frames, enhancement settings, SHA-256, and &ldquo;AI result is not final proof.&rdquo;
            </p>
          </button>
        </div>

        {!result && file && (
          <p className="text-xs text-amber-200/90 flex items-start gap-2">
            <Info className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
            <span>
              No analysis has been run on this file yet. You can still export enhanced/comparison PNGs or a PDF report—the PDF will clearly state that no analysis has been run yet.
            </span>
          </p>
        )}

        {exportError && (
          <div role="alert" className="flex items-start gap-2 p-3 rounded-lg bg-[#2A0E14] border border-[#F87171]/35 text-xs text-[#FCA5A5]">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{exportError}</span>
          </div>
        )}

        {exportNotice && !exportError && (
          <div role="status" className="flex items-start gap-2 p-3 rounded-lg bg-[#09211B]/70 border border-[#34D399]/35 text-xs text-[#6EE7B7]">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{exportNotice}</span>
          </div>
        )}
      </section>
    </div>
  );
}
