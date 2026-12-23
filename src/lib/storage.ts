import type { AppState, MediaVerdict, RiskLevel } from '../types';
import { INITIAL_PROFILE, SEED_REPORTS } from '../data/seedData';

const STORAGE_KEY = 'cyberguard_workspace_v1';

export function getDefaultState(): AppState {
  return {
    profile: INITIAL_PROFILE,
    analyses: [],
    reports: SEED_REPORTS,
    auditLog: [],
    checklistDoneIds: [],
  };
}

export function loadAppState(): AppState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return getDefaultState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return {
      profile: { ...INITIAL_PROFILE, ...(parsed.profile ?? {}) },
      analyses: Array.isArray(parsed.analyses) ? parsed.analyses : [],
      reports: Array.isArray(parsed.reports) && parsed.reports.length > 0 ? parsed.reports : SEED_REPORTS,
      auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
      checklistDoneIds: Array.isArray(parsed.checklistDoneIds) ? parsed.checklistDoneIds : [],
    };
  } catch {
    return getDefaultState();
  }
}

export function saveAppState(state: AppState): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

export function clearAppState(): void {
  try {
    window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function redactForPrivacy(input: string): string {
  return input
    .replace(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}\b/g, '[redacted-email]')
    .replace(/\b(?:\d[ -]*?){13,16}\b/g, '[redacted-card]')
    .replace(/\b\d{3}-\d{2}-\d{4}\b/g, '[redacted-id]')
    .replace(/(?:\+?\d{1,3}[\s.-]?)?\(?\d{3,5}\)?[\s.-]?\d{3,5}[\s.-]?\d{3,5}/g, (match) => {
      const digits = match.replace(/\D/g, '');
      if (digits.length >= 8) {
        return `[redacted-phone-${digits.slice(-2)}]`;
      }
      return match;
    });
}

export function getRiskFromScore(score: number): RiskLevel {
  if (score <= 20) return 'Low';
  if (score <= 40) return 'Moderate';
  if (score <= 60) return 'Suspicious';
  if (score <= 80) return 'High';
  return 'Critical';
}

export function getRiskMeta(level: RiskLevel): {
  label: string;
  headline: string;
  textClass: string;
  surfaceClass: string;
  borderClass: string;
  barClass: string;
  hex: string;
} {
  switch (level) {
    case 'Critical':
      return {
        label: 'Critical Risk',
        headline: 'Strong indicators of a severe threat. Stop interacting immediately.',
        textClass: 'text-[#FCA5A5]',
        surfaceClass: 'bg-[#2A0E14]/90',
        borderClass: 'border-[#F87171]/35',
        barClass: 'bg-[#EF4444]',
        hex: '#F87171',
      };
    case 'High':
      return {
        label: 'High Risk',
        headline: 'Multiple serious warning signs detected. Do not click, pay, or share details.',
        textClass: 'text-[#FDBA74]',
        surfaceClass: 'bg-[#2A150B]/90',
        borderClass: 'border-[#FB923C]/35',
        barClass: 'bg-[#F97316]',
        hex: '#FB923C',
      };
    case 'Suspicious':
    case 'Medium':
      return {
        label: level === 'Suspicious' ? 'Suspicious' : 'Moderate Risk',
        headline: 'Notable anomalies found. Verify independently before trusting this content.',
        textClass: 'text-[#FDE68A]',
        surfaceClass: 'bg-[#261D09]/90',
        borderClass: 'border-[#F59E0B]/35',
        barClass: 'bg-[#F59E0B]',
        hex: '#F59E0B',
      };
    case 'Moderate':
      return {
        label: 'Moderate Risk',
        headline: 'Minor caution signals detected. Confirm sender identity through official channels.',
        textClass: 'text-[#FDE047]',
        surfaceClass: 'bg-[#23200A]/80',
        borderClass: 'border-[#EAB308]/30',
        barClass: 'bg-[#EAB308]',
        hex: '#EAB308',
      };
    case 'Inconclusive':
      return {
        label: 'Inconclusive',
        headline: 'Evidence is insufficient for a reliable classification. Seek an independent source.',
        textClass: 'text-[#CBD5E1]',
        surfaceClass: 'bg-[#111927]',
        borderClass: 'border-slate-700',
        barClass: 'bg-slate-400',
        hex: '#94A3B8',
      };
    case 'Low':
    default:
      return {
        label: 'Safe indicators / Low Risk',
        headline: 'Low risk indicators found. This does not guarantee absolute safety.',
        textClass: 'text-[#6EE7B7]',
        surfaceClass: 'bg-[#09211B]/90',
        borderClass: 'border-[#34D399]/30',
        barClass: 'bg-[#10B981]',
        hex: '#34D399',
      };
  }
}

export function getVerdictMeta(verdict: MediaVerdict): { textClass: string; borderClass: string; bgClass: string } {
  if (verdict === 'Potentially Manipulated') {
    return { textClass: 'text-[#FDBA74]', borderClass: 'border-[#FB923C]/40', bgClass: 'bg-[#2A150B]/80' };
  }
  if (verdict === 'Likely Authentic') {
    return { textClass: 'text-[#6EE7B7]', borderClass: 'border-[#34D399]/35', bgClass: 'bg-[#09211B]/80' };
  }
  return { textClass: 'text-[#CBD5E1]', borderClass: 'border-slate-700', bgClass: 'bg-[#111927]' };
}

export function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return iso.slice(0, 10);
  }
}

export function formatTimestamp(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function createId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  try {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return 'unavailable';
  }
}
