import React, { useMemo, useState } from 'react';
import { AlertTriangle, Minus, Plus, ShieldCheck } from 'lucide-react';
import type { ScamReport } from '../types';

interface RadialGaugeProps {
  value: number | null | undefined;
  max?: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  sublabel?: string;
  tone?: 'crimson' | 'amber' | 'emerald' | 'cyan' | 'violet';
}

const TONE_MAP = {
  crimson: {
    start: '#FB7185',
    end: '#E11D48',
    glow: 'rgba(244, 63, 94, 0.55)',
    text: 'text-[#FDA4AF]',
  },
  amber: {
    start: '#FDE68A',
    end: '#F59E0B',
    glow: 'rgba(245, 158, 11, 0.5)',
    text: 'text-[#FDE68A]',
  },
  emerald: {
    start: '#34D399',
    end: '#10B981',
    glow: 'rgba(16, 185, 129, 0.5)',
    text: 'text-[#6EE7B7]',
  },
  cyan: {
    start: '#67E8F9',
    end: '#3B82F6',
    glow: 'rgba(34, 211, 238, 0.5)',
    text: 'text-[#67E8F9]',
  },
  violet: {
    start: '#C084FC',
    end: '#6366F1',
    glow: 'rgba(168, 85, 247, 0.5)',
    text: 'text-[#D8B4FE]',
  },
};

export function RadialGauge({
  value,
  max = 100,
  size = 168,
  strokeWidth = 13,
  label,
  sublabel,
  tone = 'cyan',
}: RadialGaugeProps) {
  const hasValue = typeof value === 'number' && Number.isFinite(value);
  const safeVal = hasValue ? Math.max(0, Math.min(max, Math.round(value))) : 0;
  const ratio = hasValue ? safeVal / max : 0;
  const r = (size - strokeWidth) / 2 - 4;
  const cx = size / 2;
  const cy = size / 2;
  const arcFraction = 0.78;
  const circumference = 2 * Math.PI * r;
  const trackLen = circumference * arcFraction;
  const progressLen = trackLen * ratio;
  const gradId = `gauge-${tone}-${size}-${hasValue ? safeVal : 'na'}`;
  const palette = TONE_MAP[tone];

  return (
    <div className="flex flex-col items-center justify-center shrink-0">
      <div className="relative" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="overflow-visible">
          <defs>
            <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor={palette.start} />
              <stop offset="100%" stopColor={palette.end} />
            </linearGradient>
            <filter id={`${gradId}-glow`} x="-35%" y="-35%" width="170%" height="170%">
              <feGaussianBlur stdDeviation="4" result="coloredBlur" />
              <feMerge>
                <feMergeNode in="coloredBlur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <g transform={`rotate(${90 + (1 - arcFraction) * 180} ${cx} ${cy})`}>
            <circle
              cx={cx}
              cy={cy}
              r={r}
              fill="none"
              stroke="rgba(51, 65, 85, 0.55)"
              strokeWidth={strokeWidth}
              strokeDasharray={`${trackLen} ${circumference}`}
              strokeLinecap="round"
            />
            {hasValue && (
              <circle
                cx={cx}
                cy={cy}
                r={r}
                fill="none"
                stroke={`url(#${gradId})`}
                strokeWidth={strokeWidth}
                strokeDasharray={`${progressLen} ${circumference}`}
                strokeLinecap="round"
                filter={`url(#${gradId}-glow)`}
                style={{ transition: 'stroke-dasharray 0.7s cubic-bezier(0.22, 1, 0.36, 1)' }}
              />
            )}
          </g>
        </svg>

        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
          <span
            className="font-mono font-bold tabular-nums text-white tracking-tight"
            style={{ fontSize: hasValue ? Math.round(size * 0.25) : Math.round(size * 0.16) }}
          >
            {hasValue ? safeVal : 'N/A'}
          </span>
          <span className="text-[11px] font-mono text-slate-400 -mt-0.5">
            {hasValue ? `/ ${max}` : 'Not available'}
          </span>
        </div>
      </div>

      {label && <p className={`text-sm font-semibold -mt-2 ${palette.text}`}>{label}</p>}
      {sublabel && <p className="text-[11px] text-slate-400 mt-0.5">{sublabel}</p>}
    </div>
  );
}

