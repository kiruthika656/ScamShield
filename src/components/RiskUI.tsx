import React, { useState } from 'react';
import { ShieldCheck, ShieldAlert, AlertTriangle, HelpCircle, Shield } from 'lucide-react';
import type { RiskLevel } from '../types';
import { getRiskMeta } from '../lib/storage';

export function RiskIcon({ level, className = 'w-5 h-5' }: { level: RiskLevel; className?: string }) {
  switch (level) {
    case 'Critical':
    case 'High':
      return <ShieldAlert className={className} aria-hidden="true" />;
    case 'Suspicious':
    case 'Medium':
    case 'Moderate':
      return <AlertTriangle className={className} aria-hidden="true" />;
    case 'Inconclusive':
      return <HelpCircle className={className} aria-hidden="true" />;
    case 'Low':
    default:
      return <ShieldCheck className={className} aria-hidden="true" />;
  }
}

export function InlineRiskLabel({ level }: { level: RiskLevel }) {
  const meta = getRiskMeta(level);
  return (
    <span className={`inline-flex items-center gap-1.5 text-xs font-semibold whitespace-nowrap ${meta.textClass}`}>
      <RiskIcon level={level} className="w-3.5 h-3.5 shrink-0" />
      <span>{meta.label}</span>
    </span>
  );
}

export function SafeImage({
  src,
  alt,
  fallbackTitle,
  className = '',
}: {
  src: string;
  alt: string;
  fallbackTitle: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={`flex flex-col items-center justify-center gap-3 bg-gradient-to-br from-[#0B1220] via-[#101C33] to-[#060B14] text-slate-300 p-6 ${className}`}
      >
        <Shield className="w-10 h-10 text-[#38BDF8]" aria-hidden="true" />
        <span className="text-sm font-medium text-center">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
