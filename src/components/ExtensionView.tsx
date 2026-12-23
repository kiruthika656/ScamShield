import React, { useState } from 'react';
import {
  CheckCircle2,
  Chrome,
  Globe,
  Loader2,
  Lock,
  Plus,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { BrowserProtectionConfig, ScamReport } from '../types';

interface ExtensionViewProps {
  config: BrowserProtectionConfig;
  reports: ScamReport[];
  onUpdateConfig: (next: BrowserProtectionConfig) => void;
  embedded?: boolean;
}

interface QuickCheckResult {
  hostname: string;
  normalizedUrl: string;
  action: 'allow' | 'block' | 'warn' | 'clear';
  reason: string;
  riskScore?: number;
}

export function ExtensionView({ config, reports, onUpdateConfig, embedded = false }: ExtensionViewProps) {
  const [testUrl, setTestUrl] = useState('');
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<QuickCheckResult | null>(null);
  const [testError, setTestError] = useState<string | null>(null);

  const [newAllow, setNewAllow] = useState('');
  const [newBlock, setNewBlock] = useState('');

  const addDomain = (list: 'allowlist' | 'blocklist', raw: string) => {
    const cleaned = raw.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (!cleaned || !cleaned.includes('.')) return;
    if (config[list].includes(cleaned)) return;
    onUpdateConfig({ ...config, [list]: [...config[list], cleaned] });
    if (list === 'allowlist') setNewAllow('');
    else setNewBlock('');
  };

  const removeDomain = (list: 'allowlist' | 'blocklist', domain: string) => {
    onUpdateConfig({ ...config, [list]: config[list].filter((d) => d !== domain) });
  };

  const runSimulation = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = testUrl.trim();
    if (!raw) return;

    setTestError(null);
    setTestResult(null);
    setTesting(true);

    try {
      const normalized = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
      let hostname = '';
      try {
        hostname = new URL(normalized).hostname.toLowerCase();
      } catch {
        throw new Error('Enter a valid domain or URL (for example, example.com or https://bank-login.top).');
      }

      if (config.blocklist.some((d) => hostname === d || hostname.endsWith(`.${d}`))) {
        setTestResult({
          hostname,
          normalizedUrl: normalized,
          action: 'block',
          reason: 'Matched your custom blocklist rule.',
          riskScore: 95,
        });
        return;
      }

      if (config.allowlist.some((d) => hostname === d || hostname.endsWith(`.${d}`))) {
        setTestResult({
          hostname,
          normalizedUrl: normalized,
          action: 'allow',
          reason: 'Trusted by your custom allowlist override.',
          riskScore: 5,
        });
        return;
      }

      // Check local threat intelligence indicators
      const matchedReport = reports.find(
        (r) =>
          r.status !== 'rejected' &&
          r.indicatorValue &&
          r.indicatorValue.replace(/\[\.\]/g, '.').toLowerCase().includes(hostname)
      );
      if (matchedReport) {
        setTestResult({
          hostname,
          normalizedUrl: normalized,
          action: config.mode === 'standard' ? 'warn' : 'block',
          reason: `Matched threat intelligence report: "${matchedReport.title}".`,
          riskScore: 88,
        });
        return;
      }

      // Call server static URL inspection endpoint
      const response = await fetch('/api/analyze/website/quick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({ url: normalized }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(data.error || 'Could not evaluate this URL.');
      }

      const report = data.staticReport || data;
      const flags = Array.isArray(report?.heuristicFlags) ? report.heuristicFlags : [];
      const flagCount = flags.length;
      const highFlags = flags.filter((f: { severity?: string }) => f.severity === 'high').length;

      if (highFlags > 0 || (config.mode === 'advanced' && flagCount >= 2)) {
        setTestResult({
          hostname,
          normalizedUrl: normalized,
          action: 'warn',
          reason: `Static URL check raised ${flagCount} heuristic warning(s) under ${config.mode} protection.`,
          riskScore: Math.min(90, 35 + highFlags * 25 + flagCount * 10),
        });
      } else {
        setTestResult({
          hostname,
          normalizedUrl: normalized,
          action: 'clear',
          reason: 'No static phishing heuristics or matching threat indicators triggered. Remain cautious when signing in.',
          riskScore: flagCount > 0 ? 25 : 8,
        });
      }
    } catch (err) {
      setTestError(err instanceof Error ? err.message : 'Unable to simulate URL rule check.');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className={embedded ? 'space-y-8' : 'max-w-6xl mx-auto px-5 sm:px-6 py-10 space-y-10'}>
      <header className="space-y-2 max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-wider text-[#38BDF8]">
          Module 10 · Browser Protection Companion
        </p>
        <h1 className={embedded ? 'text-2xl font-bold tracking-tight text-white' : 'text-3xl sm:text-4xl font-bold tracking-tight text-white'}>
          CyberGuard AI Chrome Extension
        </h1>
        <p className="text-sm sm:text-base text-slate-400 leading-relaxed">
          Proactive warning guardrails against lookalike phishing domains, risky redirects, and known scam pages—configured with minimum permissions and zero browsing-history harvesting.
        </p>
      </header>

      {/* Architecture Guarantees */}
      {!embedded && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[
            {
              icon: Lock,
              title: 'Zero password or OTP capture',
              detail: 'Never reads form fields, keystrokes, cookies, or banking session data.',
            },
            {
              icon: ShieldCheck,
              title: 'Static pre-navigation checks',
              detail: 'Evaluates hostname structure, punycode, and cached threat hashes without executing untrusted scripts.',
            },
            {
              icon: Chrome,
              title: 'Manual allow & block controls',
              detail: 'Choose Standard, Advanced, or Custom protection rules tailored to your team or household.',
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="bg-[#0B1220] border border-slate-800 rounded-xl p-5 space-y-2">
                <Icon className="w-5 h-5 text-[#38BDF8]" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-white">{item.title}</h2>
                <p className="text-xs text-slate-400 leading-relaxed">{item.detail}</p>
              </div>
            );
          })}
        </section>
      )}

      {/* Protection Mode & Live Rule Simulator */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-5">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white">Protection mode &amp; simulator</h2>
            <p className="text-xs text-slate-400">
              Test how the extension policy handles any URL using your live rules and static heuristic engine.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(['standard', 'advanced', 'custom'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => onUpdateConfig({ ...config, mode })}
                className={`px-3 py-2 text-xs font-semibold rounded-lg border capitalize cursor-pointer transition-colors ${
                  config.mode === mode
                    ? 'bg-[#2563EB] border-[#3B82F6] text-white'
                    : 'bg-[#060B14] border-slate-700 text-slate-300 hover:bg-[#101A2C]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <form onSubmit={runSimulation} className="flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1">
              <Globe className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={testUrl}
                onChange={(e) => setTestUrl(e.target.value)}
                placeholder="e.g., https://kyc-verify-account.top"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-700 bg-[#060B14] text-white placeholder:text-slate-500 font-mono text-xs"
              />
            </div>
            <button
              type="submit"
              disabled={testing || !testUrl.trim()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] disabled:bg-slate-800 disabled:text-slate-500 rounded-lg cursor-pointer shrink-0"
            >
              {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
              <span>Test URL</span>
            </button>
          </form>

          {testError && <p role="alert" className="text-xs text-[#FCA5A5]">{testError}</p>}

          {testResult && (
            <div
              className={`p-4 rounded-xl border space-y-1.5 text-xs ${
                testResult.action === 'block'
                  ? 'bg-[#2A0E14] border-[#F87171]/40 text-[#FCA5A5]'
                  : testResult.action === 'warn'
                  ? 'bg-[#261D09] border-[#F59E0B]/40 text-[#FDE68A]'
                  : 'bg-[#09211B] border-[#34D399]/35 text-[#6EE7B7]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span className="inline-flex items-center gap-1.5 uppercase tracking-wide">
                  {testResult.action === 'clear' || testResult.action === 'allow' ? (
                    <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <ShieldAlert className="w-4 h-4" aria-hidden="true" />
                  )}
                  {testResult.action === 'block'
                    ? 'Navigation blocked'
                    : testResult.action === 'warn'
                    ? 'Warning displayed'
                    : 'Allowed'}
                </span>
                {typeof testResult.riskScore === 'number' && (
                  <span className="font-mono tabular-nums">Risk {testResult.riskScore}/100</span>
                )}
              </div>
              <p className="font-mono text-[11px] opacity-90">{testResult.hostname}</p>
              <p className="text-slate-200 leading-relaxed">{testResult.reason}</p>
            </div>
          )}
        </div>

        {/* Allowlist & Blocklist Controls */}
        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
          {[
            { key: 'allowlist' as const, title: 'Trusted allowlist', val: newAllow, setVal: setNewAllow, accent: 'text-[#6EE7B7]', placeholder: 'company.com' },
            { key: 'blocklist' as const, title: 'Blocked domains', val: newBlock, setVal: setNewBlock, accent: 'text-[#FCA5A5]', placeholder: 'scam-site.top' },
          ].map((panel) => (
            <div key={panel.key} className="bg-[#0B1220] border border-slate-800 rounded-2xl p-5 space-y-3">
              <h3 className={`text-sm font-semibold ${panel.accent}`}>{panel.title}</h3>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addDomain(panel.key, panel.val);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={panel.val}
                  onChange={(e) => panel.setVal(e.target.value)}
                  placeholder={panel.placeholder}
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-xs rounded-lg border border-slate-700 bg-[#060B14] text-white placeholder:text-slate-500 font-mono"
                />
                <button
                  type="submit"
                  aria-label={`Add domain to ${panel.title}`}
                  className="px-2.5 py-1.5 rounded-lg bg-[#101A2C] border border-slate-700 text-slate-200 hover:text-white cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </form>

              {config[panel.key].length === 0 ? (
                <p className="text-xs text-slate-500 py-2">No domains added yet.</p>
              ) : (
                <ul className="space-y-1.5 max-h-40 overflow-y-auto">
                  {config[panel.key].map((domain) => (
                    <li key={domain} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#060B14] border border-slate-800 text-xs font-mono text-slate-200">
                      <span className="truncate">{domain}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${domain}`}
                        onClick={() => removeDomain(panel.key, domain)}
                        className="text-slate-500 hover:text-[#FCA5A5] cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* Setup Steps */}
      {!embedded && (
        <section className="bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-4">
          <h2 className="text-base font-semibold text-white">Extension roadmap &amp; safe setup</h2>
          <ol className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs text-slate-300">
            <li className="p-4 rounded-xl bg-[#060B14] border border-slate-800 space-y-1">
              <p className="font-mono text-[#38BDF8] font-semibold">01 · Configure rules here</p>
              <p className="text-slate-400 leading-relaxed">Define Standard, Advanced, or Custom allowlist/blocklist preferences inside your CyberGuard AI dashboard.</p>
            </li>
            <li className="p-4 rounded-xl bg-[#060B14] border border-slate-800 space-y-1">
              <p className="font-mono text-[#38BDF8] font-semibold">02 · Companion MV3 build</p>
              <p className="text-slate-400 leading-relaxed">Uses Manifest V3 declarative rules and the quick static inspection endpoint—no remote script injection.</p>
            </li>
            <li className="p-4 rounded-xl bg-[#060B14] border border-slate-800 space-y-1">
              <p className="font-mono text-[#38BDF8] font-semibold">03 · Verify before trusting</p>
              <p className="text-slate-400 leading-relaxed">Browser warnings complement independent verification—never rely on any extension as a guarantee of safety.</p>
            </li>
          </ol>
        </section>
      )}
    </div>
  );
}
