import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Info, LifeBuoy, RotateCcw } from 'lucide-react';
import { OFFICIAL_REPORTING_DIRECTORY } from '../data/seedData';
import { isSafeHttpUrl } from '../lib/storage';

interface IncidentResponseViewProps {
  defaultCountry: string;
  checklistDoneIds: string[];
  onToggleChecklistItem: (id: string) => void;
  onResetChecklist: () => void;
  embedded?: boolean;
}

type IncidentTypeId = 'payment' | 'card' | 'otp_password' | 'clicked_link' | 'remote_app';

interface IncidentPlaybook {
  id: IncidentTypeId;
  label: string;
  shortDesc: string;
  urgencyNote: string;
  steps: Array<{ id: string; title: string; detail: string }>;
  accountSteps: string[];
}

const INCIDENT_PLAYBOOKS: IncidentPlaybook[] = [
  {
    id: 'payment',
    label: 'Sent money / UPI / wire',
    shortDesc: 'Transferred cash, authorized a UPI collect/QR payment, or sent crypto.',
    urgencyNote: 'Contact your bank or payment app immediately—faster reporting improves the chance of freezing the destination account.',
    steps: [
      {
        id: 'ir-pay-1',
        title: 'Contact your bank or payment provider',
        detail: 'Use the official number on the back of your card or inside the verified banking app to report unauthorized or fraudulent transfers.',
      },
      {
        id: 'ir-pay-2',
        title: 'Preserve transaction evidence',
        detail: 'Save the UTR/reference ID, recipient handle or wallet address, exact timestamp, amount, and screenshots of the conversation.',
      },
      {
        id: 'ir-pay-3',
        title: 'File a national cybercrime report',
        detail: 'Submit the saved reference IDs and screenshots to your country’s official reporting portal listed below.',
      },
      {
        id: 'ir-pay-4',
        title: 'Reject "recovery agent" offers',
        detail: 'Anyone online promising to retrieve lost money or crypto for an upfront fee is running a secondary recovery scam.',
      },
    ],
    accountSteps: [
      'Lower daily transfer limits inside your banking app temporarily.',
      'Enable instant SMS/app transaction alerts for every debit.',
      'Change your banking password and PIN from a separate clean device if suspicious links were opened.',
    ],
  },
  {
    id: 'card',
    label: 'Shared card details',
    shortDesc: 'Entered card number, expiry, or CVV on a fake store or phishing page.',
    urgencyNote: 'Lock or cancel the affected card first to stop follow-on charges.',
    steps: [
      {
        id: 'ir-card-1',
        title: 'Freeze and replace the card',
        detail: 'Lock the card immediately in your banking app, then request a replacement card with a new number.',
      },
      {
        id: 'ir-card-2',
        title: 'Review recent & pending transactions',
        detail: 'Check for small test charges as well as large purchases and dispute any unauthorized debits.',
      },
      {
        id: 'ir-card-3',
        title: 'Disable recurring card authorizations',
        detail: 'Ask your issuer to block any unexpected merchant subscriptions linked to the compromised card.',
      },
      {
        id: 'ir-card-4',
        title: 'Document the phishing site or invoice',
        detail: 'Save the URL, merchant name shown on your statement, and screenshots before filing a report.',
      },
    ],
    accountSteps: [
      'Switch saved payment cards out of your shopping apps only after receiving the replacement.',
      'Watch account statements closely for the next 60 days.',
    ],
  },
  {
    id: 'otp_password',
    label: 'Shared password or OTP',
    shortDesc: 'Read aloud a one-time passcode or typed login credentials into a fake form.',
    urgencyNote: 'Assume the attacker may try to access your email first to reset other accounts.',
    steps: [
      {
        id: 'ir-otp-1',
        title: 'Reset your primary email & affected password',
        detail: 'Change passwords immediately using a unique, strong passphrase you have not used elsewhere.',
      },
      {
        id: 'ir-otp-2',
        title: 'Sign out of all active sessions',
        detail: 'In account security settings, revoke unfamiliar browsers, phones, and third-party app permissions.',
      },
      {
        id: 'ir-otp-3',
        title: 'Enable app-based two-factor authentication',
        detail: 'Prefer an authenticator app or passkey/hardware key instead of SMS OTP where supported.',
      },
      {
        id: 'ir-otp-4',
        title: 'Check mail forwarding rules',
        detail: 'Scammers often add hidden forwarding rules so they keep seeing password-reset emails.',
      },
    ],
    accountSteps: [
      'Notify your mobile carrier if you suspect SIM-swap activity.',
      'Warn close contacts if your messaging or email account sent spam.',
    ],
  },
  {
    id: 'clicked_link',
    label: 'Clicked suspicious link',
    shortDesc: 'Opened an unknown link from SMS, email, WhatsApp, or QR code.',
    urgencyNote: 'Simply opening a link rarely compromises a modern updated device—entering data or installing files is the main risk.',
    steps: [
      {
        id: 'ir-lnk-1',
        title: 'Close the browser tab immediately',
        detail: 'Do not enter passwords, download files, or accept browser notification/permission prompts.',
      },
      {
        id: 'ir-lnk-2',
        title: 'Delete any downloaded files',
        detail: 'Check your Downloads folder and remove any unexpected APK, EXE, DMG, or ZIP files without opening them.',
      },
      {
        id: 'ir-lnk-3',
        title: 'Run a built-in device security scan',
        detail: 'Use Windows Security, macOS XProtect/system updates, or Google Play Protect to verify the device.',
      },
      {
        id: 'ir-lnk-4',
        title: 'Clear browser site data',
        detail: 'Clear cookies/cache and revoke unexpected push notification permissions in browser settings.',
      },
    ],
    accountSteps: [
      'If you typed any login details on the opened page, switch to the "Shared password or OTP" playbook immediately.',
    ],
  },
  {
    id: 'remote_app',
    label: 'Installed remote-access app',
    shortDesc: 'Downloaded a screen-sharing tool at a caller’s request.',
    urgencyNote: 'Disconnect the device from Wi-Fi and mobile data right away to sever live access.',
    steps: [
      {
        id: 'ir-rem-1',
        title: 'Disconnect from the internet immediately',
        detail: 'Turn on Airplane Mode or switch off Wi-Fi so the caller can no longer view or control your screen.',
      },
      {
        id: 'ir-rem-2',
        title: 'Uninstall the remote-access application',
        detail: 'While offline, remove the screen-sharing app and revoke any Accessibility or Device Admin permissions it requested.',
      },
      {
        id: 'ir-rem-3',
        title: 'Use a separate device to contact your bank',
        detail: 'Change banking and email passwords from a clean phone or computer before reconnecting the affected device.',
      },
      {
        id: 'ir-rem-4',
        title: 'Run a full malware scan or factory reset',
        detail: 'For phones/laptops used heavily for banking after a remote session, a verified backup + full reset is safest.',
      },
    ],
    accountSteps: [
      'Save the caller’s phone number and the name of the installed app for your cybercrime report.',
      'Check SMS/email logs for any OTPs received during the call.',
    ],
  },
];

