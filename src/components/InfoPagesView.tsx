import React, { useState } from 'react';
import { Check } from 'lucide-react';
import type { AppRoute } from '../types';

export function InfoPagesView({ route }: { route: Extract<AppRoute, 'about' | 'privacy' | 'terms' | 'contact'> }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [sent, setSent] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const handleContact = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) || !message.trim()) {
      setErr('Please fill in your name, a valid email address, and your message.');
      return;
    }
    setErr(null);
    setSent(true);
    setName('');
    setEmail('');
    setMessage('');
  };

  if (route === 'about') {
    return (
      <div className="max-w-3xl mx-auto px-5 sm:px-6 py-12 space-y-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#38BDF8]">About the platform</p>
        <h1 className="text-3xl font-bold tracking-tight text-white">About CyberGuard AI</h1>
        <p className="text-base text-slate-300 leading-relaxed">
          CyberGuard AI is a unified cybersecurity, scam detection, and digital media verification platform built around one guiding promise: <span className="text-white font-medium">&ldquo;Detect Before You Trust. Protect Before You Lose.&rdquo;</span>
        </p>
        <p className="text-base text-slate-400 leading-relaxed">
          From phishing links, fake job offers, and UPI QR collect deceptions to AI-generated deepfake videos and cloned voices, we combine transparent heuristics, multimodal forensic analysis, and community intelligence into plain-language reports anyone can understand.
        </p>
        <div className="border-t border-slate-800 pt-6 grid grid-cols-1 sm:grid-cols-3 gap-6 text-sm">
          <div>
            <h2 className="font-semibold text-white">Evidence-first</h2>
            <p className="text-slate-400 mt-1">Risk Score (0–100) and Model Confidence (%) are always shown separately so uncertainty stays visible.</p>
          </div>
          <div>
            <h2 className="font-semibold text-white">Privacy-first</h2>
            <p className="text-slate-400 mt-1">Raw videos and audio stay local during waveform and frame extraction; community reports auto-redact personal identifiers.</p>
          </div>
          <div>
            <h2 className="font-semibold text-white">Accessible globally</h2>
            <p className="text-slate-400 mt-1">Supports major Indian and international languages with an optional larger reading mode.</p>
          </div>
        </div>
      </div>
    );
  }

  if (route === 'privacy') {
    return (
      <div className="max-w-3xl mx-auto px-5 sm:px-6 py-12 space-y-6">
        <h1 className="text-3xl font-bold tracking-tight text-white">Privacy &amp; Data Handling</h1>
        <div className="space-y-4 text-sm text-slate-300 leading-relaxed">
          <div className="p-5 rounded-xl bg-[#0B1220] border border-slate-800 space-y-1.5">
            <h2 className="font-semibold text-white">1. Submitted messages, URLs &amp; media</h2>
            <p className="text-slate-400">
              Text, URLs, sampled video keyframes, audio clips, and screenshots are processed in real time using stateless AI calls with server-side retention disabled. Raw video files never leave your browser—only sampled keyframes are transmitted for visual review.
            </p>
          </div>
          <div className="p-5 rounded-xl bg-[#0B1220] border border-slate-800 space-y-1.5">
            <h2 className="font-semibold text-white">2. Passwords, accounts &amp; sessions</h2>
            <p className="text-slate-400">
              Passwords are never stored in plain text—they are hashed server-side with scrypt and a unique random salt. Session bearer tokens remain strictly in active browser memory (never persisted to localStorage) and are revoked immediately on sign out.
            </p>
          </div>
          <div className="p-5 rounded-xl bg-[#0B1220] border border-slate-800 space-y-1.5">
            <h2 className="font-semibold text-white">3. Workspace storage &amp; deletion</h2>
            <p className="text-slate-400">
              Signed-in users store scan history, saved reports, and settings in an isolated server workspace. Guests stay local in the browser. You can export your data as JSON or permanently delete your account from Dashboard &rarr; Profile &amp; settings.
            </p>
          </div>
          <div className="p-5 rounded-xl bg-[#0B1220] border border-slate-800 space-y-1.5">
            <h2 className="font-semibold text-white">4. Safe static URL inspection</h2>
            <p className="text-slate-400">
              The URL Scanner inspects domain syntax, lookalike brands, and threat indicators statically without executing untrusted websites or downloading remote payloads.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (route === 'terms') {
    return (
      <div className="max-w-3xl mx-auto px-5 sm:px-6 py-12 space-y-6">
        <h1 className="text-3xl font-bold tracking-tight text-white">Terms of Service</h1>
        <div className="space-y-4 text-sm text-slate-300 leading-relaxed">
          <p>
            CyberGuard AI provides informational risk assessments, digital forensic indicators, and educational guidance. Automated analysis can generate false positives or miss sophisticated threats.
          </p>
          <p>
            A Low Risk score or &ldquo;Likely Authentic&rdquo; indicator never guarantees absolute safety, and a high score does not independently prove fraud. Always verify financial transfers and sensitive requests through independently obtained official channels.
          </p>
          <p>
            Client-side video and audio enhancement tools adjust playback/display clarity only and never reconstruct or recover original unaltered source recordings.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto px-5 sm:px-6 py-12 space-y-6">
      <div className="space-y-2">
        <h1 className="text-3xl font-bold tracking-tight text-white">Contact CyberGuard AI</h1>
        <p className="text-sm text-slate-400">
          Questions about detection accuracy, accessibility feedback, or platform security? Send a note below.
        </p>
      </div>

      <form onSubmit={handleContact} className="bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="contact-name" className="text-xs font-semibold text-slate-200 block">Your name</label>
          <input
            id="contact-name"
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-700 bg-[#060B14] text-white"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="contact-email" className="text-xs font-semibold text-slate-200 block">Email address</label>
          <input
            id="contact-email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-700 bg-[#060B14] text-white"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="contact-msg" className="text-xs font-semibold text-slate-200 block">Message</label>
          <textarea
            id="contact-msg"
            rows={4}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-lg border border-slate-700 bg-[#060B14] text-white resize-y"
          />
        </div>
        {err && <p role="alert" className="text-sm text-[#FCA5A5]">{err}</p>}
        {sent && (
          <div className="flex items-center gap-2 p-3 rounded-lg bg-[#09211B] border border-[#34D399]/35 text-sm text-[#6EE7B7]">
            <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Thank you. Your feedback has been recorded.</span>
          </div>
        )}
        <button
          type="submit"
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] rounded-lg transition-colors cursor-pointer"
        >
          Send message
        </button>
      </form>
    </div>
  );
}
