import React, { useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Flag,
  Info,
  LifeBuoy,
  MinusCircle,
  ThumbsUp,
  ThumbsDown,
  AlertCircle,
  ExternalLink,
  ShieldAlert,
} from 'lucide-react';
import type { AnalysisRecord, MediaVerdict } from '../types';
import { formatShortDate, formatTimestamp, getRiskMeta, getVerdictMeta, isSafeHttpUrl } from '../lib/storage';
import { PhishingBrowserGraphic, RadialGauge } from './CyberVisuals';

interface AnalysisResultViewProps {
  record: AnalysisRecord;
  onToggleSave: (id: string) => void;
  onSubmitCommunityReport: (record: AnalysisRecord) => void;
  onOpenIncidentResponse?: () => void;
  onSeekToTimestamp?: (sec: number) => void;
}

export function AnalysisResultView({
  record,
  onToggleSave,
  onSubmitCommunityReport,
  onOpenIncidentResponse,
  onSeekToTimestamp,
}: AnalysisResultViewProps) {
  const meta = getRiskMeta(record.riskLevel);
  const isMediaAnalysis = record.inputType === 'image' || record.inputType === 'video';
  const allowedVerdicts: MediaVerdict[] = ['Likely Authentic', 'Potentially Manipulated', 'Inconclusive'];
  const validVerdict =
    record.verdict && allowedVerdicts.includes(record.verdict) ? record.verdict : null;
  const verdictMeta = validVerdict ? getVerdictMeta(validVerdict) : null;
  const hasRiskScore = typeof record.riskScore === 'number' && Number.isFinite(record.riskScore);
  const hasConfidence = typeof record.confidence === 'number' && Number.isFinite(record.confidence);
  const hasSummary = typeof record.summary === 'string' && record.summary.trim().length > 0;
  const hasCategory = typeof record.category === 'string' && record.category.trim().length > 0;
  const hasObservations = Array.isArray(record.forensicObservations) && record.forensicObservations.length > 0;
  const hasSegments = Array.isArray(record.suspiciousSegments) && record.suspiciousSegments.length > 0;
  const hasNextSteps = Array.isArray(record.recommendedActions) && record.recommendedActions.length > 0;
  const [copied, setCopied] = useState(false);
  const [reported, setReported] = useState(false);
  const [feedbackSent, setFeedbackSent] = useState<'helpful' | 'false_positive' | 'missed_threat' | null>(null);

  const gaugeTone =
    record.riskLevel === 'Critical' || record.riskLevel === 'High'
      ? 'crimson'
      : record.riskLevel === 'Suspicious' || record.riskLevel === 'Medium' || record.riskLevel === 'Moderate'
      ? 'amber'
      : record.riskLevel === 'Inconclusive'
      ? 'cyan'
      : 'emerald';

  const sendFeedback = (rating: 'helpful' | 'false_positive' | 'missed_threat') => {
    setFeedbackSent(rating);
    fetch('/api/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        eventId: record.eventId,
        analysisType: record.inputType,
        rating,
      }),
    }).catch(() => {});
  };

  const buildReportText = () =>
    [
      'CyberGuard AI Security & Forensics Report',
      `Type: ${record.inputType} | Category: ${hasCategory ? record.category : 'Not available'}`,
      `Verdict: ${validVerdict ?? 'Not available'}`,
      `Risk Level: ${meta.label}`,
      `Risk Score (0-100): ${hasRiskScore ? `${Math.round(record.riskScore as number)}/100` : 'Not available'}`,
      `Confidence (0-100): ${hasConfidence ? `${Math.round(record.confidence as number)}/100` : 'Not available'}`,
      typeof record.framesChecked === 'number'
        ? `Frames checked: ${record.framesChecked}${
            typeof record.faceCropsChecked === 'number' && record.faceCropsChecked > 0
              ? ` (${record.faceCropsChecked} face close-up${record.faceCropsChecked === 1 ? '' : 's'})`
              : ''
          }`
        : null,
      `Analyzed: ${record.analyzedAt}`,
      '',
      `Summary: ${hasSummary ? record.summary : 'Not available'}`,
      record.audioDualResults
        ? [
            '\nSeparate Audio Risk Results:',
            `- Voice Authenticity Risk (AI estimate, not a trained deepfake detector): ${record.audioDualResults.voiceAuthenticityRisk.verdict ?? 'Not available'} | Risk ${
              typeof record.audioDualResults.voiceAuthenticityRisk.riskScore === 'number'
                ? `${Math.round(record.audioDualResults.voiceAuthenticityRisk.riskScore)}/100`
                : 'Not available'
            } | Confidence ${
              typeof record.audioDualResults.voiceAuthenticityRisk.confidence === 'number'
                ? `${Math.round(record.audioDualResults.voiceAuthenticityRisk.confidence)}/100`
                : 'Not available'
            }${
              record.audioDualResults.voiceAuthenticityRisk.summary
                ? ` — ${record.audioDualResults.voiceAuthenticityRisk.summary}`
                : ''
            }`,
            `- Scam Content Risk: ${record.audioDualResults.scamContentRisk.riskLevel ?? 'Not available'} | Risk ${
              typeof record.audioDualResults.scamContentRisk.riskScore === 'number'
                ? `${Math.round(record.audioDualResults.scamContentRisk.riskScore)}/100`
                : 'Not available'
            } | Confidence ${
              typeof record.audioDualResults.scamContentRisk.confidence === 'number'
                ? `${Math.round(record.audioDualResults.scamContentRisk.confidence)}/100`
                : 'Not available'
            }${
              record.audioDualResults.scamContentRisk.summary
                ? ` — ${record.audioDualResults.scamContentRisk.summary}`
                : ''
            }`,
          ].join('\n')
        : null,
      record.transcript ? `\nVerbatim Spoken Transcript (original language):\n${record.transcript}` : null,
      `\nReasons & Observations:\n${
        hasObservations
          ? record.forensicObservations!.map((o, i) => `${i + 1}. ${o}`).join('\n')
          : 'Not available'
      }`,
      `\n${record.inputType === 'image' ? 'Suspicious Areas' : 'Suspicious Timestamps'}:\n${
        hasSegments
          ? record.suspiciousSegments!
              .map((s) =>
                record.inputType === 'image'
                  ? `- ${s.label} (${s.severity} concern): ${s.explanation}`
                  : `- ${formatTimestamp(s.timestampSec)} · ${s.label} (${s.severity} concern): ${s.explanation}`
              )
              .join('\n')
          : Array.isArray(record.suspiciousSegments)
          ? 'None flagged in the inspected frames.'
          : 'Not available'
      }`,
      record.checksPerformed && record.checksPerformed.length > 0
        ? `\nChecks Performed:\n${record.checksPerformed
            .map((c) => `- ${c.label}: ${c.status === 'checked' ? 'Checked' : 'Not checked'} (${c.detail})`)
            .join('\n')}`
        : null,
      `\nNext Steps:\n${
        hasNextSteps
          ? record.recommendedActions.map((a, i) => `${i + 1}. ${a}`).join('\n')
          : 'Not available'
      }`,
      `\nLimitations Note: ${record.confidenceNote?.trim() ? record.confidenceNote : 'Not available'}`,
      'AI result is not final proof. A low risk score does not guarantee safety, and a high score does not independently prove fraud.',
    ]
      .filter((line) => line !== null)
      .join('\n');

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildReportText());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownload = () => {
    const blob = new Blob([buildReportText()], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cyberguard-report-${record.id}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const cardVariant =
    gaugeTone === 'crimson'
      ? 'neon-card-crimson'
      : gaugeTone === 'emerald'
      ? 'neon-card-emerald'
      : 'neon-card';

  return (
    <article
      aria-label="CyberGuard AI forensic report"
      className={`${cardVariant} rounded-2xl overflow-hidden`}
    >
      {/* Prominent Verdict & Separate Scores Summary Band */}
      <div className="p-6 space-y-5 border-b border-white/10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          {/* Radial Risk Score Gauge (0-100) */}
          <div className="lg:col-span-3 flex flex-col items-center justify-center gap-1">
            <RadialGauge
              value={hasRiskScore ? (record.riskScore as number) : null}
              size={156}
              tone={hasRiskScore ? gaugeTone : 'cyan'}
              label="Risk score"
              sublabel="0–100 manipulation risk"
            />
          </div>

          {/* Verdict, Summary & Separate Confidence Card */}
          <div className={`${record.inputType === 'website' ? 'lg:col-span-6' : 'lg:col-span-9'} space-y-4 min-w-0`}>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span className="font-semibold text-white">{hasCategory ? record.category : 'Not available'}</span>
              <span aria-hidden="true">·</span>
              <span>{formatShortDate(record.analyzedAt)}</span>
              {typeof record.framesChecked === 'number' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-slate-200">
                    {record.framesChecked} frame{record.framesChecked === 1 ? '' : 's'} checked
                    {typeof record.faceCropsChecked === 'number' && record.faceCropsChecked > 0
                      ? ` · ${record.faceCropsChecked} face close-up${record.faceCropsChecked === 1 ? '' : 's'}`
                      : ''}
                  </span>
                </>
              )}
              {typeof record.latencyMs === 'number' && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums text-cyan-300">{record.latencyMs} ms</span>
                </>
              )}
            </div>

            {isMediaAnalysis && (
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                  Verdict
                </span>
                <span
                  className={`inline-flex items-center px-3 py-1 rounded-lg border text-sm font-bold ${
                    verdictMeta
                      ? `${verdictMeta.bgClass} ${verdictMeta.borderClass} ${verdictMeta.textClass}`
                      : 'bg-slate-900 border-slate-700 text-slate-300'
                  }`}
                >
                  {validVerdict ?? 'Not available'}
                </span>
              </div>
            )}

            <div className="space-y-1.5">
              <h3 className="text-xl font-bold text-white tracking-tight">
                {validVerdict ? validVerdict : meta.headline}
              </h3>
              <p className="text-sm text-slate-300 leading-relaxed">
                {hasSummary ? record.summary : 'Not available'}
              </p>
            </div>

            {/* Separate Risk Score & Confidence Readout Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="p-3.5 rounded-xl bg-[#050C20] border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300">Risk score</span>
                  <span className="font-mono font-bold tabular-nums text-white">
                    {hasRiskScore ? `${Math.round(record.riskScore as number)} / 100` : 'Not available'}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  {hasRiskScore && (
                    <div
                      className={`h-full rounded-full ${meta.barClass}`}
                      style={{ width: `${Math.max(2, Math.min(100, Math.round(record.riskScore as number)))}%` }}
                    />
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Strength of suspicious indicators ({meta.label}).
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-[#050C20] border border-slate-800 space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-300">Confidence</span>
                  <span className="font-mono font-bold tabular-nums text-cyan-300">
                    {hasConfidence ? `${Math.round(record.confidence as number)} / 100` : 'Not available'}
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-slate-800 overflow-hidden">
                  {hasConfidence && (
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500"
                      style={{ width: `${Math.max(2, Math.min(100, Math.round(record.confidence as number)))}%` }}
                    />
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  Separate from risk score — model certainty in this check.
                </p>
              </div>
            </div>
          </div>

          {/* Phishing Browser Warning Graphic for URL scans */}
          {record.inputType === 'website' && hasRiskScore && (
            <div className="lg:col-span-3">
              <PhishingBrowserGraphic riskScore={record.riskScore as number} />
            </div>
          )}
        </div>

        {/* Mandatory disclaimer */}
        <div className="flex items-center gap-2.5 px-4 py-2.5 rounded-xl bg-[#1A1609] border border-amber-500/35 text-xs text-amber-200">
          <ShieldAlert className="w-4 h-4 text-amber-300 shrink-0" aria-hidden="true" />
          <span className="font-semibold">AI result is not final proof.</span>
          <span className="text-amber-200/85">
            Verify with independent sources before taking high-stakes action.
          </span>
        </div>
      </div>

      {/* Detailed Forensic Sections */}
      <div className="p-6 space-y-6 bg-[#040A1A]/55">
        {/* Checks Actually Performed */}
        {record.checksPerformed && record.checksPerformed.length > 0 && (
          <section className="space-y-3" aria-label="Checks performed">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-white">Checks performed</h4>
              <span className="text-xs text-slate-400">
                {record.checksPerformed.filter((c) => c.status === 'checked').length} checked ·{' '}
                {record.checksPerformed.filter((c) => c.status === 'not_checked').length} not checked
              </span>
            </div>
            <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-xl overflow-hidden bg-[#050C20]">
              {record.checksPerformed.map((chk) => (
                <div key={chk.id} className="p-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    {chk.status === 'checked' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                    ) : (
                      <MinusCircle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                    )}
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-sm font-medium text-white">{chk.label}</p>
                      <p className="text-xs text-slate-400 leading-relaxed">{chk.detail}</p>
                    </div>
                  </div>
                  <span
                    className={`text-xs font-semibold shrink-0 sm:ml-4 ${
                      chk.status === 'checked' ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {chk.status === 'checked' ? 'Checked' : 'Not checked'}
                  </span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Separate Audio Risk Results: Voice Authenticity vs Scam Content */}
        {record.audioDualResults && (
          <section className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-label="Separate audio risk results">
            <div className="p-4 rounded-xl bg-[#071026] border border-cyan-500/25 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-cyan-300">
                    Voice authenticity risk
                  </p>
                  <p className="text-[11px] text-cyan-200/75 mt-0.5">
                    AI estimate, not a trained deepfake detector
                  </p>
                </div>
                <span className="text-xs font-semibold text-white">
                  {record.audioDualResults.voiceAuthenticityRisk.verdict ?? 'Not available'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
                <span className="text-slate-200">
                  Risk:{' '}
                  <strong className="text-white">
                    {typeof record.audioDualResults.voiceAuthenticityRisk.riskScore === 'number'
                      ? `${Math.round(record.audioDualResults.voiceAuthenticityRisk.riskScore)} / 100`
                      : 'Not available'}
                  </strong>
                </span>
                <span className="text-slate-200">
                  Confidence:{' '}
                  <strong className="text-cyan-300">
                    {typeof record.audioDualResults.voiceAuthenticityRisk.confidence === 'number'
                      ? `${Math.round(record.audioDualResults.voiceAuthenticityRisk.confidence)} / 100`
                      : 'Not available'}
                  </strong>
                </span>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                {record.audioDualResults.voiceAuthenticityRisk.summary || 'Not available'}
              </p>
            </div>

            <div className="p-4 rounded-xl bg-[#071026] border border-amber-500/25 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">
                  Scam content risk
                </p>
                <span className="text-xs font-semibold text-white">
                  {record.audioDualResults.scamContentRisk.riskLevel ?? 'Not available'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-xs font-mono tabular-nums">
                <span className="text-slate-200">
                  Risk:{' '}
                  <strong className="text-white">
                    {typeof record.audioDualResults.scamContentRisk.riskScore === 'number'
                      ? `${Math.round(record.audioDualResults.scamContentRisk.riskScore)} / 100`
                      : 'Not available'}
                  </strong>
                </span>
                <span className="text-slate-200">
                  Confidence:{' '}
                  <strong className="text-amber-300">
                    {typeof record.audioDualResults.scamContentRisk.confidence === 'number'
                      ? `${Math.round(record.audioDualResults.scamContentRisk.confidence)} / 100`
                      : 'Not available'}
                  </strong>
                </span>
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                {record.audioDualResults.scamContentRisk.summary || 'Not available'}
              </p>
            </div>
          </section>
        )}

        {/* Cross-Media Breakdown */}
        {record.crossMediaDetail && (
          <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 rounded-xl bg-[#071026] border border-cyan-500/20 space-y-1.5">
              <p className="text-xs font-semibold text-cyan-300">Video stream</p>
              <p className="text-sm text-slate-300 leading-relaxed">{record.crossMediaDetail.videoAssessment}</p>
            </div>
            <div className="p-4 rounded-xl bg-[#071026] border border-cyan-500/20 space-y-1.5">
              <p className="text-xs font-semibold text-cyan-300">Audio stream</p>
              <p className="text-sm text-slate-300 leading-relaxed">{record.crossMediaDetail.audioAssessment}</p>
            </div>
            <div className="p-4 rounded-xl bg-[#071026] border border-amber-500/25 space-y-1.5">
              <p className="text-xs font-semibold text-amber-300">Synchronization</p>
              <p className="text-sm text-slate-300 leading-relaxed">{record.crossMediaDetail.syncAnalysis}</p>
            </div>
          </section>
        )}

        {/* Suspicious Areas (Images) / Suspicious Timestamps (Videos) */}
        {(isMediaAnalysis || hasSegments) && (
          <section className="space-y-3">
            <h4 className="text-sm font-semibold text-white">
              {record.inputType === 'image' ? 'Suspicious areas' : 'Suspicious timestamps'}
            </h4>
            {hasSegments ? (
              <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-xl overflow-hidden bg-[#050C20]">
                {record.suspiciousSegments!.map((seg, i) => (
                  <div key={i} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {record.inputType !== 'image' && (
                          <>
                            <span className="font-mono tabular-nums font-semibold text-cyan-300">
                              {formatTimestamp(seg.timestampSec)}
                            </span>
                            <span aria-hidden="true" className="text-slate-600">·</span>
                          </>
                        )}
                        <span className="font-semibold text-white">{seg.label || 'Not available'}</span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span className={seg.severity === 'high' ? 'text-rose-300' : seg.severity === 'medium' ? 'text-amber-300' : 'text-slate-400'}>
                          {seg.severity ? `${seg.severity} concern` : 'Not available'}
                        </span>
                      </div>
                      <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                        {seg.explanation || 'Not available'}
                      </p>
                    </div>
                    {record.inputType !== 'image' && onSeekToTimestamp && (
                      <button
                        type="button"
                        onClick={() => onSeekToTimestamp(seg.timestampSec)}
                        className="px-3 py-1.5 text-xs font-semibold text-cyan-300 border border-cyan-500/35 hover:bg-cyan-500/10 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        Jump to frame
                      </button>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-slate-400 p-3.5 rounded-xl bg-[#050C20] border border-slate-800">
                {Array.isArray(record.suspiciousSegments)
                  ? record.inputType === 'image'
                    ? 'No specific suspicious areas were flagged in this image.'
                    : 'No specific suspicious timestamps were flagged in the sampled keyframes.'
                  : 'Not available'}
              </p>
            )}
          </section>
        )}

        {/* Reasons & Forensic Observations */}
        {(isMediaAnalysis || hasObservations) && (
          <section className="space-y-2.5">
            <h4 className="text-sm font-semibold text-white">Reasons &amp; observations</h4>
            {hasObservations ? (
              <ul className="space-y-1.5 text-sm text-slate-300">
                {record.forensicObservations!.map((obs, i) => (
                  <li key={i} className="flex items-start gap-2.5">
                    <span className="font-mono text-xs text-cyan-400 mt-0.5 tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                    <span>{obs}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-slate-400 p-3.5 rounded-xl bg-[#050C20] border border-slate-800">
                Not available
              </p>
            )}
          </section>
        )}

        {/* Behavioral Signals */}
        {record.behavioralSignals && record.behavioralSignals.length > 0 && (
          <section className="space-y-1.5">
            <h4 className="text-sm font-semibold text-white">Manipulation signals</h4>
            <p className="text-sm text-amber-300">{record.behavioralSignals.join(' · ')}</p>
          </section>
        )}

        {/* QR Payment Details */}
        {record.parsedPaymentDetails && record.parsedPaymentDetails.length > 0 && (
          <section className="space-y-2.5">
            <h4 className="text-sm font-semibold text-white">
              Decoded payment details {record.payloadKind ? `(${record.payloadKind})` : ''}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 py-3 border-y border-slate-800 text-sm">
              {record.parsedPaymentDetails.map((f) => (
                <div key={f.label}>
                  <p className="text-xs text-slate-400">{f.label}</p>
                  <p className="font-mono text-xs text-white break-all mt-0.5">{f.value}</p>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Static URL Structure */}
        {record.staticReport && (
          <section className="space-y-2.5">
            <h4 className="text-sm font-semibold text-white">URL structure inspection</h4>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 py-3 border-y border-slate-800 text-sm">
              <div>
                <p className="text-xs text-slate-400">Hostname</p>
                <p className="font-mono text-xs text-white break-all mt-0.5">{record.staticReport.hostname}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Scheme</p>
                <p className="text-white mt-0.5">{record.staticReport.hasHttps ? 'HTTPS (encrypted)' : 'HTTP (unencrypted)'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Subdomains</p>
                <p className="font-mono tabular-nums text-white mt-0.5">
                  {record.staticReport.isIpLiteral ? 'Not applicable' : record.staticReport.subdomainCount}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Lookalike brand</p>
                <p className="text-white mt-0.5">{record.staticReport.lookalikeBrand || 'None detected'}</p>
              </div>
            </div>
            {record.inspectionMethod && <p className="text-xs text-slate-400">{record.inspectionMethod}</p>}
          </section>
        )}

        {/* OCR / Transcript */}
        {(record.extractedText || record.transcript) && (
          <section className="space-y-2">
            <h4 className="text-sm font-semibold text-white">
              {record.transcript ? 'Verbatim spoken transcript (original language)' : 'Extracted screenshot text'}
            </h4>
            <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-slate-300 bg-[#050C20] border border-slate-800 rounded-xl p-4 max-h-52 overflow-y-auto">
              {record.transcript || record.extractedText}
            </pre>
          </section>
        )}

        {/* Synthetic Voice Indicators */}
        {record.syntheticVoiceIndicators && record.syntheticVoiceIndicators.length > 0 && (
          <section className="space-y-2">
            <h4 className="text-sm font-semibold text-white">Voice authenticity indicators</h4>
            <ul className="space-y-1.5 text-sm text-slate-300">
              {record.syntheticVoiceIndicators.map((ind, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="font-mono text-xs text-cyan-400 mt-0.5">{String(i + 1).padStart(2, '0')}</span>
                  <span>{ind}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Warning Signs */}
        {record.warningSigns && record.warningSigns.length > 0 && (
          <section className="space-y-2.5">
            <h4 className="text-sm font-semibold text-white">Key findings</h4>
            <ul className="divide-y divide-slate-800/70">
              {record.warningSigns.map((sign, i) => (
                <li key={i} className="py-3 first:pt-0 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-6">
                  <div className="sm:w-52 shrink-0">
                    <p className={`text-xs font-semibold flex items-center gap-1.5 ${
                      sign.severity === 'high' ? 'text-rose-300' : sign.severity === 'medium' ? 'text-amber-300' : 'text-slate-400'
                    }`}>
                      <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{sign.severity} concern</span>
                    </p>
                    <p className="text-sm font-medium text-white mt-1 break-words">&ldquo;{sign.phrase}&rdquo;</p>
                  </div>
                  <p className="text-sm text-slate-300 leading-relaxed">{sign.explanation}</p>
                </li>
              ))}
            </ul>
          </section>
        )}

        {/* Next Steps */}
        {(isMediaAnalysis || hasNextSteps) && (
          <section className="space-y-2.5">
            <h4 className="text-sm font-semibold text-white">Next steps</h4>
            {hasNextSteps ? (
              <ol className="space-y-2">
                {record.recommendedActions.map((step, i) => (
                  <li key={i} className="flex items-start gap-3 text-sm text-slate-200 leading-relaxed">
                    <span className="font-mono text-xs font-semibold text-cyan-300 bg-[#0A1633] border border-cyan-500/30 w-6 h-6 rounded-md flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                      {i + 1}
                    </span>
                    <span>{step}</span>
                  </li>
                ))}
              </ol>
            ) : (
              <p className="text-sm text-slate-400 p-3.5 rounded-xl bg-[#050C20] border border-slate-800">
                Not available
              </p>
            )}
          </section>
        )}

        {/* Official Reporting Channels */}
        {record.officialReportingChannels && record.officialReportingChannels.length > 0 && (
          <section className="space-y-2.5">
            <h4 className="text-sm font-semibold text-white">Official reporting channels</h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {record.officialReportingChannels.map((ch, i) => (
                <div key={i} className="p-3.5 rounded-xl bg-[#050C20] border border-slate-800 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-white">{ch.name}</p>
                    <p className="text-xs font-mono text-slate-400 mt-0.5">{ch.contact}</p>
                  </div>
                  {isSafeHttpUrl(ch.url) && (
                    <a
                      href={ch.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-cyan-300 hover:underline shrink-0"
                    >
                      <span>Portal</span>
                      <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Transparency & Provenance */}
        <section className="flex items-start gap-3 p-4 rounded-xl bg-[#050C20] border border-slate-800 text-xs text-slate-400 leading-relaxed">
          <Info className="w-4 h-4 text-cyan-400 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="space-y-1">
            <p className="font-semibold text-slate-200">Evidence provenance &amp; honest uncertainty</p>
            <p>{record.confidenceNote?.trim() ? record.confidenceNote : 'Not available'}</p>
            {record.evidenceProvenance && (
              <p className="text-slate-500">
                Source: {record.evidenceProvenance.source} · {record.evidenceProvenance.modelLabel}
                {record.eventId ? ` · Ref ${record.eventId}` : ''}
              </p>
            )}
            <p className="text-slate-300">
              AI result is not final proof. A low risk score does not guarantee safety, and a high score does not independently prove fraud.
            </p>
          </div>
        </section>

        {/* Actions */}
        <div className="flex flex-wrap items-center gap-2.5 pt-3 border-t border-slate-800/80">
          {(record.riskLevel === 'High' || record.riskLevel === 'Critical') && onOpenIncidentResponse && (
            <button
              type="button"
              onClick={onOpenIncidentResponse}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg transition-colors cursor-pointer"
            >
              <LifeBuoy className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Incident response</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onToggleSave(record.id)}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
              record.saved
                ? 'bg-blue-600 border-blue-400 text-white'
                : 'bg-[#071026] border-slate-700 text-slate-200 hover:border-cyan-400/50'
            }`}
          >
            {record.saved ? <BookmarkCheck className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
            <span>{record.saved ? 'Saved' : 'Save report'}</span>
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-[#071026] text-slate-200 hover:border-cyan-400/50 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border border-slate-700 bg-[#071026] text-slate-200 hover:border-cyan-400/50 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download report</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onSubmitCommunityReport(record);
              setReported(true);
            }}
            disabled={reported}
            className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-lg border ${
              reported
                ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300 cursor-default'
                : 'bg-[#071026] border-slate-700 text-slate-200 hover:border-cyan-400/50 cursor-pointer'
            }`}
          >
            <Flag className="w-3.5 h-3.5" />
            <span>{reported ? 'Queued for review' : 'Report threat'}</span>
          </button>
        </div>

        {/* Feedback */}
        <div className="pt-3 border-t border-slate-800/60 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-400">
          <span>Help calibrate detection quality</span>
          {feedbackSent ? (
            <span className="text-emerald-300 font-medium">Feedback recorded — thank you.</span>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => sendFeedback('helpful')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-800 bg-[#050C20] hover:border-cyan-500/40 text-slate-300 cursor-pointer"
              >
                <ThumbsUp className="w-3 h-3" aria-hidden="true" />
                <span>Accurate</span>
              </button>
              <button
                type="button"
                onClick={() => sendFeedback('false_positive')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-800 bg-[#050C20] hover:border-cyan-500/40 text-slate-300 cursor-pointer"
              >
                <ThumbsDown className="w-3 h-3" aria-hidden="true" />
                <span>False positive</span>
              </button>
              <button
                type="button"
                onClick={() => sendFeedback('missed_threat')}
                className="px-2.5 py-1 rounded-md border border-slate-800 bg-[#050C20] hover:border-cyan-500/40 text-slate-300 cursor-pointer"
              >
                Missed warning
              </button>
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
