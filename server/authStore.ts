import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Confine storage strictly inside <project-root>/.data/
const DATA_DIR = path.resolve(__dirname, '..', '.data');
const STORE_FILE = path.resolve(DATA_DIR, 'scamshield-store.json');

if (!STORE_FILE.startsWith(DATA_DIR + path.sep)) {
  throw new Error('Invalid store path configuration.');
}

export type UserRole = 'admin' | 'member';

export interface StoredUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  passwordSalt: string;
  passwordHash: string;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
}

export interface StoredWorkspace {
  profile: Record<string, unknown>;
  analyses: unknown[];
  family: {
    groupName: string;
    members: unknown[];
    sharedAlerts: unknown[];
  };
  quizBestScore: number | null;
  checklistDoneIds: string[];
  updatedAt: string;
}

export interface StoredReport {
  id: string;
  category: string;
  title: string;
  description: string;
  country: string;
  indicatorType?: string;
  indicatorValue?: string;
  observedDate: string;
  status: 'pending' | 'approved' | 'verified' | 'rejected';
  source: 'community' | 'verified_threat_intel';
  createdAt: string;
  submittedByUserId?: string;
  moderationNote?: string;
}

export interface StoredAuditEntry {
  id: string;
  action: string;
  target: string;
  actorEmail: string;
  timestamp: string;
}

export interface StoredFeedback {
  id: string;
  eventId?: string;
  analysisType: string;
  rating: 'helpful' | 'false_positive' | 'missed_threat';
  note?: string;
  timestamp: string;
}

interface PersistedData {
  users: StoredUser[];
  workspaces: Record<string, StoredWorkspace>;
  reports: StoredReport[];
  auditLog: StoredAuditEntry[];
  feedback: StoredFeedback[];
}

const DEFAULT_PERSISTED_DATA: PersistedData = {
  users: [],
  workspaces: {},
  reports: [],
  auditLog: [],
  feedback: [],
};

// In-memory active sessions (tokens never persisted to browser localStorage)
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;
const sessions = new Map<string, { userId: string; expiresAt: number }>();

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
  }
}

export function loadStore(): PersistedData {
  try {
    ensureDataDir();
    if (!fs.existsSync(STORE_FILE)) {
      return structuredClone(DEFAULT_PERSISTED_DATA);
    }
    const raw = fs.readFileSync(STORE_FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<PersistedData>;
    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      workspaces: parsed.workspaces && typeof parsed.workspaces === 'object' ? parsed.workspaces : {},
      reports: Array.isArray(parsed.reports) ? parsed.reports : [],
      auditLog: Array.isArray(parsed.auditLog) ? parsed.auditLog : [],
      feedback: Array.isArray(parsed.feedback) ? parsed.feedback : [],
    };
  } catch {
    return structuredClone(DEFAULT_PERSISTED_DATA);
  }
}

export function saveStore(data: PersistedData): void {
  ensureDataDir();
  const tmpFile = path.resolve(DATA_DIR, `store.${crypto.randomBytes(6).toString('hex')}.tmp`);
  if (!tmpFile.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid temporary store path.');
  }
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
  fs.renameSync(tmpFile, STORE_FILE);
}

export function toPublicUser(user: StoredUser): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
  };
}

export function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

export function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

export function createSessionToken(userId: string): string {
  const token = crypto.randomBytes(32).toString('base64url');
  sessions.set(token, { userId, expiresAt: Date.now() + SESSION_TTL_MS });
  return token;
}

export function getSessionUser(token: string | undefined): StoredUser | null {
  if (!token) return null;
  const entry = sessions.get(token);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    sessions.delete(token);
    return null;
  }
  const store = loadStore();
  return store.users.find((u) => u.id === entry.userId) ?? null;
}

export function revokeSessionToken(token: string | undefined): void {
  if (!token) return;
  sessions.delete(token);
}

export function revokeAllUserSessions(userId: string): void {
  for (const [token, entry] of sessions.entries()) {
    if (entry.userId === userId) {
      sessions.delete(token);
    }
  }
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
