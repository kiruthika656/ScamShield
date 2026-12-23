import type { ScamReport, UserProfile } from '../types';

export const SCAM_CATEGORIES = [
  'Phishing',
  'Banking fraud',
  'Fake job & internship scams',
  'Deepfake video',
  'Cloned voice / audio',
  'QR & payment scams',
  'Investment & crypto scams',
  'Fake shopping websites',
  'Impersonation scams',
  'Technical support scams',
  'Lottery and prize scams',
] as const;

export const SUPPORTED_LANGUAGES = [
  'English',
  'Hindi',
  'Tamil',
  'Telugu',
  'Malayalam',
  'Kannada',
  'Bengali',
  'Marathi',
  'Spanish',
  'French',
] as const;

export const COUNTRIES = [
  'Global',
  'India',
  'United States',
  'United Kingdom',
  'Canada',
  'Australia',
  'Singapore',
  'Germany',
  'France',
  'Brazil',
] as const;

export const SAMPLE_SCAM_PROMPTS = [
  {
    label: 'Fake internship offer',
    text: 'Congratulations! You are shortlisted for a remote AI Data Analyst Internship paying ₹45,000/month. No interview needed! Pay a refundable ₹1,499 registration & laptop dispatch deposit today via Telegram @HR_FastHire.',
  },
  {
    label: 'Bank KYC phishing',
    text: 'URGENT: Your bank account will be frozen in 2 hours due to pending KYC verification. Share the 6-digit OTP sent to your phone or update details at https://hdfc-kyc-update.top/login immediately.',
  },
  {
    label: 'Lottery advance-fee',
    text: 'You won ₹25,00,000 in the International Lucky Draw! Transfer ₹999 processing charges within 90 minutes to unlock your bank transfer at http://claim-prize-now.xyz/winner.',
  },
  {
    label: 'Routine order update',
    text: 'Your order #40892 from Coastal Books has shipped via standard courier. Estimated delivery is Thursday, May 14. Track it inside your account order history—we never ask for OTPs or payment details by SMS.',
  },
];

export const INITIAL_PROFILE: UserProfile = {
  name: 'CyberGuard Workspace',
  country: 'India',
  preferredLanguage: 'English',
  seniorFriendlyMode: false,
  notifyHighRisk: true,
  notifyCommunityAlerts: true,
  followedCategories: ['Phishing', 'Deepfake video', 'Cloned voice / audio', 'QR & payment scams'],
};

export const SEED_REPORTS: ScamReport[] = [
  {
    id: 'ref-001',
    category: 'Banking fraud',
    title: 'Fake KYC suspension SMS harvesting OTPs',
    description:
      'Messages claim a bank account will be locked within hours unless the user clicks a lookalike domain and enters a one-time passcode.',
    country: 'India',
    indicatorType: 'url',
    indicatorValue: 'kyc-verify-account[.]top',
    observedDate: '2026-12-20',
    status: 'verified',
    source: 'verified_threat_intel',
    createdAt: '2026-12-20T10:15:00Z',
  },
  {
    id: 'ref-002',
    category: 'Deepfake video',
    title: 'AI-cloned executive investment endorsement clip',
    description:
      'Short social videos pair synthetic lip-sync overlays with urgent claims of guaranteed 300% crypto returns via external deposit portals.',
    country: 'Global',
    indicatorType: 'media',
    indicatorValue: 'Synthetic avatar lip-sync drift',
    observedDate: '2026-12-19',
    status: 'verified',
    source: 'verified_threat_intel',
    createdAt: '2026-12-19T14:20:00Z',
  },
  {
    id: 'ref-003',
    category: 'Cloned voice / audio',
    title: 'Impersonated relative emergency bail call',
    description:
      'Callers play short synthetic voice snippets mimicking a family member asking for immediate UPI or wire transfers while demanding secrecy.',
    country: 'India',
    indicatorType: 'phone',
    indicatorValue: 'Spoofed caller ID · emergency lure',
    observedDate: '2026-12-18',
    status: 'verified',
    source: 'verified_threat_intel',
    createdAt: '2026-12-18T11:30:00Z',
  },
  {
    id: 'ref-004',
    category: 'Fake job & internship scams',
    title: 'Prepaid task-boosting remote recruitment offer',
    description:
      'Senders promise high daily pay for simple video likes or reviews, then require growing upfront deposits to unlock earnings.',
    country: 'Global',
    indicatorType: 'message',
    indicatorValue: 'Telegram VIP task groups',
    observedDate: '2026-12-16',
    status: 'verified',
    source: 'verified_threat_intel',
    createdAt: '2026-12-16T09:00:00Z',
  },
  {
    id: 'ref-005',
    category: 'QR & payment scams',
    title: 'UPI refund QR collect deception',
    description:
      'Fraudulent marketplace buyers send payment QR codes instructing sellers to enter their UPI PIN to "receive" a refund.',
    country: 'India',
    indicatorType: 'url',
    indicatorValue: 'upi://pay?pa=refund-desk@okaxis',
    observedDate: '2026-12-15',
    status: 'verified',
    source: 'verified_threat_intel',
    createdAt: '2026-12-15T15:10:00Z',
  },
  {
    id: 'ref-006',
    category: 'Phishing',
    title: 'Missed parcel redelivery fee text',
    description:
      'Impersonates postal and courier brands claiming an incomplete address and requesting a small fee to harvest card details.',
    country: 'United States',
    indicatorType: 'url',
    indicatorValue: 'usps-redeliver-notice[.]click',
    observedDate: '2026-12-14',
    status: 'verified',
    source: 'verified_threat_intel',
    createdAt: '2026-12-14T16:45:00Z',
  },
  {
    id: 'ref-007',
    category: 'Technical support scams',
    title: 'Browser lock pop-up requesting remote desktop access',
    description:
      'Fake malware alert directs users to call a toll-free line and install screen-sharing software to inspect banking apps.',
    country: 'United Kingdom',
    indicatorType: 'phone',
    indicatorValue: '+44 800-000-[redacted]',
    observedDate: '2026-12-12',
    status: 'approved',
    source: 'community',
    createdAt: '2026-12-12T13:00:00Z',
  },
  {
    id: 'ref-008',
    category: 'Fake shopping websites',
    title: 'Clearance electronics store with wire-only checkout',
    description:
      'Ads promote 80% discounts while disabling card protections and requesting direct transfers with no verifiable merchant address.',
    country: 'Global',
    indicatorType: 'url',
    indicatorValue: 'mega-flash-deals[.]shop',
    observedDate: '2026-12-10',
    status: 'pending',
    source: 'community',
    createdAt: '2026-12-10T19:30:00Z',
  },
];

export const OFFICIAL_REPORTING_DIRECTORY = [
  { country: 'India', agency: 'National Cyber Crime Reporting Portal', contact: 'Helpline 1930', url: 'https://cybercrime.gov.in' },
  { country: 'United States', agency: 'FTC ReportFraud', contact: '1-877-382-4357', url: 'https://reportfraud.ftc.gov' },
  { country: 'United Kingdom', agency: 'Action Fraud', contact: '0300 123 2040', url: 'https://www.actionfraud.police.uk' },
  { country: 'Canada', agency: 'Canadian Anti-Fraud Centre', contact: '1-888-495-8501', url: 'https://antifraudcentre-centreantifraude.ca' },
  { country: 'Australia', agency: 'Scamwatch (ACCC)', contact: 'Online report portal', url: 'https://www.scamwatch.gov.au' },
  { country: 'Singapore', agency: 'ScamShield Helpline', contact: '1799', url: 'https://www.scamshield.gov.sg' },
];