const COUNTRY_COORDS: Record<string, { x: number; y: number }> = {
  'United States': { x: 185, y: 145 },
  Canada: { x: 195, y: 95 },
  Brazil: { x: 280, y: 245 },
  'United Kingdom': { x: 392, y: 108 },
  France: { x: 405, y: 128 },
  Germany: { x: 422, y: 112 },
  India: { x: 562, y: 178 },
  Singapore: { x: 618, y: 215 },
  Australia: { x: 688, y: 268 },
  Global: { x: 472, y: 168 },
};

export function WorldThreatMap({
  reports,
  onSelectCountry,
}: {
  reports: ScamReport[];
  onSelectCountry?: (country: string) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<string | null>(null);

  const markers = useMemo(() => {
    const map = new Map<string, { country: string; count: number; verified: number; latest: string }>();
    reports
      .filter((r) => r.status !== 'rejected')
      .forEach((r) => {
        const key = COUNTRY_COORDS[r.country] ? r.country : 'Global';
        const prev = map.get(key) || { country: key, count: 0, verified: 0, latest: r.title };
        prev.count += 1;
        if (r.status === 'verified') prev.verified += 1;
        map.set(key, prev);
      });
    return Array.from(map.values());
  }, [reports]);

  const activeMarker = markers.find((m) => m.country === selected) || markers[0];

  return (
    <div className="relative rounded-xl border border-cyan-500/20 bg-[#040B1D] overflow-hidden">
      <div className="absolute inset-0 neon-grid-bg opacity-60 pointer-events-none" />

      <div className="relative overflow-hidden">
        <svg
          viewBox="0 0 800 340"
          className="w-full h-auto transition-transform duration-300"
          style={{ transform: `scale(${zoom})`, transformOrigin: '50% 50%' }}
          role="img"
          aria-label="Global threat report map"
        >
          <defs>
            <radialGradient id="beacon-red" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FB7185" stopOpacity="0.95" />
              <stop offset="65%" stopColor="#F43F5E" stopOpacity="0.35" />
              <stop offset="100%" stopColor="#F43F5E" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="beacon-cyan" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#67E8F9" stopOpacity="0.95" />
              <stop offset="65%" stopColor="#22D3EE" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#22D3EE" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Stylized glowing world continents */}
          <g fill="rgba(59, 130, 246, 0.22)" stroke="rgba(96, 165, 250, 0.42)" strokeWidth="1.2">
            {/* North America */}
            <path d="M95,72 L160,55 L235,62 L258,95 L230,128 L208,158 L195,180 L175,182 L152,155 L125,138 L108,108 Z" />
            {/* Greenland */}
            <path d="M270,38 L315,30 L328,55 L292,66 Z" />
            {/* South America */}
            <path d="M235,198 L280,202 L316,232 L302,272 L274,312 L252,302 L244,258 L226,225 Z" />
            {/* Europe */}
            <path d="M380,82 L442,72 L470,96 L456,125 L418,136 L390,126 L380,104 Z" />
            {/* Africa */}
            <path d="M390,142 L448,140 L488,168 L480,222 L456,272 L428,266 L414,225 L392,190 Z" />
            {/* Asia */}
            <path d="M468,78 L585,68 L675,92 L690,136 L652,162 L630,202 L585,198 L555,212 L525,180 L485,160 L465,122 Z" />
            {/* Southeast Asia / Indonesia */}
            <path d="M602,216 L640,214 L656,228 L616,232 Z" />
            {/* Australia */}
            <path d="M645,248 L715,246 L732,278 L705,302 L658,292 Z" />
          </g>

          {/* Subtle connecting network arcs */}
          <g stroke="rgba(56, 189, 248, 0.28)" strokeWidth="1" fill="none" strokeDasharray="4 4">
            <path d="M185,145 Q370,65 562,178" />
            <path d="M392,108 Q490,95 562,178" />
            <path d="M562,178 Q625,188 688,268" />
            <path d="M185,145 Q235,195 280,245" />
          </g>

          {/* Live Threat Beacons */}
          {markers.map((m) => {
            const coord = COUNTRY_COORDS[m.country] || COUNTRY_COORDS.Global;
            const isSelected = activeMarker?.country === m.country;
            const isHot = m.verified > 0 || m.count >= 2;
            const r = Math.min(22, 11 + m.count * 3);
            return (
              <g
                key={m.country}
                className="cursor-pointer"
                onClick={() => {
                  setSelected(m.country);
                  onSelectCountry?.(m.country);
                }}
              >
                <circle cx={coord.x} cy={coord.y} r={r} fill={isHot ? 'url(#beacon-red)' : 'url(#beacon-cyan)'} />
                <circle
                  cx={coord.x}
                  cy={coord.y}
                  r={7}
                  fill="none"
                  stroke={isHot ? '#FB7185' : '#22D3EE'}
                  strokeWidth={1.6}
                  className="beacon-pulse"
                />
                <circle
                  cx={coord.x}
                  cy={coord.y}
                  r={isSelected ? 5.5 : 4.2}
                  fill={isHot ? '#FFF1F2' : '#ECFEFF'}
                  stroke={isHot ? '#F43F5E' : '#06B6D4'}
                  strokeWidth={2}
                />
              </g>
            );
          })}
        </svg>
      </div>

      {/* Zoom Controls */}
      <div className="absolute bottom-3 left-3 flex flex-col gap-1.5">
        <button
          type="button"
          aria-label="Zoom in map"
          onClick={() => setZoom((z) => Math.min(1.6, Number((z + 0.2).toFixed(1))))}
          className="w-7 h-7 rounded-lg bg-[#071026]/90 border border-slate-700 text-slate-200 hover:border-cyan-400 flex items-center justify-center cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          aria-label="Zoom out map"
          onClick={() => setZoom((z) => Math.max(1, Number((z - 0.2).toFixed(1))))}
          className="w-7 h-7 rounded-lg bg-[#071026]/90 border border-slate-700 text-slate-200 hover:border-cyan-400 flex items-center justify-center cursor-pointer"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Active Country Readout */}
      {activeMarker && (
        <div className="absolute bottom-3 right-3 max-w-[230px] rounded-xl bg-[#071026]/92 backdrop-blur-md border border-cyan-500/30 px-3.5 py-2.5 text-xs shadow-lg">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-white">{activeMarker.country}</span>
            <span className="font-mono tabular-nums text-[#FDA4AF]">{activeMarker.count} report{activeMarker.count > 1 ? 's' : ''}</span>
          </div>
          <p className="text-[11px] text-slate-400 truncate mt-0.5">{activeMarker.latest}</p>
        </div>
      )}
    </div>
  );
}

