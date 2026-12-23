export type RiskLevel = 'Low' | 'Moderate' | 'Medium' | 'Suspicious' | 'High' | 'Critical' | 'Inconclusive';

export type MediaVerdict = 'Likely Authentic' | 'Potentially Manipulated' | 'Inconclusive';

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'member';
  createdAt: string;
}

export type AnalysisInputType =
  | 'text'
  | 'image'
  | 'website'
  | 'qr'
  | 'voice'
  | 'phone'
  | 'video'
  | 'audio'
  | 'cross-media';

export type AppRoute =
  | 'home'
  | 'scanner'
  | 'video'
  | 'audio'
  | 'threats'
  | 'assistant'
  | 'extension'
  | 'dashboard'
  | 'incident'
  | 'about'
  | 'privacy'
  | 'terms'
  | 'contact';

export type ScannerTab = 'url' | 'message' | 'qr' | 'cross-media';

export type DashboardTab =
  | 'overview'
  | 'history'
  | 'saved'
  | 'protection'
  | 'incident'
  | 'moderation'
  | 'admin'
  | 'settings';

export interface EvidenceProvenance {
  source: string;
  modelLabel: string;
  decisionPath: 'fast_path' | 'deep_analysis';
  eventId?: string;
  latencyMs?: number;
}

export interface AnalysisCheckItem {
  id: string;
  label: string;
  status: 'checked' | 'not_checked';
  detail: string;
}

export interface BrowserProtectionConfig {
  mode: 'standard' | 'advanced' | 'custom';
  allowlist: string[];
  blocklist: string[];
}

export interface WarningSign {
  phrase: string;
  explanation: string;
  severity: 'low' | 'medium' | 'high';
}

export interface SuspiciousSegment {
  timestampSec: number;
  label: string;
  explanation: string;
  severity: 'low' | 'medium' | 'high';
}

export interface StaticUrlFlag {
  label: string;
  detail: string;
  severity: 'low' | 'medium' | 'high';
}

export interface StaticUrlReport {
  normalizedUrl: string;
  scheme: string;
  hostname: string;
  tld: string;
  path: string;
  hasHttps: boolean;
  isIpLiteral: boolean;
  isPrivateAddress: boolean;
  isPunycode: boolean;
  isShortener: boolean;
  hasAtSymbol: boolean;
  subdomainCount: number;
  urlLength: number;
  suspiciousTld: boolean;
  suspiciousKeywords: string[];
  lookalikeBrand: string | null;
  heuristicFlags: StaticUrlFlag[];
}

export interface OfficialReportingChannel {
  name: string;
  contact: string;
  url: string;
}

export interface AnalysisRecord {
  id: string;
  inputType: AnalysisInputType;
  inputLabel: string;
  inputPreview: string;
  riskLevel: RiskLevel;
  riskScore?: number;
  confidence?: number;
  verdict?: MediaVerdict;
  category: string;
  detectedLanguage?: string;
  extractedText?: string;
  transcript?: string;
  summary: string;
  warningSigns: WarningSign[];
  recommendedActions: string[];
  confidenceNote: string;
  safeToShareSummary?: string;
  redactedPreview?: string;
  brandImpersonation?: string;
  staticReport?: StaticUrlReport;
  inspectionMethod?: string;
  impersonationSigns?: string[];
  syntheticVoiceIndicators?: string[];
  forensicObservations?: string[];
  suspiciousSegments?: SuspiciousSegment[];
  paymentOrDataWarnings?: string[];
  officialReportingChannels?: OfficialReportingChannel[];
  behavioralSignals?: string[];
  payloadKind?: string;
  parsedPaymentDetails?: Array<{ label: string; value: string }>;
  crossMediaDetail?: {
    videoAssessment: string;
    audioAssessment: string;
    syncAnalysis: string;
  };
  audioDualResults?: {
    voiceAuthenticityRisk: {
      verdict?: MediaVerdict;
      riskScore?: number;
      confidence?: number;
      summary: string;
    };
    scamContentRisk: {
      riskLevel?: RiskLevel;
      riskScore?: number;
      confidence?: number;
      summary: string;
    };
  };
  evidenceProvenance?: EvidenceProvenance;
  checksPerformed?: AnalysisCheckItem[];
  framesChecked?: number;
  faceCropsChecked?: number;
  eventId?: string;
  decisionPath?: 'fast_path' | 'deep_analysis';
  latencyMs?: number;
  cached?: boolean;
  analyzedAt: string;
  saved: boolean;
  sharedWithFamilyIds: string[];
}

export type ReportStatus = 'pending' | 'approved' | 'verified' | 'rejected';

export interface ScamReport {
  id: string;
  category: string;
  title: string;
  description: string;
  country: string;
  indicatorType?: 'url' | 'phone' | 'message' | 'email' | 'media' | 'other';
  indicatorValue?: string;
  observedDate: string;
  status: ReportStatus;
  source: 'community' | 'verified_threat_intel';
  createdAt: string;
  moderationNote?: string;
}

export interface AuditLogEntry {
  id: string;
  action: string;
  target: string;
  timestamp: string;
}

export interface UserProfile {
  name: string;
  country: string;
  preferredLanguage: string;
  seniorFriendlyMode: boolean;
  notifyHighRisk: boolean;
  notifyCommunityAlerts: boolean;
  followedCategories: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
}

export interface AppState {
  profile: UserProfile;
  analyses: AnalysisRecord[];
  reports: ScamReport[];
  auditLog: AuditLogEntry[];
  checklistDoneIds: string[];
}
