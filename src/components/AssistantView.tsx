import React, { useEffect, useRef, useState } from 'react';
import { Check, Copy, Loader2, MessageSquare, RotateCcw, Send, ShieldAlert } from 'lucide-react';
import type { ChatMessage } from '../types';
import { SUPPORTED_LANGUAGES } from '../data/seedData';
import { createId } from '../lib/storage';

interface AssistantViewProps {
  defaultLanguage: string;
}

const STARTER_PROMPTS = [
  'I clicked a suspicious banking link. What should I do right now?',
  'How do I check if a video endorsement is an AI deepfake?',
  'Someone sent a QR code saying I need to scan it to receive a refund. Is that safe?',
  'A recruiter on Telegram offered ₹50,000/month after a refundable deposit. Red flags?',
];

export function AssistantView({ defaultLanguage }: AssistantViewProps) {
  const [language, setLanguage] = useState(defaultLanguage);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendMessage = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    setError(null);
    const userMsg: ChatMessage = {
      id: createId('msg'),
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setDraft('');
    setLoading(true);

    try {
      const response = await fetch('/api/assistant/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(40_000),
        body: JSON.stringify({
          messages: nextHistory.map((m) => ({ role: m.role, content: m.content })),
          language,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.reply) {
        throw new Error(data.error || 'Assistant could not respond right now.');
      }

      const replyMsg: ChatMessage = {
        id: createId('msg'),
        role: 'assistant',
        content: String(data.reply),
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, replyMsg]);
    } catch (err) {
      setError(
        err instanceof DOMException && err.name === 'TimeoutError'
          ? 'The assistant took too long to respond. Please retry.'
          : err instanceof Error
          ? err.message
          : 'Unable to reach the cyber safety assistant.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (msg: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Clipboard unavailable
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-5 sm:px-6 py-10 space-y-6">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#38BDF8]">
            Module 11 · AI Cyber Safety Assistant
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-white">
            Ask a Security Question
          </h1>
          <p className="text-sm text-slate-400">
            Calm, step-by-step guidance for phishing, deepfakes, fake jobs, and emergency incident recovery.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Assistant language"
            value={language}
            onChange={(e) => setLanguage(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg border border-slate-700 bg-[#0B1220] text-white"
          >
            {SUPPORTED_LANGUAGES.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setError(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-300 border border-slate-700 bg-[#0B1220] hover:bg-[#101A2C] rounded-lg cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </header>

      {/* Privacy Notice */}
      <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#0B1220] border border-slate-800 text-xs text-slate-300">
        <ShieldAlert className="w-4 h-4 text-[#FDE68A] shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          Never paste passwords, OTPs, UPI PINs, or full card numbers into chat. Conversations stay stateless and are not stored on our server.
        </span>
      </div>

      {/* Chat Surface */}
      <div className="bg-[#0B1220] border border-slate-800 rounded-2xl flex flex-col min-h-[460px] max-h-[620px]">
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {messages.length === 0 ? (
            <div className="space-y-5 py-6">
              <div className="text-center space-y-1.5 max-w-md mx-auto">
                <MessageSquare className="w-7 h-7 text-[#38BDF8] mx-auto" aria-hidden="true" />
                <p className="text-sm font-semibold text-white">How can CyberGuard AI help you stay safe?</p>
                <p className="text-xs text-slate-400">Pick a common scenario below or describe what happened.</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl mx-auto">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => sendMessage(prompt)}
                    className="text-left p-3.5 rounded-xl border border-slate-800 bg-[#060B14] hover:border-[#38BDF8]/60 hover:bg-[#101A2C] text-xs text-slate-200 leading-relaxed transition-colors cursor-pointer"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed space-y-2 ${
                    msg.role === 'user'
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-[#060B14] border border-slate-800 text-slate-200'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{msg.content}</p>
                  {msg.role === 'assistant' && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => handleCopy(msg)}
                        className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-white cursor-pointer"
                      >
                        {copiedId === msg.id ? <Check className="w-3 h-3 text-[#34D399]" /> : <Copy className="w-3 h-3" />}
                        <span>{copiedId === msg.id ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {loading && (
            <div className="flex justify-start">
              <div className="bg-[#060B14] border border-slate-800 rounded-2xl px-4 py-3 text-xs text-slate-400 inline-flex items-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#38BDF8]" aria-hidden="true" />
                <span>Preparing safety guidance…</span>
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-xs text-[#FCA5A5] text-center">{error}</p>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(draft);
          }}
          className="border-t border-slate-800 p-4 flex items-center gap-3"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Describe a suspicious message, link, call, or media clip…"
            className="flex-1 px-3.5 py-2.5 text-sm rounded-xl border border-slate-700 bg-[#060B14] text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]"
          />
          <button
            type="submit"
            disabled={loading || !draft.trim()}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] disabled:bg-slate-800 disabled:text-slate-500 rounded-xl transition-colors cursor-pointer shrink-0"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </div>
  );
}
