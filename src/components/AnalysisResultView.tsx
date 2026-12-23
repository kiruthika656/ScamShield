import React, { useState } from 'react';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  Copy,
  Download,
  Flag,
  Info,
  LifeBuoy,
  ThumbsUp,
  ThumbsDown,
  AlertCircle,
  ExternalLink,
} from 'lucide-react';
import type { AnalysisRecord } from '../types';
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
  const verdictMeta = record.verdict ? getVerdictMeta(record.verdict) : null;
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
      `Type: ${record.inputType} | Category: ${record.category}`,
      record.verdict ? `Assessment Verdict: ${record.verdict}` : null,
      `Risk Level: ${meta.label}`,
      `Risk Score: ${record.riskScore}/100`,
      typeof record.confidence === 'number' ? `Model Confidence: ${record.confidence}%` : null,
      `Analyzed: ${record.analyzedAt}`,
      '',
      `Summary: ${record.summary}`,
      record.recommendedActions.length
        ? `\nRecommended Actions:\n${record.recommendedActions.map((a, i) => `${i + 1}. ${a}`).join('\n')}`
        : null,
      `\nNote: ${record.confidenceNote}`,
      'Notice: A low risk score does not guarantee safety, and a high score does not independently prove fraud.',
    ]
      .filter(Boolean)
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
      {/* Top Neon Gauge Summary Band */}
      <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center border-b border-white/10">
        {/* Radial Risk Gauge */}
        <div className="lg:col-span-3 flex justify-center">
          <RadialGauge
            value={record.riskScore}
            size={164}
            tone={gaugeTone}
            label={meta.label}
            sublabel={`${record.inputType} scan`}
          />
        </div>

        {/* Verdict & Key Findings */}
        <div className={`${record.inputType === 'website' ? 'lg:col-span-6' : 'lg:col-span-9'} space-y-3 min-w-0`}>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="font-semibold text-white">{record.category}</span>
            <span aria-hidden="true">·</span>
            <span>{formatShortDate(record.analyzedAt)}</span>
            {typeof record.latencyMs === 'number' && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums text-cyan-300">{record.latencyMs} ms</span>
              </>
            )}
            {record.verdict && verdictMeta && (
              <>
                <span aria-hidden="true">·</span>
                <span className={`font-semibold ${verdictMeta.textClass}`}>{record.verdict}</span>
              </>
            )}
          </div>

          <h3 className="text-xl font-bold text-white tracking-tight">{meta.headline}</h3>
          <p className="text-sm text-slate-300 leading-relaxed">{record.summary}</p>

          {/* Separate Model Confidence Meter */}
          {typeof record.confidence === 'number' && (
            <div className="pt-2 max-w-sm space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Model confidence (separate from risk)</span>
                <span className="font-mono font-bold tabular-nums text-cyan-300">{record.confidence}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-blue-500"
                  style={{ width: `${Math.max(4, Math.min(100, record.confidence))}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Phishing Browser Warning Graphic for URL scans */}
        {record.inputType === 'website' && (
          <div className="lg:col-span-3">
            <PhishingBrowserGraphic riskScore={record.riskScore} />
          </div>
        )}
      </div>

      {/* Detailed Forensic Sections */}
      <div className="p-6 space-y-6 bg-[#040A1A]/55">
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

        {/* Timeline Indicators */}
        {record.suspiciousSegments && record.suspiciousSegments.length > 0 && (
          <section className="space-y-3">
            <h4 className="text-sm font-semibold text-white">Timeline indicators</h4>
            <div className="divide-y divide-slate-800/80 border border-slate-800 rounded-xl overflow-hidden bg-[#050C20]">
              {record.suspiciousSegments.map((seg, i) => (
                <div key={i} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono tabular-nums font-semibold text-cyan-300">
                        {formatTimestamp(seg.timestampSec)}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className="font-semibold text-white">{seg.label}</span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className={seg.severity === 'high' ? 'text-rose-300' : seg.severity === 'medium' ? 'text-amber-300' : 'text-slate-400'}>
                        {seg.severity} concern
                      </span>
                    </div>
                    <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">{seg.explanation}</p>
                  </div>
                  {onSeekToTimestamp && (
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
          </section>
        )}

        {/* Forensic Observations */}
        {record.forensicObservations && record.forensicObservations.length > 0 && (
          <section className="space-y-2.5">
            <h4 className="text-sm font-semibold text-white">Forensic observations</h4>
            <ul className="space-y-1.5 text-sm text-slate-300">
              {record.forensicObservations.map((obs, i) => (
                <li key={i} className="flex items-start gap-2.5">
                  <span className="font-mono text-xs text-cyan-400 mt-0.5 tabular-nums">{String(i + 1).padStart(2, '0')}</span>
                  <span>{obs}</span>
                </li>
              ))}
            </ul>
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
                <p className="font-mono tabular-nums text-white mt-0.5">{record.staticReport.subdomainCount}</p>
              </div>
              <div>
                <p className="text-xs text-slate-400">Lookalike brand</p>
                <p className="text-white mt-0.5">{record.brandImpersonation || record.staticReport.lookalikeBrand || 'None detected'}</p>
              </div>
            </div>
            {record.inspectionMethod && <p className="text-xs text-slate-400">{record.inspectionMethod}</p>}
          </section>
        )}

        {/* OCR / Transcript */}
        {(record.extractedText || record.transcript) && (
          <section className="space-y-2">
            <h4 className="text-sm font-semibold text-white">
              {record.transcript ? 'Spoken transcript' : 'Extracted screenshot text'}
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

        {/* Recommended Next Steps */}
        {record.recommendedActions && record.recommendedActions.length > 0 && (
          <section className="space-y-2.5">
            <h4 className="text-sm font-semibold text-white">Recommended safety actions</h4>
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
            <p>{record.confidenceNote}</p>
            {record.evidenceProvenance && (
              <p className="text-slate-500">
                Source: {record.evidenceProvenance.source} · {record.evidenceProvenance.modelLabel}
                {record.eventId ? ` · Ref ${record.eventId}` : ''}
              </p>
            )}
            <p>A low risk score does not guarantee safety, and a high score does not independently prove fraud.</p>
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
