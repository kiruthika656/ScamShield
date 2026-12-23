import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Bot,
  Chrome,
  Globe,
  LayoutDashboard,
  LifeBuoy,
  Menu,
  Mic,
  Search,
  Settings,
  ShieldCheck,
  Video,
  X,
  ScanSearch,
} from 'lucide-react';
import type {
  AnalysisRecord,
  AppRoute,
  AppState,
  AuthUser,
  BrowserProtectionConfig,
  DashboardTab,
  ReportStatus,
  ScamReport,
  ScannerTab,
  UserProfile,
} from './types';
import {
  clearAppState,
  createId,
  getDefaultState,
  loadAppState,
  redactForPrivacy,
  saveAppState,
} from './lib/storage';
import { HomeView } from './components/HomeView';
import { ScannerCenterView } from './components/ScannerCenterView';
import { VideoForensicsView } from './components/VideoForensicsView';
import { AudioForensicsView } from './components/AudioForensicsView';
import { ThreatIntelView } from './components/ThreatIntelView';
import { AssistantView } from './components/AssistantView';
import { ExtensionView } from './components/ExtensionView';
import { DashboardView } from './components/DashboardView';
import { IncidentResponseView } from './components/IncidentResponseView';
import { InfoPagesView } from './components/InfoPagesView';
import { AuthModal } from './components/AuthModal';

const BROWSER_CONFIG_KEY = 'cyberguard_browser_protection_v1';

const DEFAULT_BROWSER_CONFIG: BrowserProtectionConfig = {
  mode: 'standard',
  allowlist: [],
  blocklist: [],
};

interface LiveFeedEvent {
  eventId: string;
  inputType: string;
  riskLevel: string;
  durationMs: number;
  cached: boolean;
  timestamp: string;
}

interface LiveNotification {
  id: string;
  title: string;
  detail: string;
  kind: 'threat' | 'report' | 'system';
  timestamp: string;
  read: boolean;
}

function loadBrowserConfig(): BrowserProtectionConfig {
  try {
    const raw = window.localStorage.getItem(BROWSER_CONFIG_KEY);
    if (!raw) return DEFAULT_BROWSER_CONFIG;
    const parsed = JSON.parse(raw) as Partial<BrowserProtectionConfig>;
    return {
      mode: parsed.mode === 'advanced' || parsed.mode === 'custom' ? parsed.mode : 'standard',
      allowlist: Array.isArray(parsed.allowlist) ? parsed.allowlist : [],
      blocklist: Array.isArray(parsed.blocklist) ? parsed.blocklist : [],
    };
  } catch {
    return DEFAULT_BROWSER_CONFIG;
  }
}

const HOME_NAV: Array<{ route: AppRoute; label: string }> = [
  { route: 'home', label: 'Home' },
  { route: 'scanner', label: 'Tools' },
  { route: 'dashboard', label: 'Dashboard' },
  { route: 'threats', label: 'Community' },
  { route: 'about', label: 'About' },
];

const SIDEBAR_NAV: Array<{ route: AppRoute; label: string; icon: React.ElementType; dashTab?: DashboardTab }> = [
  { route: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, dashTab: 'overview' },
  { route: 'scanner', label: 'Smart Scanner', icon: ScanSearch },
  { route: 'video', label: 'Video Forensics', icon: Video },
  { route: 'audio', label: 'Audio Forensics', icon: Mic },
  { route: 'threats', label: 'Threat Intelligence', icon: Globe },
  { route: 'assistant', label: 'AI Assistant', icon: Bot },
  { route: 'extension', label: 'Extension', icon: Chrome },
  { route: 'incident', label: 'Incident Response', icon: LifeBuoy },
  { route: 'dashboard', label: 'Settings', icon: Settings, dashTab: 'settings' },
];

