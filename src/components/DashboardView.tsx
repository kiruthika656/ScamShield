import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Bell,
  Bookmark,
  Check,
  ChevronRight,
  Chrome,
  Download,
  History,
  KeyRound,
  LayoutDashboard,
  LifeBuoy,
  Loader2,
  LogOut,
  Settings,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AnalysisRecord,
  AppRoute,
  AuthUser,
  BrowserProtectionConfig,
  DashboardTab,
  ReportStatus,
  ScamReport,
  UserProfile,
} from '../types';
import { COUNTRIES, SUPPORTED_LANGUAGES } from '../data/seedData';
import { formatShortDate, getRiskMeta } from '../lib/storage';
import { ExtensionView } from './ExtensionView';
import { IncidentResponseView } from './IncidentResponseView';
import { RadialGauge } from './CyberVisuals';

interface DashboardViewProps {
  activeTab: DashboardTab;
  onChangeTab: (tab: DashboardTab) => void;
  authUser: AuthUser | null;
  authToken: string | null;
  profile: UserProfile;
  analyses: AnalysisRecord[];
  reports: ScamReport[];
  checklistDoneIds: string[];
  browserConfig: BrowserProtectionConfig;
  onUpdateProfile: (patch: Partial<UserProfile>) => void;
  onToggleSave: (id: string) => void;
  onDeleteAnalysis: (id: string) => void;
  onModerateReport: (id: string, status: ReportStatus) => void;
  onToggleChecklistItem: (id: string) => void;
  onResetChecklist: () => void;
  onUpdateBrowserConfig: (next: BrowserProtectionConfig) => void;
  onExportJson: () => void;
  onClearAllData: () => void;
  onOpenAuthModal: (mode?: 'login' | 'register') => void;
  onLogout: () => void;
  onDeleteAccount: (password: string) => Promise<void>;
  onNavigate: (route: AppRoute) => void;
}

interface AdminMetricsPayload {
  totalEvents: number;
  cacheHits: number;
  avgLatencyMs: number;
  fastPathCount: number;
  deepCount: number;
  userCount: number;
  reportCount: number;
  pendingReports: number;
  riskBreakdown: Record<string, number>;
  feedbackCounts: {
    helpful: number;
    false_positive: number;
    missed_threat: number;
  };
  recentEvents: Array<{
    eventId: string;
    inputType: string;
    riskLevel: string;
    durationMs: number;
    decisionPath: string;
    cached: boolean;
    timestamp: string;
  }>;
}