export function PhishingBrowserGraphic({ riskScore }: { riskScore: number }) {
  const isDanger = riskScore >= 60;
  return (
    <div className="relative rounded-xl border border-slate-700/80 bg-[#050C20] p-4 overflow-hidden flex items-center justify-center min-h-[168px]">
      <div
        className={`absolute inset-0 pointer-events-none ${
          isDanger
            ? 'bg-[radial-gradient(circle_at_60%_50%,rgba(244,63,94,0.22),transparent_65%)]'
            : 'bg-[radial-gradient(circle_at_60%_50%,rgba(16,185,129,0.18),transparent_65%)]'
        }`}
      />
      <div className="relative w-full max-w-[230px] rounded-lg border border-slate-700 bg-[#0A1633] shadow-2xl overflow-hidden">
        <div className="flex items-center gap-1.5 px-3 py-2 border-b border-slate-700/80 bg-[#071026]">
          <span className="w-2 h-2 rounded-full bg-rose-400/80" />
          <span className="w-2 h-2 rounded-full bg-amber-400/80" />
          <span className="w-2 h-2 rounded-full bg-emerald-400/80" />
          <span className="ml-2 h-2 flex-1 rounded bg-slate-800" />
        </div>
        <div className="p-4 flex flex-col items-center justify-center gap-2 text-center">
          {isDanger ? (
            <>
              <div className="w-11 h-11 rounded-full bg-rose-500/20 border border-rose-400/60 flex items-center justify-center shadow-[0_0_24px_rgba(244,63,94,0.45)]">
                <AlertTriangle className="w-5 h-5 text-rose-400" />
              </div>
              <span className="font-mono text-xs font-bold tracking-[0.2em] uppercase text-rose-300 border border-rose-500/50 bg-rose-950/70 px-2.5 py-0.5 rounded -rotate-3">
                Phishing Warning
              </span>
            </>
          ) : (
            <>
              <div className="w-11 h-11 rounded-full bg-emerald-500/20 border border-emerald-400/60 flex items-center justify-center shadow-[0_0_24px_rgba(16,185,129,0.4)]">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
              </div>
              <span className="font-mono text-[11px] font-semibold tracking-wider uppercase text-emerald-300">
                Low Risk Structure
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