export default function App() {
  const [route, setRoute] = useState<AppRoute>('home');
  const [scannerTab, setScannerTab] = useState<ScannerTab>('url');
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>('overview');
  const [quickSeed, setQuickSeed] = useState<{ url?: string; text?: string }>({});
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  const [state, setState] = useState<AppState>(() => loadAppState());
  const [browserConfig, setBrowserConfig] = useState<BrowserProtectionConfig>(() => loadBrowserConfig());

  // Real-time SSE state
  const [activeClients, setActiveClients] = useState(0);
  const [liveServerScans, setLiveServerScans] = useState(0);
  const [liveEvents, setLiveEvents] = useState<LiveFeedEvent[]>([]);
  const [notifications, setNotifications] = useState<LiveNotification[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);

  // Session auth stays strictly in React memory (never persisted to localStorage)
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  const syncTimerRef = useRef<number | null>(null);

  // Persist guest workspace locally
  useEffect(() => {
    if (!authToken) {
      saveAppState(state);
    }
  }, [state, authToken]);

  // Persist browser protection preferences locally
  useEffect(() => {
    try {
      window.localStorage.setItem(BROWSER_CONFIG_KEY, JSON.stringify(browserConfig));
    } catch {
      // Ignore quota errors
    }
  }, [browserConfig]);

  // Sync shared community reports on mount
  useEffect(() => {
    let cancelled = false;
    fetch('/api/reports')
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data || !Array.isArray(data.reports) || data.reports.length === 0) return;
        setState((prev) => ({ ...prev, reports: data.reports as ScamReport[] }));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Real-Time Server-Sent Events subscription (/api/stream)
  useEffect(() => {
    const es = new EventSource('/api/stream');

    es.addEventListener('init', (raw) => {
      try {
        const data = JSON.parse((raw as MessageEvent).data);
        if (typeof data.activeClients === 'number') setActiveClients(data.activeClients);
        if (typeof data.totalScansServed === 'number') setLiveServerScans(data.totalScansServed);
        if (Array.isArray(data.recentEvents)) setLiveEvents(data.recentEvents);
      } catch {
        // Ignore malformed frame
      }
    });

    es.addEventListener('presence:update', (raw) => {
      try {
        const data = JSON.parse((raw as MessageEvent).data);
        if (typeof data.activeClients === 'number') setActiveClients(data.activeClients);
      } catch {
        // Ignore
      }
    });

    es.addEventListener('analysis:created', (raw) => {
      try {
        const data = JSON.parse((raw as MessageEvent).data);
        if (typeof data.totalScansServed === 'number') setLiveServerScans(data.totalScansServed);
        if (typeof data.activeClients === 'number') setActiveClients(data.activeClients);
        const evt = data.event as LiveFeedEvent | undefined;
        if (!evt?.eventId) return;

        setLiveEvents((prev) => {
          if (prev.some((e) => e.eventId === evt.eventId)) return prev;
          return [evt, ...prev].slice(0, 20);
        });

        if (evt.riskLevel === 'High' || evt.riskLevel === 'Critical' || evt.riskLevel === 'Suspicious') {
          setNotifications((prev) => {
            if (prev.some((n) => n.id === evt.eventId)) return prev;
            return [
              {
                id: evt.eventId,
                title: `${evt.riskLevel} risk ${evt.inputType} detected`,
                detail: `Completed in ${evt.durationMs} ms`,
                kind: 'threat' as const,
                timestamp: evt.timestamp,
                read: false,
              },
              ...prev,
            ].slice(0, 15);
          });
        }
      } catch {
        // Ignore
      }
    });

    es.addEventListener('report:created', (raw) => {
      try {
        const data = JSON.parse((raw as MessageEvent).data);
        const report = data.report as ScamReport | undefined;
        if (!report?.id) return;
        setState((prev) => {
          if (prev.reports.some((r) => r.id === report.id)) return prev;
          return { ...prev, reports: [report, ...prev.reports] };
        });
        setNotifications((prev) => {
          if (prev.some((n) => n.id === report.id)) return prev;
          return [
            {
              id: report.id,
              title: 'New community threat report',
              detail: report.title,
              kind: 'report' as const,
              timestamp: report.createdAt,
              read: false,
            },
            ...prev,
          ].slice(0, 15);
        });
      } catch {
        // Ignore
      }
    });

    es.addEventListener('report:updated', (raw) => {
      try {
        const data = JSON.parse((raw as MessageEvent).data);
        const report = data.report as ScamReport | undefined;
        if (!report?.id) return;
        setState((prev) => ({
          ...prev,
          reports: prev.reports.map((r) => (r.id === report.id ? report : r)),
        }));
      } catch {
        // Ignore
      }
    });

    return () => {
      es.close();
    };
  }, []);

  // Debounced server workspace sync when signed in
  useEffect(() => {
    if (!authToken) return;
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      fetch('/api/workspace', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          workspace: {
            profile: state.profile,
            analyses: state.analyses,
            auditLog: state.auditLog,
            checklistDoneIds: state.checklistDoneIds,
          },
        }),
      }).catch(() => {});
    }, 800);
    return () => {
      if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    };
  }, [authToken, state.profile, state.analyses, state.auditLog, state.checklistDoneIds]);

  const navigate = (nextRoute: AppRoute, nextDashTab?: DashboardTab) => {
    if (nextDashTab) setDashboardTab(nextDashTab);
    setRoute(nextRoute);
    setMobileMenuOpen(false);
    setNotifOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenScannerTab = (tab: ScannerTab) => {
    setScannerTab(tab);
    navigate('scanner');
  };

  const handleQuickScan = (raw: string) => {
    const trimmed = raw.trim();
    const looksLikeUrl =
      /^https?:\/\//i.test(trimmed) ||
      (/^[a-z0-9.-]+\.[a-z]{2,}(\/\S*)?$/i.test(trimmed) && !trimmed.includes(' '));

    if (looksLikeUrl) {
      setQuickSeed({ url: trimmed, text: undefined });
      setScannerTab('url');
    } else {
      setQuickSeed({ url: undefined, text: trimmed });
      setScannerTab('message');
    }
    navigate('scanner');
  };

  const handleSaveAnalysis = (record: AnalysisRecord) => {
    setState((prev) => ({
      ...prev,
      analyses: [record, ...prev.analyses.filter((a) => a.id !== record.id)].slice(0, 100),
      auditLog: [
        {
          id: createId('log'),
          action: `Analyzed ${record.inputType}`,
          target: record.inputLabel.slice(0, 60),
          timestamp: new Date().toISOString(),
        },
        ...prev.auditLog,
      ].slice(0, 100),
    }));
  };

  const handleToggleSave = (id: string) => {
    setState((prev) => ({
      ...prev,
      analyses: prev.analyses.map((a) => (a.id === id ? { ...a, saved: !a.saved } : a)),
    }));
  };

  const handleDeleteAnalysis = (id: string) => {
    setState((prev) => ({
      ...prev,
      analyses: prev.analyses.filter((a) => a.id !== id),
    }));
  };

  const handleAddReport = (input: Omit<ScamReport, 'id' | 'createdAt' | 'status' | 'source'>) => {
    const localReport: ScamReport = {
      ...input,
      id: createId('rep'),
      status: 'pending',
      source: 'community',
      createdAt: new Date().toISOString(),
    };
    setState((prev) => ({
      ...prev,
      reports: [localReport, ...prev.reports],
    }));

    fetch('/api/reports', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(input),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.report) {
          setState((prev) => ({
            ...prev,
            reports: [
              data.report as ScamReport,
              ...prev.reports.filter((r) => r.id !== localReport.id && r.id !== data.report.id),
            ],
          }));
        }
      })
      .catch(() => {});
  };

  const handleSubmitCommunityReportFromAnalysis = (record: AnalysisRecord) => {
    handleAddReport({
      category: record.category || 'Phishing',
      title: redactForPrivacy(`${record.category} (${record.inputType} check)`),
      description: redactForPrivacy(record.summary),
      country: state.profile.country === 'Global' ? 'Global' : state.profile.country,
      indicatorType:
        record.inputType === 'website' || record.inputType === 'qr'
          ? 'url'
          : record.inputType === 'video' || record.inputType === 'audio' || record.inputType === 'cross-media'
          ? 'media'
          : 'message',
      indicatorValue: record.staticReport?.hostname || redactForPrivacy(record.inputLabel.slice(0, 60)),
      observedDate: new Date().toISOString().slice(0, 10),
    });
  };

  const handleModerateReport = (id: string, status: ReportStatus) => {
    setState((prev) => ({
      ...prev,
      reports: prev.reports.map((r) => (r.id === id ? { ...r, status } : r)),
    }));
    if (authToken) {
      fetch(`/api/reports/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ status }),
      }).catch(() => {});
    }
  };

  const handleUpdateProfile = (patch: Partial<UserProfile>) => {
    setState((prev) => ({ ...prev, profile: { ...prev.profile, ...patch } }));
  };

  const handleToggleChecklistItem = (id: string) => {
    setState((prev) => ({
      ...prev,
      checklistDoneIds: prev.checklistDoneIds.includes(id)
        ? prev.checklistDoneIds.filter((i) => i !== id)
        : [...prev.checklistDoneIds, id],
    }));
  };

  const handleResetChecklist = () => {
    setState((prev) => ({ ...prev, checklistDoneIds: [] }));
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cyberguard-workspace-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleClearAllData = () => {
    setState((prev) => ({ ...prev, analyses: [], auditLog: [], checklistDoneIds: [] }));
    if (!authToken) {
      clearAppState();
      setState(getDefaultState());
    }
  };

  const handleAuthSuccess = (user: AuthUser, token: string) => {
    setAuthUser(user);
    setAuthToken(token);
    setAuthModalOpen(false);
    navigate('dashboard', 'overview');
  };

  const handleLogout = () => {
    if (authToken) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => {});
    }
    setAuthUser(null);
    setAuthToken(null);
    setDashboardTab('overview');
  };

  const handleDeleteAccount = async (password: string) => {
    if (!authToken) throw new Error('You must be signed in to delete your account.');
    const res = await fetch('/api/auth/account', {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({ password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not delete account.');
    setAuthUser(null);
    setAuthToken(null);
    clearAppState();
    setState(getDefaultState());
    navigate('home');
  };

  const threatsFlagged = state.analyses.filter(
    (a) => a.riskLevel === 'High' || a.riskLevel === 'Critical' || a.riskLevel === 'Suspicious'
  ).length;

  const unreadCount = notifications.filter((n) => !n.read).length;
  const isWorkspaceRoute = !['home', 'about', 'privacy', 'terms', 'contact'].includes(route);
  const userInitials = (authUser?.name || state.profile.name || 'CG')
    .split(/\s+/)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('')
    .slice(0, 2);

  const renderRouteContent = () => (
    <>
      {route === 'home' && (
        <HomeView
          totalScans={state.analyses.length}
          liveServerScans={liveServerScans}
          activeClients={activeClients}
          threatsFlagged={threatsFlagged}
          reports={state.reports}
          liveEvents={liveEvents}
          onNavigate={(r) => navigate(r)}
          onQuickScan={handleQuickScan}
          onOpenScannerTab={handleOpenScannerTab}
        />
      )}

      {route === 'scanner' && (
        <ScannerCenterView
          activeTab={scannerTab}
          onChangeTab={setScannerTab}
          onNavigate={(r) => navigate(r)}
          initialUrl={quickSeed.url}
          initialText={quickSeed.text}
          defaultLanguage={state.profile.preferredLanguage}
          reports={state.reports}
          onAnalysisComplete={handleSaveAnalysis}
          onToggleSave={handleToggleSave}
          onSubmitCommunityReport={handleSubmitCommunityReportFromAnalysis}
          onOpenIncidentResponse={() => navigate('incident')}
        />
      )}

      {route === 'video' && (
        <VideoForensicsView
          defaultLanguage={state.profile.preferredLanguage}
          onSaveAnalysis={handleSaveAnalysis}
          onToggleSave={handleToggleSave}
          onSubmitCommunityReport={handleSubmitCommunityReportFromAnalysis}
          onOpenIncidentResponse={() => navigate('incident')}
        />
      )}

      {route === 'audio' && (
        <AudioForensicsView
          defaultLanguage={state.profile.preferredLanguage}
          onSaveAnalysis={handleSaveAnalysis}
          onToggleSave={handleToggleSave}
          onSubmitCommunityReport={handleSubmitCommunityReportFromAnalysis}
          onOpenIncidentResponse={() => navigate('incident')}
        />
      )}

      {route === 'threats' && (
        <ThreatIntelView
          reports={state.reports}
          defaultCountry={state.profile.country}
          liveScanCount={Math.max(state.analyses.length, liveServerScans)}
          activeClients={activeClients}
          onAddReport={handleAddReport}
        />
      )}

      {route === 'assistant' && (
        <AssistantView defaultLanguage={state.profile.preferredLanguage} />
      )}

      {route === 'extension' && (
        <ExtensionView
          config={browserConfig}
          reports={state.reports}
          onUpdateConfig={setBrowserConfig}
        />
      )}

      {route === 'dashboard' && (
        <DashboardView
          activeTab={dashboardTab}
          onChangeTab={setDashboardTab}
          authUser={authUser}
          authToken={authToken}
          profile={state.profile}
          analyses={state.analyses}
          reports={state.reports}
          checklistDoneIds={state.checklistDoneIds}
          browserConfig={browserConfig}
          onUpdateProfile={handleUpdateProfile}
          onToggleSave={handleToggleSave}
          onDeleteAnalysis={handleDeleteAnalysis}
          onModerateReport={handleModerateReport}
          onToggleChecklistItem={handleToggleChecklistItem}
          onResetChecklist={handleResetChecklist}
          onUpdateBrowserConfig={setBrowserConfig}
          onExportJson={handleExportJson}
          onClearAllData={handleClearAllData}
          onOpenAuthModal={() => setAuthModalOpen(true)}
          onLogout={handleLogout}
          onDeleteAccount={handleDeleteAccount}
          onNavigate={(r) => navigate(r)}
        />
      )}

      {route === 'incident' && (
        <IncidentResponseView
          defaultCountry={state.profile.country}
          checklistDoneIds={state.checklistDoneIds}
          onToggleChecklistItem={handleToggleChecklistItem}
          onResetChecklist={handleResetChecklist}
        />
      )}

      {(route === 'about' || route === 'privacy' || route === 'terms' || route === 'contact') && (
        <InfoPagesView route={route} />
      )}
    </>
  );

  const notificationBell = (
    <div className="relative">
      <button
        type="button"
        aria-label="Live threat notifications"
        onClick={() => {
          setNotifOpen((v) => !v);
          setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
        }}
        className="relative w-9 h-9 rounded-full bg-[#071026] border border-cyan-500/25 hover:border-cyan-300/60 flex items-center justify-center text-slate-200 cursor-pointer"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center">
            {unreadCount}
          </span>
        )}
      </button>

      {notifOpen && (
        <div className="absolute right-0 mt-2 w-80 neon-card rounded-2xl p-4 z-50 space-y-3 shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2">
            <span className="text-xs font-bold text-white">Live Security Alerts</span>
            <span className="text-[10px] font-mono text-emerald-300">{activeClients} live</span>
          </div>
          {notifications.length === 0 ? (
            <p className="text-xs text-slate-400 py-4 text-center">No new real-time alerts yet.</p>
          ) : (
            <ul className="space-y-2 max-h-60 overflow-y-auto">
              {notifications.map((n) => (
                <li key={n.id} className="p-2.5 rounded-xl bg-[#040B1D] border border-slate-800 space-y-0.5 text-xs">
                  <p className="font-semibold text-white">{n.title}</p>
                  <p className="text-slate-400 truncate">{n.detail}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );

  return (
    <div
      className={`min-h-screen flex flex-col bg-[#030816] text-[#E2E8F0] ${
        state.profile.seniorFriendlyMode ? 'text-[17px]' : 'text-[15px]'
      }`}
    >
      {/* Workspace Sidebar Layout for App Modules vs Floating 3-Zone Header for Home/Info */}
      {isWorkspaceRoute ? (
        <div className="flex flex-1 min-h-screen">
          {/* Desktop Persistent Neon Left Sidebar */}
          <aside className="hidden lg:flex flex-col w-60 shrink-0 border-r border-cyan-500/15 bg-[#040A1C]/95 sticky top-0 h-screen p-4 justify-between">
            <div className="space-y-6">
              <button
                type="button"
                onClick={() => navigate('home')}
                className="flex items-center gap-2.5 px-2 text-white font-bold tracking-tight cursor-pointer"
              >
                <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-400/30 to-blue-600/30 border border-cyan-400/50 flex items-center justify-center shadow-[0_0_18px_rgba(34,211,238,0.28)]">
                  <ShieldCheck className="w-4 h-4 text-cyan-300" aria-hidden="true" />
                </span>
                <span className="text-[16px]">
                  CyberGuard <span className="text-cyan-300">AI</span>
                </span>
              </button>

              <nav aria-label="Workspace navigation" className="space-y-1">
                {SIDEBAR_NAV.map((item) => {
                  const Icon = item.icon;
                  const active =
                    item.dashTab !== undefined
                      ? route === 'dashboard' && dashboardTab === item.dashTab
                      : route === item.route;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => navigate(item.route, item.dashTab)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium text-left transition-all cursor-pointer ${
                        active
                          ? 'bg-gradient-to-r from-blue-600/85 to-cyan-500/35 text-white border border-cyan-400/45 shadow-[0_0_20px_rgba(34,211,238,0.25)]'
                          : 'text-slate-400 hover:text-white hover:bg-[#0B1836]/75 border border-transparent'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-cyan-200' : ''}`} />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </div>

            <div className="p-3 rounded-xl bg-[#071026] border border-cyan-500/15 text-[11px] space-y-1">
              <p className="font-semibold text-cyan-300">Real-Time Protection</p>
              <p className="text-slate-400 font-mono tabular-nums">
                {activeClients > 0 ? `${activeClients} active · SSE live` : 'Stream connecting…'}
              </p>
            </div>
          </aside>

          {/* Main Area with Top Utility Bar */}
          <div className="flex-1 flex flex-col min-w-0">
            <header className="sticky top-0 z-40 h-16 px-4 sm:px-6 border-b border-cyan-500/15 bg-[#030816]/85 backdrop-blur-md flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 flex-1 max-w-lg">
                <button
                  type="button"
                  aria-label="Toggle menu"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  className="lg:hidden p-2 rounded-lg border border-slate-800 bg-[#071026] text-slate-200 cursor-pointer"
                >
                  {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </button>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (globalSearch.trim()) handleQuickScan(globalSearch);
                  }}
                  className="relative flex-1 hidden sm:block"
                >
                  <Search className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                  <input
                    type="text"
                    value={globalSearch}
                    onChange={(e) => setGlobalSearch(e.target.value)}
                    placeholder="Search or paste a suspicious URL to scan…"
                    className="w-full pl-10 pr-4 py-2 text-xs rounded-full bg-[#071026] border border-cyan-500/20 text-white placeholder:text-slate-500 focus:border-cyan-300"
                  />
                </form>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                {notificationBell}
                <button
                  type="button"
                  onClick={() => {
                    if (authUser) navigate('dashboard', 'overview');
                    else setAuthModalOpen(true);
                  }}
                  className="inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-full bg-[#071026] border border-cyan-500/25 hover:border-cyan-300/60 text-xs font-semibold text-white cursor-pointer"
                >
                  <span className="w-7 h-7 rounded-full bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center text-[11px] font-bold">
                    {userInitials}
                  </span>
                  <span className="hidden sm:inline">{authUser ? authUser.name.split(' ')[0] : 'Sign in'}</span>
                </button>
              </div>
            </header>

            {mobileMenuOpen && (
              <div className="lg:hidden border-b border-slate-800 bg-[#071026] px-5 py-4 space-y-1.5">
                {SIDEBAR_NAV.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => navigate(item.route, item.dashTab)}
                    className="block w-full text-left px-3 py-2 rounded-lg text-sm text-slate-200 hover:bg-[#0D1E42]"
                  >
                    {item.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => navigate('home')}
                  className="block w-full text-left px-3 py-2 rounded-lg text-sm text-cyan-300"
                >
                  ← Back to Home
                </button>
              </div>
            )}

            <main className="flex-1">{renderRouteContent()}</main>
          </div>
        </div>
      ) : (
        <>
          {/* Strict 3-Zone Floating Header for Home & Info Pages */}
          <header className="sticky top-0 z-40 border-b border-cyan-500/15 bg-[#030816]/80 backdrop-blur-md">
            <div className="max-w-7xl mx-auto px-5 sm:px-6 h-16 flex items-center justify-between gap-6">
              <button
                type="button"
                onClick={() => navigate('home')}
                className="inline-flex items-center gap-2.5 text-white font-bold tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span className="w-8 h-8 rounded-lg bg-gradient-to-br from-cyan-400/25 to-blue-600/30 border border-cyan-400/50 flex items-center justify-center shadow-[0_0_16px_rgba(34,211,238,0.28)]">
                  <ShieldCheck className="w-4 h-4 text-cyan-300" aria-hidden="true" />
                </span>
                <span className="text-[17px]">
                  CyberGuard <span className="text-cyan-300">AI</span>
                </span>
              </button>

              <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-1">
                {HOME_NAV.map((item) => {
                  const active = route === item.route;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={() => navigate(item.route)}
                      className={`px-3.5 py-2 text-sm font-medium rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                        active ? 'text-cyan-300' : 'text-slate-300 hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </nav>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    if (authUser) navigate('dashboard', 'overview');
                    else setAuthModalOpen(true);
                  }}
                  className="hidden sm:inline-flex items-center justify-center px-5 py-2 text-sm font-semibold text-white bg-[#071026] border border-cyan-400/40 hover:border-cyan-300 rounded-full whitespace-nowrap transition-colors cursor-pointer"
                >
                  {authUser ? 'Dashboard' : 'Sign in'}
                </button>
                <button
                  type="button"
                  aria-label="Toggle navigation menu"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  className="md:hidden p-2 rounded-lg border border-slate-800 bg-[#071026] text-slate-200 cursor-pointer"
                >
                  {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                </button>
              </div>
            </div>

            {mobileMenuOpen && (
              <div className="md:hidden border-t border-slate-800 bg-[#071026] px-5 py-4 space-y-2">
                {SIDEBAR_NAV.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => navigate(item.route, item.dashTab)}
                    className="block w-full text-left px-3 py-2 rounded-lg text-sm text-slate-200"
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            )}
          </header>

          <main className="flex-1">{renderRouteContent()}</main>
        </>
      )}

      {/* Footer */}
      <footer className="border-t border-cyan-500/15 bg-[#030816]">
        <div className="max-w-7xl mx-auto px-5 sm:px-6 py-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 text-sm font-bold text-white">
              <ShieldCheck className="w-4 h-4 text-cyan-300" aria-hidden="true" />
              <span>CyberGuard AI</span>
            </div>
            <p className="text-xs text-slate-400">
              CyberGuard AI — Detect Scams. Expose Deepfakes. Defend the Digital World.
            </p>
          </div>
          <nav aria-label="Footer links" className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-400">
            <button type="button" onClick={() => navigate('extension')} className="hover:text-cyan-300 cursor-pointer">Extension</button>
            <button type="button" onClick={() => navigate('incident')} className="hover:text-cyan-300 cursor-pointer">Incident Response</button>
            <button type="button" onClick={() => navigate('dashboard')} className="hover:text-cyan-300 cursor-pointer">Dashboard</button>
            <button type="button" onClick={() => navigate('about')} className="hover:text-cyan-300 cursor-pointer">About</button>
            <button type="button" onClick={() => navigate('contact')} className="hover:text-cyan-300 cursor-pointer">Contact</button>
            <button type="button" onClick={() => navigate('privacy')} className="hover:text-cyan-300 cursor-pointer">Privacy</button>
            <button type="button" onClick={() => navigate('terms')} className="hover:text-cyan-300 cursor-pointer">Terms</button>
          </nav>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={(token, user) => {
          handleAuthSuccess(user, token);
          fetch('/api/workspace', {
            headers: { Authorization: `Bearer ${token}` },
          })
            .then((r) => (r.ok ? r.json() : null))
            .then((data) => {
              if (data?.workspace) {
                setState((prev) => ({
                  ...prev,
                  profile: { ...prev.profile, ...(data.workspace.profile ?? {}) },
                  analyses: Array.isArray(data.workspace.analyses) ? data.workspace.analyses : prev.analyses,
                  auditLog: Array.isArray(data.workspace.auditLog) ? data.workspace.auditLog : prev.auditLog,
                  checklistDoneIds: Array.isArray(data.workspace.checklistDoneIds)
                    ? data.workspace.checklistDoneIds
                    : prev.checklistDoneIds,
                }));
              }
            })
            .catch(() => {});
        }}
      />
    </div>
  );
}
