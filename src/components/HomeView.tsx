import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Chrome,
  Eye,
  Globe,
  Layers,
  Lock,
  Mic,
  Play,
  QrCode,
  ShieldCheck,
  Video,
  X,
  MessageSquareWarning,
  Users,
} from 'lucide-react';
import type { AppRoute, ScamReport, ScannerTab } from '../types';
import { SafeImage } from './RiskUI';
import { formatShortDate } from '../lib/storage';

interface LiveFeedEvent {
  eventId: string;
  inputType: string;
  riskLevel: string;
  durationMs: number;
  cached: boolean;
  timestamp: string;
}

interface HomeViewProps {
  totalScans: number;
  liveServerScans: number;
  activeClients: number;
  threatsFlagged: number;
  reports: ScamReport[];
  liveEvents: LiveFeedEvent[];
  onNavigate: (route: AppRoute) => void;
  onQuickScan: (input: string) => void;
  onOpenScannerTab: (tab: ScannerTab) => void;
}

const DEMO_STEPS = [
  {
    title: '1. Submit any suspicious link, message, QR, video, or voice note',
    detail: 'CyberGuard AI parses URL structure statically, extracts video keyframes in-browser, and decodes audio waveforms without running unsafe remote code.',
    badge: 'Local-first privacy',
  },
  {
    title: '2. Real-time multimodal & behavioral analysis',
    detail: 'Combines heuristic lookalike detection, OCR, computer vision keyframe review, and acoustic inspection—streamed live with instant notifications.',
    badge: 'Live SSE updates',
  },
  {
    title: '3. Separate Risk Score & Model Confidence',
    detail: 'Every report displays a glowing radial Risk Score (0–100) separately from Model Confidence (%), so uncertainty stays transparent.',
    badge: 'Honest scoring',
  },
];