export function DashboardView({
  activeTab,
  onChangeTab,
  authUser,
  authToken,
  profile,
  analyses,
  reports,
  checklistDoneIds,
  browserConfig,
  onUpdateProfile,
  onToggleSave,
  onDeleteAnalysis,
  onModerateReport,
  onToggleChecklistItem,
  onResetChecklist,
  onUpdateBrowserConfig,
  onExportJson,
  onClearAllData,
  onOpenAuthModal,
  onLogout,
  onDeleteAccount,
  onNavigate,
}: DashboardViewProps) {
  const isAdmin = authUser?.role === 'admin';
  const savedAnalyses = useMemo(() => analyses.filter((a) => a.saved), [analyses]);
  const pendingReports = useMemo(() => reports.filter((r) => r.status === 'pending'), [reports]);

  // Honest computed Security Score (0–100) from real workspace posture
  const securityScore = useMemo(() => {
    let score = 40;
    if (authUser) score += 20;
    if (profile.notifyHighRisk) score += 10;
    if (profile.notifyCommunityAlerts) score += 5;
    if (browserConfig.mode === 'advanced') score += 15;
    else if (browserConfig.mode === 'custom') score += 12;
    else score += 8;
    score += Math.min(10, checklistDoneIds.length * 3);
    if (analyses.length > 0) score += 5;
    return Math.min(100, score);
  }, [authUser, profile.notifyHighRisk, profile.notifyCommunityAlerts, browserConfig.mode, checklistDoneIds.length, analyses.length]);

  const securityLabel =
    securityScore >= 85 ? 'Excellent!' : securityScore >= 65 ? 'Good' : 'Needs Review';

  const riskChartData = useMemo(() => {
    const counts = new Map<string, number>();
    analyses.forEach((a) => {
      counts.set(a.riskLevel, (counts.get(a.riskLevel) || 0) + 1);
    });
    return Array.from(counts.entries()).map(([level, count]) => ({ level, count }));
  }, [analyses]);

  // Change Password Modal
  const [pwOpen, setPwOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!authToken) return;
    setPwBusy(true);
    setPwMsg(null);
    try {
      const res = await fetch('/api/auth/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Could not update password.');
      setCurrentPassword('');
      setNewPassword('');
      setPwMsg({ kind: 'ok', text: 'Password updated successfully.' });
    } catch (err) {
      setPwMsg({ kind: 'err', text: err instanceof Error ? err.message : 'Update failed.' });
    } finally {
      setPwBusy(false);
    }
  };

  // Admin metrics fetch
  const [metrics, setMetrics] = useState<AdminMetricsPayload | null>(null);
  const [metricsLoading, setMetricsLoading] = useState(false);
  const [metricsError, setMetricsError] = useState<string | null>(null);

  useEffect(() => {
    if (activeTab !== 'admin' || !isAdmin || !authToken) return;
    let cancelled = false;
    setMetricsLoading(true);
    setMetricsError(null);
    fetch('/api/admin/metrics', {
      headers: { Authorization: `Bearer ${authToken}` },
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || 'Unable to load admin metrics.');
        if (!cancelled) setMetrics(data as AdminMetricsPayload);
      })
      .catch((err) => {
        if (!cancelled) setMetricsError(err instanceof Error ? err.message : 'Metrics request failed.');
      })
      .finally(() => {
        if (!cancelled) setMetricsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeTab, isAdmin, authToken]);

  // Account deletion state
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const handleConfirmDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deletePassword) {
      setDeleteError('Enter your password to permanently delete your account.');
      return;
    }
    setDeleteError(null);
    setDeleting(true);
    try {
      await onDeleteAccount(deletePassword);
      setDeletePassword('');
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Account deletion failed.');
    } finally {
      setDeleting(false);
    }
  };

  const initials = (authUser?.name || profile.name || 'CG')
    .split(/\s+/)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 2);

  const navItems: Array<{ id: DashboardTab; label: string; icon: React.ComponentType<{ className?: string }>; adminOnly?: boolean }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'history', label: `Scan history (${analyses.length})`, icon: History },
    { id: 'saved', label: `Saved reports (${savedAnalyses.length})`, icon: Bookmark },
    { id: 'protection', label: 'Browser protection', icon: Chrome },
    { id: 'incident', label: 'Incident response', icon: LifeBuoy },
    { id: 'moderation', label: `Moderation (${pendingReports.length})`, icon: UserCheck, adminOnly: true },
    { id: 'admin', label: 'Admin analytics', icon: Activity, adminOnly: true },
    { id: 'settings', label: 'My Profile & Settings', icon: Settings },
  ];

  const visibleNav = navItems.filter((item) => !item.adminOnly || isAdmin);

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
      {/* Inner Dashboard Tabs Rail */}
      <aside className="lg:col-span-3 neon-card rounded-2xl p-4 space-y-4">
        <div className="px-2 pb-3 border-b border-slate-800 space-y-1">
          <p className="text-sm font-semibold text-white truncate">
            {authUser ? authUser.name : 'Guest Workspace'}
          </p>
          <p className="text-xs text-slate-400 truncate">
            {authUser ? `${authUser.email} · ${authUser.role}` : 'Local browser storage'}
          </p>
        </div>

        <nav aria-label="Dashboard navigation" className="space-y-1">
          {visibleNav.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeTab(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-blue-600/80 to-cyan-500/40 text-white border border-cyan-400/40 shadow-[0_0_18px_rgba(34,211,238,0.22)]'
                    : 'text-slate-300 hover:bg-[#0D1E42]/60 hover:text-white border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="pt-3 border-t border-slate-800">
          {authUser ? (
            <button
              type="button"
              onClick={onLogout}
              className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-medium text-slate-300 border border-slate-700 bg-[#040B1D] hover:border-cyan-400/40 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenAuthModal('login')}
              className="neon-btn-gradient w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-white cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign in / Register</span>
            </button>
          )}
        </div>
      </aside>

      {/* Main Content */}
      <div className="lg:col-span-9 min-w-0 space-y-6">
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <header className="space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-cyan-400">Personal Security Posture</p>
              <h1 className="text-2xl font-bold text-white">Security Dashboard</h1>
            </header>

            {/* 3-Card Profile & Security Score Hero (matching reference Bottom-Right) */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Avatar Profile Card */}
              <div className="neon-card rounded-2xl p-6 flex flex-col items-center justify-center text-center gap-3">
                <div className="w-20 h-20 rounded-full bg-gradient-to-br from-cyan-400 via-blue-500 to-violet-500 p-[2.5px] shadow-[0_0_26px_rgba(34,211,238,0.35)]">
                  <div className="w-full h-full rounded-full bg-[#050C20] flex items-center justify-center text-xl font-bold text-white">
                    {initials}
                  </div>
                </div>
                <div className="space-y-0.5">
                  <p className="text-base font-bold text-white">{authUser ? authUser.name : profile.name}</p>
                  <p className="text-xs text-slate-400">{authUser ? authUser.email : 'Guest mode (local)'}</p>
                </div>
                <span className="text-[11px] font-semibold text-amber-300 capitalize">
                  {authUser ? `${authUser.role} account` : 'Sign in to sync'}
                </span>
              </div>

              {/* Glowing Security Score Radial Gauge */}
              <div className="neon-card-emerald rounded-2xl p-5 flex flex-col items-center justify-center">
                <p className="text-xs font-semibold text-slate-300 mb-1">Security Score</p>
                <RadialGauge
                  value={securityScore}
                  size={146}
                  strokeWidth={12}
                  tone={securityScore >= 85 ? 'emerald' : securityScore >= 65 ? 'cyan' : 'amber'}
                  label={securityLabel}
                />
              </div>

              {/* Quick Account Actions */}
              <div className="neon-card rounded-2xl p-5 space-y-2.5 flex flex-col justify-between">
                <p className="text-sm font-bold text-white px-1">Account Controls</p>
                <div className="space-y-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => (authUser ? setPwOpen(true) : onOpenAuthModal('login'))}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#040B1D] border border-slate-800 hover:border-cyan-400/45 text-slate-200 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <KeyRound className="w-3.5 h-3.5 text-cyan-300" />
                      <span>{authUser ? 'Change Password' : 'Sign in to protect'}</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTab('protection')}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#040B1D] border border-slate-800 hover:border-cyan-400/45 text-slate-200 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Chrome className="w-3.5 h-3.5 text-violet-300" />
                      <span>Browser Protection ({browserConfig.mode})</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeTab('settings')}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#040B1D] border border-slate-800 hover:border-cyan-400/45 text-slate-200 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Bell className="w-3.5 h-3.5 text-amber-300" />
                      <span>Notification Preferences</span>
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                  </button>
                </div>
              </div>
            </div>

            {/* Risk Breakdown & Quick Launch */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="neon-card rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white">Scan risk distribution</h2>
                {riskChartData.length > 0 ? (
                  <div className="h-[220px]">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={riskChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                        <XAxis dataKey="level" stroke="#94A3B8" fontSize={11} />
                        <YAxis allowDecimals={false} stroke="#64748B" fontSize={11} />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: '#071026',
                            border: '1px solid #38BDF8',
                            borderRadius: '0.5rem',
                            color: '#E2E8F0',
                            fontSize: '12px',
                          }}
                        />
                        <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                          {riskChartData.map((entry, idx) => (
                            <Cell key={idx} fill={getRiskMeta(entry.level as AnalysisRecord['riskLevel']).hex} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400 py-14 text-center">
                    Run a URL, message, QR, video, or audio scan to visualize your risk breakdown here.
                  </p>
                )}
              </div>

              <div className="neon-card rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-semibold text-white">Quick launch</h2>
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  {[
                    { label: 'Smart Scanner Hub', route: 'scanner' as AppRoute },
                    { label: 'Video Forensics Lab', route: 'video' as AppRoute },
                    { label: 'Audio Forensics Lab', route: 'audio' as AppRoute },
                    { label: 'Live Threat Map', route: 'threats' as AppRoute },
                    { label: 'AI Safety Assistant', route: 'assistant' as AppRoute },
                    { label: 'Incident Response', route: 'incident' as AppRoute },
                  ].map((tool) => (
                    <button
                      key={tool.label}
                      type="button"
                      onClick={() => onNavigate(tool.route)}
                      className="text-left p-3 rounded-xl border border-slate-800 bg-[#040B1D] hover:border-cyan-400/50 hover:bg-[#0D1E42]/60 text-slate-200 font-medium transition-colors cursor-pointer"
                    >
                      {tool.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {(activeTab === 'history' || activeTab === 'saved') && (
          <div className="space-y-4">
            <h1 className="text-2xl font-bold text-white">
              {activeTab === 'history' ? 'Scan History' : 'Saved Reports'}
            </h1>
            {(activeTab === 'history' ? analyses : savedAnalyses).length === 0 ? (
              <div className="neon-card rounded-2xl p-10 text-center text-sm text-slate-400">
                No {activeTab === 'history' ? 'scan history yet' : 'saved reports yet'}.
              </div>
            ) : (
              <div className="neon-card rounded-2xl divide-y divide-slate-800">
                {(activeTab === 'history' ? analyses : savedAnalyses).map((rec) => {
                  const meta = getRiskMeta(rec.riskLevel);
                  return (
                    <div key={rec.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className={`font-semibold ${meta.textClass}`}>{meta.label}</span>
                          <span className="text-slate-600">·</span>
                          <span className="font-mono tabular-nums text-slate-300">
                            {typeof rec.riskScore === 'number' && Number.isFinite(rec.riskScore)
                              ? `${Math.round(rec.riskScore)}/100`
                              : 'Not available'}
                          </span>
                          {typeof rec.confidence === 'number' && (
                            <>
                              <span className="text-slate-600">·</span>
                              <span className="font-mono tabular-nums text-cyan-300">Conf {rec.confidence}%</span>
                            </>
                          )}
                          <span className="text-slate-600">·</span>
                          <span className="capitalize text-slate-400">{rec.inputType}</span>
                          <span className="text-slate-600">·</span>
                          <span className="text-slate-500">{formatShortDate(rec.analyzedAt)}</span>
                        </div>
                        <p className="text-sm font-medium text-white truncate">{rec.inputLabel}</p>
                        <p className="text-xs text-slate-400 line-clamp-2">{rec.summary}</p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => onToggleSave(rec.id)}
                          className={`px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer ${
                            rec.saved
                              ? 'bg-blue-600 border-blue-400 text-white'
                              : 'bg-[#040B1D] border-slate-700 text-slate-300 hover:border-cyan-400/50'
                          }`}
                        >
                          {rec.saved ? 'Saved' : 'Save'}
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete report ${rec.inputLabel}`}
                          onClick={() => onDeleteAnalysis(rec.id)}
                          className="p-1.5 rounded-lg border border-slate-700 bg-[#040B1D] text-slate-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeTab === 'protection' && (
          <ExtensionView
            config={browserConfig}
            reports={reports}
            onUpdateConfig={onUpdateBrowserConfig}
            embedded
          />
        )}

        {activeTab === 'incident' && (
          <IncidentResponseView
            defaultCountry={profile.country}
            checklistDoneIds={checklistDoneIds}
            onToggleChecklistItem={onToggleChecklistItem}
            onResetChecklist={onResetChecklist}
            embedded
          />
        )}

        {activeTab === 'moderation' && isAdmin && (
          <div className="space-y-4">
            <h1 className="text-2xl font-bold text-white">Community Moderation Queue</h1>
            {pendingReports.length === 0 ? (
              <div className="neon-card rounded-2xl p-10 text-center text-sm text-slate-400">
                All submitted reports have been reviewed.
              </div>
            ) : (
              <div className="space-y-3">
                {pendingReports.map((r) => (
                  <div key={r.id} className="neon-card rounded-xl p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs text-amber-300 font-semibold">
                        {r.category} · {r.country} · {formatShortDate(r.observedDate)}
                      </p>
                      <h3 className="text-sm font-semibold text-white">{r.title}</h3>
                      <p className="text-xs text-slate-400 leading-relaxed">{r.description}</p>
                      {r.indicatorValue && (
                        <p className="text-[11px] font-mono text-cyan-200">{r.indicatorValue}</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => onModerateReport(r.id, 'verified')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Verify</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onModerateReport(r.id, 'approved')}
                        className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-600 text-slate-200 hover:bg-[#0D1E42] cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        onClick={() => onModerateReport(r.id, 'rejected')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-950/70 border border-rose-500/40 text-rose-300 hover:bg-rose-900/70 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Reject</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'admin' && isAdmin && (
          <div className="space-y-6">
            <h1 className="text-2xl font-bold text-white">Admin Analytics &amp; Monitoring</h1>
            {metricsLoading ? (
              <div className="neon-card rounded-2xl p-10 flex items-center justify-center gap-2 text-sm text-slate-400">
                <Loader2 className="w-4 h-4 animate-spin text-cyan-300" />
                <span>Loading operational metrics…</span>
              </div>
            ) : metricsError ? (
              <p role="alert" className="text-sm text-rose-300">{metricsError}</p>
            ) : metrics ? (
              <>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                  {[
                    { label: 'Total analyses', value: metrics.totalEvents },
                    { label: 'Cache hits', value: metrics.cacheHits },
                    { label: 'Avg latency', value: `${metrics.avgLatencyMs} ms` },
                    { label: 'Registered users', value: metrics.userCount },
                  ].map((m) => (
                    <div key={m.label} className="neon-card rounded-xl p-4 space-y-1">
                      <p className="text-xs text-slate-400">{m.label}</p>
                      <p className="font-mono text-2xl font-semibold tabular-nums text-white">{m.value}</p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="neon-card rounded-2xl p-5 space-y-3">
                    <h2 className="text-sm font-semibold text-white">Recent risk breakdown</h2>
                    <div className="h-[220px]">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={Object.entries(metrics.riskBreakdown).map(([name, value]) => ({ name, value }))}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" vertical={false} />
                          <XAxis dataKey="name" stroke="#94A3B8" fontSize={11} />
                          <YAxis allowDecimals={false} stroke="#64748B" fontSize={11} />
                          <Tooltip contentStyle={{ backgroundColor: '#071026', border: '1px solid #38BDF8', color: '#E2E8F0', fontSize: '12px' }} />
                          <Bar dataKey="value" fill="#22D3EE" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  </div>
                  <div className="neon-card rounded-2xl p-5 space-y-3">
                    <h2 className="text-sm font-semibold text-white">User accuracy feedback</h2>
                    <div className="grid grid-cols-3 gap-3 pt-4 text-center">
                      <div className="p-3 rounded-xl bg-[#040B1D] border border-slate-800">
                        <p className="text-xs text-slate-400">Accurate</p>
                        <p className="font-mono text-2xl font-semibold text-emerald-300 mt-1">{metrics.feedbackCounts.helpful}</p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#040B1D] border border-slate-800">
                        <p className="text-xs text-slate-400">False pos.</p>
                        <p className="font-mono text-2xl font-semibold text-amber-300 mt-1">{metrics.feedbackCounts.false_positive}</p>
                      </div>
                      <div className="p-3 rounded-xl bg-[#040B1D] border border-slate-800">
                        <p className="text-xs text-slate-400">Missed</p>
                        <p className="font-mono text-2xl font-semibold text-rose-300 mt-1">{metrics.feedbackCounts.missed_threat}</p>
                      </div>
                    </div>
                  </div>
                </div>

                {metrics.recentEvents.length > 0 && (
                  <div className="neon-card rounded-2xl overflow-x-auto">
                    <table className="w-full text-left text-xs min-w-[540px]">
                      <thead className="border-b border-slate-800 text-slate-400">
                        <tr>
                          <th className="px-4 py-3 font-medium">Event ID</th>
                          <th className="px-4 py-3 font-medium">Module</th>
                          <th className="px-4 py-3 font-medium">Risk</th>
                          <th className="px-4 py-3 font-medium">Latency</th>
                          <th className="px-4 py-3 font-medium">Cache</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-800/70 font-mono">
                        {metrics.recentEvents.slice(0, 12).map((ev) => (
                          <tr key={ev.eventId}>
                            <td className="px-4 py-2.5 text-slate-300">{ev.eventId}</td>
                            <td className="px-4 py-2.5 text-slate-200">{ev.inputType}</td>
                            <td className="px-4 py-2.5 text-slate-200">{ev.riskLevel}</td>
                            <td className="px-4 py-2.5 text-slate-400">{ev.durationMs} ms</td>
                            <td className="px-4 py-2.5 text-slate-400">{ev.cached ? 'HIT' : 'LIVE'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            ) : null}
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="space-y-6 max-w-2xl">
            <h1 className="text-2xl font-bold text-white">My Profile &amp; Preferences</h1>

            <div className="neon-card rounded-2xl p-6 space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="prof-name" className="text-xs font-semibold text-slate-200 block">Display name</label>
                <input
                  id="prof-name"
                  type="text"
                  value={profile.name}
                  onChange={(e) => onUpdateProfile({ name: e.target.value })}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-cyan-500/25 bg-[#040B1D] text-white"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="prof-lang" className="text-xs font-semibold text-slate-200 block">Preferred language</label>
                  <select
                    id="prof-lang"
                    value={profile.preferredLanguage}
                    onChange={(e) => onUpdateProfile({ preferredLanguage: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-cyan-500/25 bg-[#040B1D] text-white"
                  >
                    {SUPPORTED_LANGUAGES.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="prof-country" className="text-xs font-semibold text-slate-200 block">Country</label>
                  <select
                    id="prof-country"
                    value={profile.country}
                    onChange={(e) => onUpdateProfile({ country: e.target.value })}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-cyan-500/25 bg-[#040B1D] text-white"
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-2.5 pt-2 text-xs text-slate-300">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={profile.seniorFriendlyMode}
                    onChange={(e) => onUpdateProfile({ seniorFriendlyMode: e.target.checked })}
                    className="rounded border-slate-700 accent-cyan-400"
                  />
                  <span>Larger accessible reading mode</span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={profile.notifyHighRisk}
                    onChange={(e) => onUpdateProfile({ notifyHighRisk: e.target.checked })}
                    className="rounded border-slate-700 accent-cyan-400"
                  />
                  <span>Highlight critical and high-risk alerts prominently</span>
                </label>
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={profile.notifyCommunityAlerts}
                    onChange={(e) => onUpdateProfile({ notifyCommunityAlerts: e.target.checked })}
                    className="rounded border-slate-700 accent-cyan-400"
                  />
                  <span>Receive live real-time threat alert notifications</span>
                </label>
              </div>
            </div>

            {/* Security & Data Controls */}
            <div className="neon-card rounded-2xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-white">Security &amp; data controls</h2>
              <div className="flex flex-wrap gap-3">
                {authUser && (
                  <button
                    type="button"
                    onClick={() => setPwOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-cyan-200 bg-[#040B1D] border border-cyan-500/35 hover:border-cyan-300 rounded-lg cursor-pointer"
                  >
                    <KeyRound className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Change password</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onExportJson}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0D1E42] border border-slate-700 hover:border-cyan-400/50 rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Export workspace JSON</span>
                </button>
                <button
                  type="button"
                  onClick={onClearAllData}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-rose-300 bg-rose-950/60 border border-rose-500/40 hover:bg-rose-900/60 rounded-lg cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Clear scan history</span>
                </button>
              </div>
            </div>

            {/* Permanent Account Deletion */}
            {authUser && (
              <form onSubmit={handleConfirmDeleteAccount} className="neon-card-crimson rounded-2xl p-6 space-y-3">
                <h2 className="text-base font-semibold text-rose-300">Delete account permanently</h2>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Removes your CyberGuard AI account, hashed password, and synced server workspace immediately. Confirm with your current password.
                </p>
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="password"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Current password"
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-rose-500/35 bg-[#040B1D] text-white"
                  />
                  <button
                    type="submit"
                    disabled={deleting}
                    className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 rounded-lg cursor-pointer disabled:opacity-60"
                  >
                    {deleting ? 'Deleting…' : 'Delete account'}
                  </button>
                </div>
                {deleteError && <p role="alert" className="text-xs text-rose-300">{deleteError}</p>}
              </form>
            )}
          </div>
        )}
      </div>

      {/* Change Password Modal */}
      {pwOpen && (
        <div role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
          <form onSubmit={handleChangePassword} className="w-full max-w-md neon-card rounded-2xl p-6 space-y-4 relative">
            <button
              type="button"
              aria-label="Close password modal"
              onClick={() => { setPwOpen(false); setPwMsg(null); }}
              className="absolute top-4 right-4 text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
            <h2 className="text-lg font-bold text-white">Change password</h2>
            <div className="space-y-3">
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300 block">Current password</label>
                <input
                  type="password"
                  required
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-cyan-500/25 bg-[#040B1D] text-white"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-300 block">New password (min 8 characters)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-cyan-500/25 bg-[#040B1D] text-white"
                />
              </div>
            </div>
            {pwMsg && (
              <p className={`text-xs ${pwMsg.kind === 'ok' ? 'text-emerald-300' : 'text-rose-300'}`}>
                {pwMsg.text}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => { setPwOpen(false); setPwMsg(null); }}
                className="px-4 py-2 text-xs font-medium text-slate-300 border border-slate-700 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={pwBusy}
                className="neon-btn-gradient px-4 py-2 text-xs font-bold text-white rounded-lg cursor-pointer disabled:opacity-60"
              >
                {pwBusy ? 'Updating…' : 'Update password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