export function IncidentResponseView({
  defaultCountry,
  checklistDoneIds,
  onToggleChecklistItem,
  onResetChecklist,
  embedded = false,
}: IncidentResponseViewProps) {
  const [incidentType, setIncidentType] = useState<IncidentTypeId>('payment');
  const [country, setCountry] = useState(() => {
    const found = OFFICIAL_REPORTING_DIRECTORY.find((d) => d.country === defaultCountry);
    return found ? found.country : OFFICIAL_REPORTING_DIRECTORY[0].country;
  });
  const [notes, setNotes] = useState('');
  const [copied, setCopied] = useState(false);

  const playbook = useMemo(
    () => INCIDENT_PLAYBOOKS.find((p) => p.id === incidentType) || INCIDENT_PLAYBOOKS[0],
    [incidentType]
  );

  const portal = useMemo(
    () => OFFICIAL_REPORTING_DIRECTORY.find((d) => d.country === country) || OFFICIAL_REPORTING_DIRECTORY[0],
    [country]
  );

  const completedCount = playbook.steps.filter((s) => checklistDoneIds.includes(s.id)).length;

  const summaryText = useMemo(() => {
    const lines = [
      'CyberGuard AI Incident Summary',
      `Date prepared: ${new Date().toISOString().slice(0, 10)}`,
      `Incident type: ${playbook.label}`,
      `Country / jurisdiction: ${portal.country}`,
      `Official reporting agency: ${portal.agency} (${portal.contact})`,
      `Official portal: ${portal.url}`,
      '',
      'Brief incident notes (avoid passwords/PINs):',
      notes.trim() || '[Add amount, date/time, sender ID, transaction reference ID, and screenshots]',
      '',
      'Checklist progress:',
      ...playbook.steps.map((s) => `[${checklistDoneIds.includes(s.id) ? 'x' : ' '}] ${s.title}`),
      '',
      'Notice: This summary is for personal preparation when contacting banks or official authorities. Lost funds cannot be guaranteed recoverable.',
    ];
    return lines.join('\n');
  }, [playbook, portal, notes, checklistDoneIds]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable
    }
  };

  const handleDownload = () => {
    const blob = new Blob([summaryText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cyberguard-incident-summary-${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className={embedded ? 'space-y-6' : 'max-w-5xl mx-auto px-5 sm:px-6 py-10 space-y-8'}>
      <div className="space-y-2">
        <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#FCA5A5]">
          <LifeBuoy className="w-4 h-4" aria-hidden="true" />
          <span>Emergency response assistant</span>
        </div>
        <h1 className={embedded ? 'text-2xl font-bold tracking-tight text-white' : 'text-3xl font-bold tracking-tight text-white'}>
          Incident Response Guide
        </h1>
        <p className="text-sm sm:text-base text-slate-400 max-w-2xl">
          Calm, step-by-step guidance if you already paid, shared sensitive details, clicked a suspicious link, or granted remote access.
        </p>
      </div>

      {/* Step 1: Select situation + country */}
      <section className="bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white">1. What happened?</h2>
            <p className="text-xs text-slate-400">Choose the closest situation to tailor your emergency checklist.</p>
          </div>
          <div className="space-y-1 min-w-[200px]">
            <label htmlFor="incident-country" className="text-xs font-semibold text-slate-200 block">
              Country / reporting authority
            </label>
            <select
              id="incident-country"
              value={country}
              onChange={(e) => setCountry(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg border border-slate-700 bg-[#060B14] text-white"
            >
              {OFFICIAL_REPORTING_DIRECTORY.map((d) => (
                <option key={d.country} value={d.country}>{d.country}</option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {INCIDENT_PLAYBOOKS.map((item) => {
            const active = item.id === incidentType;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setIncidentType(item.id)}
                className={`text-left p-4 rounded-xl border transition-colors cursor-pointer space-y-1 ${
                  active
                    ? 'border-[#38BDF8] bg-[#101A2C]'
                    : 'border-slate-800 bg-[#060B14] hover:border-slate-600'
                }`}
              >
                <p className={`text-sm font-semibold ${active ? 'text-[#38BDF8]' : 'text-white'}`}>
                  {item.label}
                </p>
                <p className="text-xs text-slate-400 leading-relaxed">{item.shortDesc}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Step 2: Priority Emergency Checklist */}
      <section className="bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-white">2. Priority emergency checklist</h2>
            <p className="text-xs text-[#FDBA74] max-w-2xl">{playbook.urgencyNote}</p>
          </div>
          <div className="flex items-center gap-3 text-xs shrink-0">
            <span className="font-mono tabular-nums text-slate-300">
              {completedCount} / {playbook.steps.length} done
            </span>
            {completedCount > 0 && (
              <button
                type="button"
                onClick={onResetChecklist}
                className="inline-flex items-center gap-1 text-slate-400 hover:text-white cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        <ul className="divide-y divide-slate-800/80 border-t border-slate-800">
          {playbook.steps.map((step) => {
            const checked = checklistDoneIds.includes(step.id);
            return (
              <li key={step.id} className="py-3.5">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => onToggleChecklistItem(step.id)}
                    className="mt-1 rounded border-slate-700 accent-[#3B82F6]"
                  />
                  <span className="space-y-0.5">
                    <span className={`block text-sm font-semibold ${checked ? 'line-through text-slate-500' : 'text-white'}`}>
                      {step.title}
                    </span>
                    <span className="block text-sm text-slate-400 leading-relaxed">{step.detail}</span>
                  </span>
                </label>
              </li>
            );
          })}
        </ul>

        <div className="pt-3 border-t border-slate-800 space-y-2">
          <h3 className="text-sm font-semibold text-white">Account &amp; identity follow-up</h3>
          <ul className="space-y-1.5 text-sm text-slate-300 list-disc pl-5">
            {playbook.accountSteps.map((s) => (
              <li key={s}>{s}</li>
            ))}
          </ul>
        </div>
      </section>

      {/* Step 3: Official Reporting Portal */}
      <section className="bg-[#0B1220] border border-slate-800 rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-400">Official reporting portal · {portal.country}</p>
          <h2 className="text-lg font-semibold text-white">{portal.agency}</h2>
          <p className="text-sm font-mono text-[#38BDF8]">{portal.contact}</p>
        </div>
        {isSafeHttpUrl(portal.url) && (
          <a
            href={portal.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            <span>Open official portal</span>
            <ExternalLink className="w-4 h-4" aria-hidden="true" />
          </a>
        )}
      </section>

      {/* Step 4: Copyable / Downloadable Summary */}
      <section className="bg-[#0B1220] border border-slate-800 rounded-2xl p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-white">3. Prepare an incident report summary</h2>
          <p className="text-xs text-slate-400">
            Keep details strictly factual for your bank or cybercrime filing. Never include passwords, full card numbers, or PINs here.
          </p>
        </div>

        <textarea
          rows={3}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional notes: approximate date/time, amount transferred, reference ID, or caller number..."
          className="w-full rounded-lg border border-slate-700 bg-[#060B14] px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 resize-y"
        />

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#2563EB] hover:bg-[#3B82F6] rounded-lg transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-4 h-4 text-[#6EE7B7]" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Summary copied' : 'Copy summary'}</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-slate-200 border border-slate-700 bg-[#060B14] hover:bg-[#101A2C] rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Download .txt</span>
          </button>
        </div>

        <div className="flex items-start gap-2.5 p-3.5 rounded-lg bg-[#060B14] border border-slate-800 text-xs text-slate-400 leading-relaxed">
          <Info className="w-4 h-4 text-[#38BDF8] shrink-0 mt-0.5" aria-hidden="true" />
          <span>
            CyberGuard AI cannot recover funds, contact banks on your behalf, or guarantee that losses will be reversed. Be cautious of anyone claiming guaranteed fund recovery for a fee.
          </span>
        </div>
      </section>
    </div>
  );
}