export function HomeView({
  totalScans,
  liveServerScans,
  activeClients,
  threatsFlagged,
  reports,
  liveEvents,
  onNavigate,
  onQuickScan,
  onOpenScannerTab,
}: HomeViewProps) {
  const [quickInput, setQuickInput] = useState('');
  const [demoOpen, setDemoOpen] = useState(false);

  const verifiedCount = reports.filter((r) => r.status === 'verified').length;
  const combinedScans = Math.max(totalScans, liveServerScans);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickInput.trim()) {
      onNavigate('scanner');
      return;
    }
    onQuickScan(quickInput);
  };

  return (
    <div className="space-y-20 pb-16">
      {/* Neon Hero Section */}
      <section className="relative overflow-hidden border-b border-cyan-500/15 pt-10 pb-14 lg:pt-14 lg:pb-16">
        {/* Background Atmospheric Hero Artwork */}
        <div className="absolute inset-0 pointer-events-none">
          <SafeImage
            src="/src/assets/images/cyberguard_hero_prism_1797949843446.jpg"
            alt=""
            fallbackTitle="CyberGuard AI"
            className="w-full h-full object-cover object-center opacity-35"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-[#030816] via-[#030816]/80 to-[#030816]/60" />
          <div className="absolute inset-0 bg-gradient-to-t from-[#030816] via-transparent to-[#030816]/50" />
          <div className="absolute inset-0 neon-grid-bg opacity-40" />
        </div>

        <div className="relative max-w-7xl mx-auto px-5 sm:px-6 space-y-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            {/* Left Copy & CTAs */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45 }}
              className="lg:col-span-7 space-y-6"
            >
              <div className="inline-flex items-center gap-2 text-xs font-medium text-cyan-300 tracking-wide">
                <Activity className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                <span>Real-time AI cybersecurity &amp; deepfake verification</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[62px] font-extrabold leading-[1.06] tracking-tight text-white">
                Detect Before
                <br />
                You Trust.
                <br />
                <span className="cyber-text-gradient">Protect Before</span>
                <br />
                <span className="cyber-text-gradient">You Lose.</span>
              </h1>

              <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl">
                AI-powered scam detection, phishing inspection, deepfake video forensics, and voice-cloning analysis—all unified inside one live command platform.
              </p>

              {/* Hero CTAs */}
              <div className="flex flex-wrap items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => onNavigate('scanner')}
                  className="neon-btn-gradient inline-flex items-center gap-2 px-6 py-3 rounded-full text-sm font-bold text-white cursor-pointer"
                >
                  <span>Start Scanning</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => setDemoOpen(true)}
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-full text-sm font-semibold text-white bg-[#071026]/80 border border-cyan-400/35 hover:border-cyan-300/70 transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 text-cyan-300 fill-cyan-300" aria-hidden="true" />
                  <span>Watch Demo</span>
                </button>
              </div>

              {/* Instant Quick Scan Input */}
              <form
                onSubmit={handleQuickSubmit}
                className="max-w-xl neon-card rounded-2xl p-2 flex flex-col sm:flex-row gap-2"
              >
                <input
                  type="text"
                  value={quickInput}
                  onChange={(e) => setQuickInput(e.target.value)}
                  placeholder="Paste a suspicious URL, SMS, or UPI payment note…"
                  className="flex-1 bg-transparent px-3.5 py-2 text-sm text-white placeholder:text-slate-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  Quick Scan
                </button>
              </form>
            </motion.div>

            {/* Right Neon Shield Aura + 4 Floating Live Alert Cards */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.5, delay: 0.08 }}
              className="lg:col-span-5 relative flex items-center justify-center min-h-[340px]"
            >
              {/* Luminous Shield Backdrop */}
              <div className="relative w-64 h-72 sm:w-72 sm:h-80 flex items-center justify-center">
                <div className="absolute inset-0 rounded-full bg-[radial-gradient(circle,rgba(34,211,238,0.28),rgba(59,130,246,0.14)_48%,transparent_72%)] blur-xl" />
                <svg viewBox="0 0 220 260" className="w-full h-full drop-shadow-[0_0_32px_rgba(34,211,238,0.45)]" aria-hidden="true">
                  <defs>
                    <linearGradient id="shieldStroke" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#67E8F9" />
                      <stop offset="55%" stopColor="#3B82F6" />
                      <stop offset="100%" stopColor="#C084FC" />
                    </linearGradient>
                    <linearGradient id="shieldFill" x1="0%" y1="0%" x2="0%" y2="100%">
                      <stop offset="0%" stopColor="rgba(34,211,238,0.22)" />
                      <stop offset="100%" stopColor="rgba(59,130,246,0.06)" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M110 18 L194 52 L194 126 C194 182 158 222 110 242 C62 222 26 182 26 126 L26 52 Z"
                    fill="url(#shieldFill)"
                    stroke="url(#shieldStroke)"
                    strokeWidth="3.5"
                  />
                  <path
                    d="M110 38 L174 64 L174 124 C174 168 145 201 110 218 C75 201 46 168 46 124 L46 64 Z"
                    fill="rgba(7,16,38,0.68)"
                    stroke="rgba(56,189,248,0.35)"
                    strokeWidth="1.5"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <div className="w-16 h-16 rounded-2xl bg-cyan-500/15 border border-cyan-300/60 flex items-center justify-center shadow-[0_0_28px_rgba(34,211,238,0.45)]">
                    <Lock className="w-8 h-8 text-cyan-200" aria-hidden="true" />
                  </div>
                  <p className="mt-3 font-mono text-[11px] uppercase tracking-[0.22em] text-cyan-300/90">
                    {activeClients > 0 ? 'Live Shield Active' : 'Shield Ready'}
                  </p>
                </div>
              </div>

              {/* 4 Floating Neon Status Tiles */}
              <div className="hidden sm:flex flex-col gap-3 -ml-10 z-10">
                {[
                  {
                    icon: ShieldCheck,
                    label: 'Phishing Blocked',
                    color: 'border-cyan-400/40 text-cyan-200 bg-[#051F35]/90',
                    iconColor: 'text-cyan-300',
                    onClick: () => onOpenScannerTab('url'),
                  },
                  {
                    icon: Eye,
                    label: 'Deepfake Detected',
                    color: 'border-blue-400/40 text-blue-100 bg-[#0A1D44]/90',
                    iconColor: 'text-blue-300',
                    onClick: () => onNavigate('video'),
                  },
                  {
                    icon: AlertTriangle,
                    label: 'Scam Alert',
                    color: 'border-rose-400/45 text-rose-100 bg-[#2E0F20]/90',
                    iconColor: 'text-rose-300',
                    onClick: () => onNavigate('threats'),
                  },
                  {
                    icon: Chrome,
                    label: 'Safe Browsing',
                    color: 'border-violet-400/45 text-violet-100 bg-[#201242]/90',
                    iconColor: 'text-violet-300',
                    onClick: () => onNavigate('extension'),
                  },
                ].map((item, idx) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={item.onClick}
                      className={`float-soft flex items-center gap-2.5 px-4 py-2.5 rounded-xl border backdrop-blur-md text-xs font-semibold shadow-xl cursor-pointer hover:scale-105 transition-transform ${item.color}`}
                      style={{ animationDelay: `${idx * 0.4}s` }}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${item.iconColor}`} aria-hidden="true" />
                      <span className="whitespace-nowrap">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </motion.div>
          </div>

          {/* Unified Glass Live Metrics Bar (real counts only) */}
          <div className="neon-card rounded-2xl p-5 grid grid-cols-2 lg:grid-cols-4 gap-6">
            {[
              {
                icon: ShieldCheck,
                value: String(combinedScans),
                label: 'Analyses Completed',
                accent: 'text-cyan-300',
              },
              {
                icon: AlertTriangle,
                value: String(threatsFlagged),
                label: 'Threats Flagged',
                accent: 'text-rose-300',
              },
              {
                icon: Users,
                value: `${verifiedCount} / ${reports.length}`,
                label: 'Verified Threat Alerts',
                accent: 'text-violet-300',
              },
              {
                icon: Activity,
                value: activeClients > 0 ? `${activeClients} Live` : 'Standby',
                label: 'Real-Time Stream',
                accent: 'text-emerald-300',
              },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div key={stat.label} className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-xl bg-blue-500/12 border border-cyan-400/25 flex items-center justify-center shrink-0">
                    <Icon className={`w-5 h-5 ${stat.accent}`} aria-hidden="true" />
                  </div>
                  <div>
                    <p className="font-mono text-2xl font-bold tabular-nums text-white leading-none">
                      {stat.value}
                    </p>
                    <p className="text-xs text-slate-400 mt-1">{stat.label}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 6 Neon Core Protection Modules */}
      <section className="max-w-7xl mx-auto px-5 sm:px-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
              Unified Cyber Defence Suite
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-white">
              Six specialized AI verification modules
            </h2>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('scanner')}
            className="text-sm font-semibold text-cyan-300 hover:text-cyan-200 inline-flex items-center gap-1.5 cursor-pointer self-start"
          >
            <span>Open Smart Scanner Hub</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[
            {
              title: 'URL & Website Scanner',
              desc: 'Static lookalike, punycode, redirect, and phishing structure analysis with glowing radial risk scoring.',
              icon: Globe,
              glow: 'from-cyan-500/25 to-blue-600/10 border-cyan-400/35',
              iconBg: 'text-cyan-300',
              onClick: () => onOpenScannerTab('url'),
            },
            {
              title: 'Message & Screenshot Detector',
              desc: 'Analyze SMS, emails, WhatsApp chats, and uploaded screenshots with OCR extraction.',
              icon: MessageSquareWarning,
              glow: 'from-blue-500/25 to-indigo-600/10 border-blue-400/35',
              iconBg: 'text-blue-300',
              onClick: () => onOpenScannerTab('message'),
            },
            {
              title: 'Video Deepfake Lab',
              desc: 'Client-side keyframe extraction, suspicious segment timeline scrubber, and before/after comparator.',
              icon: Video,
              glow: 'from-violet-500/25 to-fuchsia-600/10 border-violet-400/35',
              iconBg: 'text-violet-300',
              onClick: () => onNavigate('video'),
            },
            {
              title: 'Audio Forensics Lab',
              desc: 'Real waveform & DFT spectrogram heatmaps, voice-cloning cues, and Web Audio clarity playback.',
              icon: Mic,
              glow: 'from-sky-500/25 to-cyan-600/10 border-sky-400/35',
              iconBg: 'text-sky-300',
              onClick: () => onNavigate('audio'),
            },
            {
              title: 'QR & UPI Payment Guard',
              desc: 'Live camera or image QR decoding with collect-request warnings and payment destination checks.',
              icon: QrCode,
              glow: 'from-teal-500/25 to-emerald-600/10 border-teal-400/35',
              iconBg: 'text-teal-300',
              onClick: () => onOpenScannerTab('qr'),
            },
            {
              title: 'Cross-Media Verification',
              desc: 'Correlate sampled video keyframes and audio tracks together to surface sync inconsistencies.',
              icon: Layers,
              glow: 'from-emerald-500/25 to-cyan-600/10 border-emerald-400/35',
              iconBg: 'text-emerald-300',
              onClick: () => onOpenScannerTab('cross-media'),
            },
          ].map((mod) => {
            const Icon = mod.icon;
            return (
              <button
                key={mod.title}
                type="button"
                onClick={mod.onClick}
                className={`text-left rounded-2xl p-6 border bg-gradient-to-br neon-card-hover space-y-3 cursor-pointer ${mod.glow}`}
              >
                <div className="w-11 h-11 rounded-xl bg-[#040B1D]/80 border border-white/10 flex items-center justify-center">
                  <Icon className={`w-5 h-5 ${mod.iconBg}`} aria-hidden="true" />
                </div>
                <h3 className="text-base font-bold text-white">{mod.title}</h3>
                <p className="text-xs text-slate-300 leading-relaxed">{mod.desc}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Media Lab Showcases */}
      <section className="max-w-7xl mx-auto px-5 sm:px-6 grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="neon-card rounded-2xl overflow-hidden grid grid-cols-1 sm:grid-cols-5">
          <div className="sm:col-span-2 relative min-h-[200px]">
            <SafeImage
              src="/src/assets/images/cyberguard_video_forensics_1797949841764.jpg"
              alt="Video forensics lab"
              fallbackTitle="Video Forensics"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="sm:col-span-3 p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-violet-300 uppercase tracking-wider">Video Forensics</p>
              <h3 className="text-xl font-bold text-white">Expose manipulated clips before sharing</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Extracts keyframes locally, highlights suspicious timeline moments, and pairs client-side enhancement with SHA-256 original file comparison.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('video')}
              className="self-start inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              <span>Launch Video Lab</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="neon-card rounded-2xl overflow-hidden grid grid-cols-1 sm:grid-cols-5">
          <div className="sm:col-span-2 relative min-h-[200px]">
            <SafeImage
              src="/src/assets/images/cyberguard_audio_forensics_1797949841077.jpg"
              alt="Audio forensics lab"
              fallbackTitle="Audio Forensics"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="sm:col-span-3 p-6 flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-cyan-300 uppercase tracking-wider">Audio Forensics</p>
              <h3 className="text-xl font-bold text-white">Spot synthetic voice &amp; cloning cues</h3>
              <p className="text-xs text-slate-400 leading-relaxed">
                Renders real amplitude waveforms and DFT spectrograms alongside spoken transcript analysis and live Web Audio speech filtering.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('audio')}
              className="self-start inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              <span>Launch Audio Lab</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </section>

      {/* Real-Time Threat Pulse & Recent Verified Advisories */}
      <section className="max-w-7xl mx-auto px-5 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 neon-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Recent verified threat advisories</h2>
            <button
              type="button"
              onClick={() => onNavigate('threats')}
              className="text-xs font-semibold text-cyan-300 hover:underline cursor-pointer"
            >
              Open Threat Map
            </button>
          </div>
          <ul className="divide-y divide-slate-800/80">
            {reports.slice(0, 4).map((rep) => (
              <li key={rep.id} className="py-3 first:pt-0 flex items-start justify-between gap-4">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-sm font-medium text-white truncate">{rep.title}</p>
                  <p className="text-xs text-slate-400">
                    {rep.category} · {rep.country} · {formatShortDate(rep.observedDate)}
                  </p>
                </div>
                <span className={`text-[11px] font-semibold shrink-0 ${rep.status === 'verified' ? 'text-emerald-300' : 'text-amber-300'}`}>
                  {rep.status === 'verified' ? 'Verified' : rep.status}
                </span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-5 neon-card rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">Live analysis stream</h2>
            <span className="text-[11px] font-mono text-emerald-300">SSE Connected</span>
          </div>
          {liveEvents.length === 0 ? (
            <div className="py-8 text-center space-y-2 text-xs text-slate-400">
              <Bot className="w-6 h-6 mx-auto text-cyan-400/70" aria-hidden="true" />
              <p>Run any scan to watch real-time analysis events appear here instantaneously.</p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-800/80 text-xs">
              {liveEvents.slice(0, 5).map((ev) => (
                <li key={ev.eventId} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="font-medium text-slate-100 capitalize">{ev.inputType} scan</p>
                    <p className="font-mono text-[11px] text-slate-500">{ev.eventId} · {ev.durationMs} ms</p>
                  </div>
                  <span
                    className={`font-semibold ${
                      ev.riskLevel === 'Critical' || ev.riskLevel === 'High'
                        ? 'text-rose-300'
                        : ev.riskLevel === 'Suspicious' || ev.riskLevel === 'Medium'
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                    }`}
                  >
                    {ev.riskLevel}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Interactive Demo Modal */}
      {demoOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="CyberGuard AI platform walkthrough"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-lg neon-card rounded-2xl p-6 space-y-5 relative">
            <button
              type="button"
              aria-label="Close demo"
              onClick={() => setDemoOpen(false)}
              className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-cyan-400">Platform Walkthrough</p>
              <h3 className="text-xl font-bold text-white">How CyberGuard AI protects you in real time</h3>
            </div>
            <div className="space-y-3">
              {DEMO_STEPS.map((s) => (
                <div key={s.title} className="p-4 rounded-xl bg-[#040B1D] border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-white">{s.title}</p>
                    <span className="text-[10px] font-mono text-cyan-300 shrink-0">{s.badge}</span>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{s.detail}</p>
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setDemoOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-300 border border-slate-700 rounded-lg cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setDemoOpen(false);
                  onNavigate('scanner');
                }}
                className="neon-btn-gradient px-5 py-2 text-xs font-bold text-white rounded-lg cursor-pointer"
              >
                Launch Smart Scanner
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
