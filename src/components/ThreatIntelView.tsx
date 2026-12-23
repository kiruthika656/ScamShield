import React, { useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Database,
  Flag,
  Flame,
  Network,
  Search,
  Send,
  ShieldCheck,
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
import type { ScamReport } from '../types';
import { COUNTRIES, SCAM_CATEGORIES } from '../data/seedData';
import { formatShortDate, redactForPrivacy } from '../lib/storage';
import { WorldThreatMap } from './CyberVisuals';

interface ThreatIntelViewProps {
  reports: ScamReport[];
  defaultCountry: string;
  liveScanCount?: number;
  activeClients?: number;
  onAddReport: (report: Omit<ScamReport, 'id' | 'createdAt' | 'status' | 'source'>) => void;
}

type IntelTab = 'overview' | 'database' | 'campaigns' | 'graph' | 'submit';

export function ThreatIntelView({
  reports,
  defaultCountry,
  liveScanCount = 0,
  activeClients = 0,
  onAddReport,
}: ThreatIntelViewProps) {
  const [tab, setTab] = useState<IntelTab>('overview');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState<'all' | 'verified' | 'approved' | 'pending'>('all');

  // Submit form state
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<string>(SCAM_CATEGORIES[0]);
  const [country, setCountry] = useState(defaultCountry === 'Global' ? 'India' : defaultCountry);
  const [indicatorType, setIndicatorType] = useState<NonNullable<ScamReport['indicatorType']>>('url');
  const [indicatorValue, setIndicatorValue] = useState('');
  const [description, setDescription] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitErr, setSubmitErr] = useState<string | null>(null);

  const [activeNode, setActiveNode] = useState<string | null>(null);

  const visibleReports = useMemo(
    () => reports.filter((r) => r.status !== 'rejected'),
    [reports]
  );

  const stats = useMemo(() => {
    const verified = visibleReports.filter((r) => r.status === 'verified').length;
    const approved = visibleReports.filter((r) => r.status === 'approved').length;
    const pending = visibleReports.filter((r) => r.status === 'pending').length;
    return { total: visibleReports.length, verified, approved, pending };
  }, [visibleReports]);

  const trendingThreats = useMemo(() => {
    const map = new Map<string, number>();
    visibleReports.forEach((r) => {
      map.set(r.category, (map.get(r.category) || 0) + 1);
    });
    const total = Math.max(1, visibleReports.length);
    return Array.from(map.entries())
      .map(([name, count]) => ({
        name,
        count,
        pct: Number(((count / total) * 100).toFixed(1)),
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);
  }, [visibleReports]);

  const activityChartData = useMemo(() => {
    const dateMap = new Map<string, number>();
    visibleReports.forEach((r) => {
      const key = (r.observedDate || r.createdAt).slice(5, 10);
      dateMap.set(key, (dateMap.get(key) || 0) + 1);
    });
    return Array.from(dateMap.entries())
      .map(([day, count]) => ({ day, count }))
      .sort((a, b) => a.day.localeCompare(b.day))
      .slice(-8);
  }, [visibleReports]);

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    return visibleReports.filter((r) => {
      if (categoryFilter !== 'All' && r.category !== categoryFilter) return false;
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q) ||
        (r.indicatorValue || '').toLowerCase().includes(q) ||
        r.country.toLowerCase().includes(q)
      );
    });
  }, [visibleReports, search, categoryFilter, statusFilter]);

  const campaigns = useMemo(() => {
    const groups = new Map<string, ScamReport[]>();
    visibleReports.forEach((r) => {
      const list = groups.get(r.category) || [];
      list.push(r);
      groups.set(r.category, list);
    });
    return Array.from(groups.entries())
      .map(([cat, items]) => ({
        category: cat,
        items,
        countries: Array.from(new Set(items.map((i) => i.country))),
        verifiedCount: items.filter((i) => i.status === 'verified').length,
      }))
      .sort((a, b) => b.items.length - a.items.length);
  }, [visibleReports]);

  const graphData = useMemo(() => {
    const cats = Array.from(new Set(visibleReports.map((r) => r.category))).slice(0, 6);
    const center = { x: 380, y: 185 };
    const nodes: Array<{
      id: string;
      label: string;
      kind: 'hub' | 'category' | 'indicator';
      x: number;
      y: number;
      detail: string;
    }> = [
      {
        id: 'hub',
        label: 'Threat Network',
        kind: 'hub',
        x: center.x,
        y: center.y,
        detail: `${visibleReports.length} tracked threat indicators across ${cats.length} active clusters.`,
      },
    ];
    const edges: Array<{ from: string; to: string; verified: boolean }> = [];

    cats.forEach((cat, idx) => {
      const angle = (idx / Math.max(1, cats.length)) * Math.PI * 2 - Math.PI / 2;
      const cx = center.x + Math.cos(angle) * 115;
      const cy = center.y + Math.sin(angle) * 95;
      const catId = `cat-${idx}`;
      const catReports = visibleReports.filter((r) => r.category === cat);

      nodes.push({
        id: catId,
        label: cat.length > 16 ? `${cat.slice(0, 14)}…` : cat,
        kind: 'category',
        x: cx,
        y: cy,
        detail: `${cat}: ${catReports.length} report(s), ${catReports.filter((r) => r.status === 'verified').length} verified.`,
      });
      edges.push({ from: 'hub', to: catId, verified: true });

      const sample = catReports[0];
      if (sample) {
        const ix = center.x + Math.cos(angle) * 205;
        const iy = center.y + Math.sin(angle) * 150;
        const indId = `ind-${sample.id}`;
        nodes.push({
          id: indId,
          label: sample.indicatorValue
            ? sample.indicatorValue.slice(0, 18)
            : sample.title.slice(0, 18),
          kind: 'indicator',
          x: ix,
          y: iy,
          detail: `${sample.title} (${sample.status}) · ${sample.country}`,
        });
        edges.push({ from: catId, to: indId, verified: sample.status === 'verified' });
      }
    });

    return { nodes, edges };
  }, [visibleReports]);

  const handleSubmitReport = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || description.trim().length < 15) {
      setSubmitErr('Please provide a clear title and a brief description (at least 15 characters).');
      return;
    }
    setSubmitErr(null);

    onAddReport({
      title: redactForPrivacy(title.trim()),
      category,
      country,
      indicatorType,
      indicatorValue: indicatorValue.trim() ? redactForPrivacy(indicatorValue.trim()) : undefined,
      description: redactForPrivacy(description.trim()),
      observedDate: new Date().toISOString().slice(0, 10),
    });

    setTitle('');
    setIndicatorValue('');
    setDescription('');
    setSubmitted(true);
  };

  const selectedGraphNode = graphData.nodes.find((n) => n.id === activeNode) || graphData.nodes[0];

  const tabs: Array<{ id: IntelTab; label: string }> = [
    { id: 'overview', label: 'Global Threat Map' },
    { id: 'database', label: 'Verified database' },
    { id: 'campaigns', label: 'Campaigns' },
    { id: 'graph', label: 'Threat graph' },
    { id: 'submit', label: 'Submit report' },
  ];

  return (
    <div className="max-w-7xl mx-auto px-5 sm:px-6 py-8 space-y-7">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold uppercase tracking-wider text-cyan-400">
            Module 9 · Real-Time Community Threat Intelligence
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-white">
            Community Threat Dashboard
          </h1>
          <p className="text-sm text-slate-400">
            Together for a safer internet. Monitor live reports, regional threat clusters, and verified advisories.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setTab('submit')}
          className="neon-btn-gradient inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white rounded-full cursor-pointer self-start shrink-0"
        >
          <Flag className="w-4 h-4" aria-hidden="true" />
          <span>Report a Threat +</span>
        </button>
      </header>

      {/* Tabs */}
      <nav aria-label="Threat intelligence sections" className="flex flex-wrap gap-2 border-b border-slate-800 pb-3">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg transition-colors cursor-pointer ${
              tab === t.id
                ? 'bg-blue-600 text-white shadow-[0_0_18px_rgba(59,130,246,0.45)]'
                : 'text-slate-400 hover:text-white hover:bg-[#0B1836]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {/* Overview Tab — Neon Map + Trending Threats + Real-Time Activity */}
      {tab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            {/* Global Interactive Threat Map */}
            <div className="lg:col-span-6 flex flex-col">
              <WorldThreatMap
                reports={visibleReports}
                onSelectCountry={(c) => {
                  setSearch(c === 'Global' ? '' : c);
                }}
              />
            </div>

            {/* Trending Threats % Panel */}
            <div className="lg:col-span-3 neon-card rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex items-center gap-2 text-sm font-bold text-white">
                  <Flame className="w-4 h-4 text-rose-400" aria-hidden="true" />
                  <span>Trending Threats</span>
                </div>
                <ul className="space-y-3.5">
                  {trendingThreats.map((item) => (
                    <li key={item.name} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="text-slate-200 truncate">{item.name}</span>
                        <span className="font-mono font-semibold tabular-nums text-cyan-300">{item.pct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-400 to-cyan-400"
                          style={{ width: `${Math.max(8, item.pct)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
              <p className="text-[11px] text-slate-500">
                Share of {stats.total} active community &amp; verified reports.
              </p>
            </div>

            {/* Real-Time Activity Panel */}
            <div className="lg:col-span-3 neon-card rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="text-center space-y-1">
                <p className="text-xs font-semibold text-slate-300 flex items-center justify-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-cyan-400" aria-hidden="true" />
                  <span>Real-Time Activity</span>
                </p>
                <p className="font-mono text-4xl font-bold tabular-nums text-white pt-1">
                  +{stats.total}
                </p>
                <p className="text-xs text-slate-400">
                  Active reports · {activeClients > 0 ? `${activeClients} live` : 'Stream ready'}
                </p>
              </div>

              <div className="h-[115px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activityChartData}>
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#071026',
                        border: '1px solid #38BDF8',
                        borderRadius: '0.5rem',
                        color: '#E2E8F0',
                        fontSize: '11px',
                      }}
                    />
                    <Bar dataKey="count" radius={[3, 3, 0, 0]}>
                      {activityChartData.map((_, i) => (
                        <Cell key={i} fill={i === activityChartData.length - 1 ? '#22D3EE' : '#3B82F6'} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-800/80 text-center text-[11px]">
                <div>
                  <p className="font-mono text-base font-bold text-emerald-300 tabular-nums">{stats.verified}</p>
                  <p className="text-slate-400">Verified</p>
                </div>
                <div>
                  <p className="font-mono text-base font-bold text-cyan-300 tabular-nums">{liveScanCount}</p>
                  <p className="text-slate-400">Live Scans</p>
                </div>
              </div>
            </div>
          </div>

          {/* Glowing Community Protection Banner */}
          <div className="neon-card-emerald rounded-2xl px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3 text-sm text-emerald-100">
              <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/50 flex items-center justify-center shrink-0">
                <ShieldCheck className="w-5 h-5 text-emerald-300" aria-hidden="true" />
              </div>
              <p>
                <span className="font-bold text-emerald-300">Community Protection:</span>{' '}
                {stats.verified} verified threat advisories and {stats.pending} pending review reports are helping shield users in real time.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('database')}
              className="text-xs font-semibold text-emerald-300 hover:text-emerald-200 whitespace-nowrap cursor-pointer"
            >
              Browse database →
            </button>
          </div>
        </div>
      )}

      {/* Searchable Database Tab */}
      {tab === 'database' && (
        <div className="space-y-5">
          <div className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search domains, deepfake keywords, countries, or categories…"
                className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-cyan-500/25 bg-[#071026] text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-300"
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg border border-cyan-500/25 bg-[#071026] text-white"
            >
              <option value="All">All categories</option>
              {SCAM_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="px-3 py-2 text-sm rounded-lg border border-cyan-500/25 bg-[#071026] text-white"
            >
              <option value="all">All statuses</option>
              <option value="verified">Verified intel</option>
              <option value="approved">Community approved</option>
              <option value="pending">Pending review</option>
            </select>
          </div>

          <div className="neon-card rounded-2xl overflow-x-auto">
            <table className="w-full text-left text-sm min-w-[680px]">
              <thead className="border-b border-slate-800 text-xs text-slate-400">
                <tr>
                  <th className="px-5 py-3 font-medium">Status</th>
                  <th className="px-5 py-3 font-medium">Threat report</th>
                  <th className="px-5 py-3 font-medium">Category</th>
                  <th className="px-5 py-3 font-medium">Indicator</th>
                  <th className="px-5 py-3 font-medium">Region</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredReports.map((r) => (
                  <tr key={r.id} className="hover:bg-[#0D1E42]/60 transition-colors">
                    <td className="px-5 py-3.5 text-xs whitespace-nowrap">
                      <span className={r.status === 'verified' ? 'text-emerald-300 font-semibold' : r.status === 'approved' ? 'text-cyan-300 font-semibold' : 'text-amber-300'}>
                        {r.status === 'verified' ? 'Verified' : r.status === 'approved' ? 'Approved' : 'Pending'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 max-w-xs">
                      <p className="font-medium text-white">{r.title}</p>
                      <p className="text-xs text-slate-400 mt-0.5 line-clamp-2">{r.description}</p>
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-300 whitespace-nowrap">{r.category}</td>
                    <td className="px-5 py-3.5 font-mono text-xs text-cyan-200 max-w-[200px] truncate">
                      {r.indicatorValue || '—'}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-400 whitespace-nowrap">
                      {r.country} · {formatShortDate(r.observedDate)}
                    </td>
                  </tr>
                ))}
                {filteredReports.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-10 text-center text-sm text-slate-400">
                      <Database className="w-5 h-5 mx-auto mb-2 text-slate-600" aria-hidden="true" />
                      No matching threat reports found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Campaign Clusters Tab */}
      {tab === 'campaigns' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {campaigns.map((camp) => (
            <div key={camp.category} className="neon-card rounded-xl p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-white">{camp.category}</h3>
                  <p className="text-xs text-slate-400 mt-0.5">{camp.countries.join(', ')}</p>
                </div>
                <span className="font-mono text-xs text-cyan-300 tabular-nums">
                  {camp.items.length} report{camp.items.length > 1 ? 's' : ''}
                </span>
              </div>
              <ul className="space-y-1.5 text-xs text-slate-300 border-t border-slate-800/80 pt-3">
                {camp.items.slice(0, 3).map((item) => (
                  <li key={item.id} className="flex items-start gap-2">
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>{item.title}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-slate-500">
                {camp.verifiedCount} verified intelligence entry(ies) in cluster
              </p>
            </div>
          ))}
        </div>
      )}

      {/* Interactive Threat Graph Tab */}
      {tab === 'graph' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-8 neon-card rounded-2xl p-4 overflow-x-auto">
            <svg viewBox="0 0 760 370" className="w-full min-w-[580px] h-auto" role="img" aria-label="Threat correlation network graph">
              {graphData.edges.map((edge, idx) => {
                const from = graphData.nodes.find((n) => n.id === edge.from);
                const to = graphData.nodes.find((n) => n.id === edge.to);
                if (!from || !to) return null;
                return (
                  <line
                    key={idx}
                    x1={from.x}
                    y1={from.y}
                    x2={to.x}
                    y2={to.y}
                    stroke={edge.verified ? '#22D3EE' : '#818CF8'}
                    strokeOpacity={edge.verified ? 0.65 : 0.45}
                    strokeWidth={edge.verified ? 2 : 1.5}
                    strokeDasharray={edge.verified ? undefined : '5 4'}
                  />
                );
              })}

              {graphData.nodes.map((node) => {
                const isSelected = selectedGraphNode?.id === node.id;
                const fill =
                  node.kind === 'hub'
                    ? '#2563EB'
                    : node.kind === 'category'
                    ? '#0B1836'
                    : '#040B1D';
                const stroke = isSelected
                  ? '#22D3EE'
                  : node.kind === 'hub'
                  ? '#60A5FA'
                  : node.kind === 'category'
                  ? '#38BDF8'
                  : '#64748B';
                const r = node.kind === 'hub' ? 26 : node.kind === 'category' ? 18 : 11;
                return (
                  <g key={node.id} className="cursor-pointer" onClick={() => setActiveNode(node.id)}>
                    <circle cx={node.x} cy={node.y} r={r} fill={fill} stroke={stroke} strokeWidth={isSelected ? 3 : 1.8} />
                    <text
                      x={node.x}
                      y={node.y + r + 14}
                      textAnchor="middle"
                      fill="#E2E8F0"
                      fontSize={node.kind === 'hub' ? 11 : 10}
                      fontWeight={node.kind === 'hub' ? 600 : 400}
                    >
                      {node.label}
                    </text>
                  </g>
                );
              })}
            </svg>
            <div className="flex flex-wrap items-center gap-5 px-2 pt-2 text-[11px] text-slate-400">
              <span>Solid line = Verified intelligence link</span>
              <span>Dashed line = Pending / community-submitted link</span>
            </div>
          </div>

          <div className="lg:col-span-4 neon-card rounded-2xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
              <Network className="w-4 h-4" aria-hidden="true" />
              <span>Selected node</span>
            </div>
            <h3 className="text-base font-semibold text-white">{selectedGraphNode?.label}</h3>
            <p className="text-sm text-slate-300 leading-relaxed">{selectedGraphNode?.detail}</p>
          </div>
        </div>
      )}

      {/* Submit Community Report Tab */}
      {tab === 'submit' && (
        <form onSubmit={handleSubmitReport} className="max-w-2xl neon-card rounded-2xl p-6 space-y-5">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
              <Flag className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Real-time broadcast</span>
            </div>
            <h2 className="text-lg font-semibold text-white">Report a suspicious scam or deepfake</h2>
            <p className="text-xs text-slate-400">
              Personal emails, card-length numbers, and phone numbers are masked automatically before entering moderation and broadcasting live.
            </p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rep-title" className="text-xs font-semibold text-slate-200 block">Short headline</label>
            <input
              id="rep-title"
              type="text"
              value={title}
              onChange={(e) => { setTitle(e.target.value); setSubmitted(false); }}
              placeholder="e.g., Fake courier redelivery SMS asking for ₹49 card fee"
              className="w-full px-3 py-2 text-sm rounded-lg border border-cyan-500/25 bg-[#040B1D] text-white placeholder:text-slate-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="rep-cat" className="text-xs font-semibold text-slate-200 block">Threat category</label>
              <select
                id="rep-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-cyan-500/25 bg-[#040B1D] text-white"
              >
                {SCAM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="rep-country" className="text-xs font-semibold text-slate-200 block">Country / region</label>
              <select
                id="rep-country"
                value={country}
                onChange={(e) => setCountry(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-cyan-500/25 bg-[#040B1D] text-white"
              >
                {COUNTRIES.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="rep-ind-type" className="text-xs font-semibold text-slate-200 block">Indicator type</label>
              <select
                id="rep-ind-type"
                value={indicatorType}
                onChange={(e) => setIndicatorType(e.target.value as typeof indicatorType)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-cyan-500/25 bg-[#040B1D] text-white"
              >
                <option value="url">URL / Domain</option>
                <option value="phone">Phone / Handle</option>
                <option value="message">SMS / Chat</option>
                <option value="email">Email</option>
                <option value="media">Video / Audio</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="sm:col-span-2 space-y-1.5">
              <label htmlFor="rep-ind-val" className="text-xs font-semibold text-slate-200 block">Suspicious indicator (optional)</label>
              <input
                id="rep-ind-val"
                type="text"
                value={indicatorValue}
                onChange={(e) => setIndicatorValue(e.target.value)}
                placeholder="e.g., bank-kyc-alert[.]top or Telegram handle"
                className="w-full px-3 py-2 text-sm rounded-lg border border-cyan-500/25 bg-[#040B1D] text-white placeholder:text-slate-500 font-mono text-xs"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="rep-desc" className="text-xs font-semibold text-slate-200 block">What happened?</label>
            <textarea
              id="rep-desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the tactics, urgency claims, or payment requests without including passwords or OTPs…"
              className="w-full px-3 py-2 text-sm rounded-lg border border-cyan-500/25 bg-[#040B1D] text-white placeholder:text-slate-500"
            />
          </div>

          {submitErr && <p role="alert" className="text-xs text-rose-300">{submitErr}</p>}
          {submitted && (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-300">
              <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Report redacted, saved, and broadcast live to connected dashboards.</span>
            </div>
          )}

          <button
            type="submit"
            className="neon-btn-gradient inline-flex items-center gap-2 px-5 py-2.5 text-sm font-bold text-white rounded-lg cursor-pointer"
          >
            <Send className="w-4 h-4" aria-hidden="true" />
            <span>Submit for review</span>
          </button>
        </form>
      )}
    </div>
  );
}
