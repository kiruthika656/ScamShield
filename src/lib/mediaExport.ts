import { jsPDF } from 'jspdf';
import type { AnalysisRecord, MediaVerdict } from '../types';
import type { SampledVideoFrame, ValidatedMediaKind } from './mediaForensics';
import { formatFileSize } from './mediaForensics';
import { formatTimestamp } from './storage';

export interface EnhancementSettings {
  brightness: number;
  contrast: number;
  saturate: number;
  blurNoise: number;
}

export interface ExportReferenceInfo {
  name: string;
  kind: ValidatedMediaKind;
  sizeBytes: number;
  durationSec: number;
  width: number;
  height: number;
  sha256: string;
  hashMatches: boolean;
}

export interface ExportMediaPayload {
  fileName: string;
  fileSizeBytes: number;
  mediaKind: ValidatedMediaKind;
  width: number;
  height: number;
  durationSec: number;
  sha256: string;
  studioSrc: string;
  selectedFrameTimestampSec?: number;
  frames: SampledVideoFrame[];
  enhancements: EnhancementSettings;
  result: AnalysisRecord | null;
  reference: ExportReferenceInfo | null;
}

function buildFilterCss(s: EnhancementSettings): string {
  const blurPart = s.blurNoise > 0 ? ` blur(${s.blurNoise.toFixed(1)}px)` : '';
  return `brightness(${s.brightness}%) contrast(${s.contrast}%) saturate(${s.saturate}%)${blurPart}`;
}

function safeFileBase(name: string): string {
  const withoutExt = name.replace(/\.[^.]+$/, '');
  const cleaned = withoutExt.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return cleaned.slice(0, 48) || 'media';
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image data for export.'));
    img.src = src;
  });
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to encode PNG output.'));
        return;
      }
      resolve(blob);
    }, 'image/png');
  });
}

export async function exportEnhancedPng(params: {
  src: string;
  fileName: string;
  enhancements: EnhancementSettings;
  frameLabel?: string;
}): Promise<void> {
  const img = await loadImageElement(params.src);
  const maxEdge = 2560;
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable for PNG export.');

  // Apply only selected enhancement adjustments; never draw the crop guide
  ctx.filter = buildFilterCss(params.enhancements);
  ctx.drawImage(img, 0, 0, w, h);
  ctx.filter = 'none';

  const blob = await canvasToPngBlob(canvas);
  const suffix = params.frameLabel ? `-${safeFileBase(params.frameLabel)}` : '';
  triggerBlobDownload(blob, `cyberguard-enhanced-${safeFileBase(params.fileName)}${suffix}.png`);
}

function drawContained(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  boxW: number,
  boxH: number
): void {
  const iw = img.naturalWidth || 1;
  const ih = img.naturalHeight || 1;
  const ratio = Math.min(boxW / iw, boxH / ih);
  const dw = iw * ratio;
  const dh = ih * ratio;
  const dx = x + (boxW - dw) / 2;
  const dy = y + (boxH - dh) / 2;
  ctx.drawImage(img, dx, dy, dw, dh);
}

export async function exportComparisonPng(params: {
  src: string;
  fileName: string;
  enhancements: EnhancementSettings;
  sourceLabel?: string;
}): Promise<void> {
  const img = await loadImageElement(params.src);
  const natW = img.naturalWidth || 1;
  const natH = img.naturalHeight || 1;
  const maxPanelW = 960;
  const maxPanelH = 640;
  const scale = Math.min(1, maxPanelW / natW, maxPanelH / natH);
  const panelW = Math.max(320, Math.round(natW * scale));
  const panelH = Math.max(220, Math.round(natH * scale));

  const pad = 28;
  const gap = 24;
  const headerH = 74;
  const labelH = 34;
  const footerH = 44;
  const totalW = pad * 2 + panelW * 2 + gap;
  const totalH = headerH + labelH + panelH + footerH + pad;

  const canvas = document.createElement('canvas');
  canvas.width = totalW;
  canvas.height = totalH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas context unavailable for comparison PNG export.');

  // Background
  ctx.fillStyle = '#060B14';
  ctx.fillRect(0, 0, totalW, totalH);

  // Header
  ctx.fillStyle = '#F8FAFC';
  ctx.font = 'bold 22px system-ui, -apple-system, sans-serif';
  ctx.fillText('CyberGuard AI — Before / After Comparison', pad, 34);

  ctx.fillStyle = '#94A3B8';
  ctx.font = '13px monospace';
  const metaText = `${params.fileName}${params.sourceLabel ? ` · ${params.sourceLabel}` : ''} · Brightness ${params.enhancements.brightness}% · Contrast ${params.enhancements.contrast}% · Saturation ${params.enhancements.saturate}% · Noise softening ${params.enhancements.blurNoise.toFixed(1)}px`;
  ctx.fillText(metaText.slice(0, 140), pad, 58);

  const yLabels = headerH + 22;
  const yPanels = headerH + labelH;
  const leftX = pad;
  const rightX = pad + panelW + gap;

  // Column labels
  ctx.fillStyle = '#E2E8F0';
  ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('Original', leftX, yLabels);

  ctx.fillStyle = '#38BDF8';
  ctx.fillText('Client-enhanced', rightX, yLabels);

  // Panel backgrounds
  ctx.fillStyle = '#000000';
  ctx.fillRect(leftX, yPanels, panelW, panelH);
  ctx.fillRect(rightX, yPanels, panelW, panelH);

  // Original panel (unmodified, no crop guide)
  ctx.filter = 'none';
  drawContained(ctx, img, leftX, yPanels, panelW, panelH);

  // Client-enhanced panel (filters applied, no crop guide)
  ctx.filter = buildFilterCss(params.enhancements);
  drawContained(ctx, img, rightX, yPanels, panelW, panelH);
  ctx.filter = 'none';

  // Subtle borders
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 2;
  ctx.strokeRect(leftX, yPanels, panelW, panelH);
  ctx.strokeStyle = '#0EA5E9';
  ctx.strokeRect(rightX, yPanels, panelW, panelH);

  // Footer transparency note
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '12px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    'Client-side preview only — original file is unchanged. Enhancement does not recover the original. AI result is not final proof.',
    pad,
    yPanels + panelH + 28
  );

  const blob = await canvasToPngBlob(canvas);
  triggerBlobDownload(blob, `cyberguard-comparison-${safeFileBase(params.fileName)}.png`);
}

async function renderEnhancedDataUrl(src: string, enhancements: EnhancementSettings): Promise<string> {
  const img = await loadImageElement(src);
  const maxEdge = 960;
  const scale = Math.min(1, maxEdge / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
  const w = Math.max(1, Math.round((img.naturalWidth || 1) * scale));
  const h = Math.max(1, Math.round((img.naturalHeight || 1) * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return src;
  ctx.filter = buildFilterCss(enhancements);
  ctx.drawImage(img, 0, 0, w, h);
  ctx.filter = 'none';
  return canvas.toDataURL('image/jpeg', 0.86);
}

export async function exportForensicPdf(payload: ExportMediaPayload): Promise<void> {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentW = pageW - margin * 2;
  let y = margin;

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageH - 18) {
      doc.addPage();
      y = margin;
    }
  };

  const addSectionTitle = (title: string) => {
    ensureSpace(12);
    doc.setDrawColor(56, 189, 248);
    doc.setLineWidth(0.4);
    doc.line(margin, y + 1.5, margin + contentW, y + 1.5);
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(title, margin, y);
    y += 5;
  };

  const addWrapped = (
    text: string,
    opts?: { font?: 'helvetica' | 'courier'; style?: 'normal' | 'bold'; size?: number; color?: [number, number, number]; indent?: number }
  ) => {
    const font = opts?.font ?? 'helvetica';
    const style = opts?.style ?? 'normal';
    const size = opts?.size ?? 9.5;
    const color = opts?.color ?? [51, 65, 85];
    const indent = opts?.indent ?? 0;

    doc.setFont(font, style);
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);

    const lines = doc.splitTextToSize(text, contentW - indent) as string[];
    const lineH = size * 0.44;
    for (const line of lines) {
      ensureSpace(lineH + 1);
      doc.text(line, margin + indent, y);
      y += lineH;
    }
    y += 1.5;
  };

  // Header Banner
  doc.setFillColor(11, 18, 32);
  doc.rect(0, 0, pageW, 28, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.setTextColor(255, 255, 255);
  doc.text('CyberGuard AI — Media Forensics Report', margin, 12);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(148, 163, 184);
  doc.text(`Generated: ${new Date().toISOString()} · AI result is not final proof.`, margin, 20);
  y = 34;

  // Mandatory Disclaimer Box
  doc.setFillColor(254, 243, 199);
  doc.setDrawColor(245, 158, 11);
  doc.setLineWidth(0.4);
  doc.roundedRect(margin, y, contentW, 11, 1.5, 1.5, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(120, 53, 15);
  doc.text(
    'AI result is not final proof. Verify independently before taking high-stakes action.',
    margin + 3,
    y + 7
  );
  y += 17;

  // 1. File & Integrity Metadata
  addSectionTitle('1. File Metadata & SHA-256 Integrity');
  addWrapped(`File name: ${payload.fileName}`);
  addWrapped(`Type: ${payload.mediaKind === 'image' ? 'Image' : 'Video'}`);
  addWrapped(`File size: ${formatFileSize(payload.fileSizeBytes)}`);
  addWrapped(
    `Resolution: ${payload.width > 0 && payload.height > 0 ? `${payload.width} x ${payload.height}` : 'Not available'}`
  );
  if (payload.mediaKind === 'video') {
    addWrapped(`Duration: ${payload.durationSec > 0 ? formatTimestamp(payload.durationSec) : 'Not available'}`);
  }
  addWrapped(`SHA-256: ${payload.sha256 || 'Not available'}`, { font: 'courier', size: 8 });
  addWrapped('Note: The original uploaded file stayed in your browser and was not modified or stored.', {
    size: 8.5,
    color: [71, 85, 105],
  });

  // 2. Analysis Verdict & Scores
  addSectionTitle('2. Analysis Verdict & Scores');
  if (!payload.result) {
    addWrapped('No analysis has been run on this file yet.', {
      style: 'bold',
      color: [146, 64, 14],
    });
    addWrapped('Verdict: Not available');
    addWrapped('Risk score (0-100): Not available');
    addWrapped('Confidence (0-100): Not available');
    addWrapped('Summary: Not available');
  } else {
    const r = payload.result;
    const allowed: MediaVerdict[] = ['Likely Authentic', 'Potentially Manipulated', 'Inconclusive'];
    const verdict = r.verdict && allowed.includes(r.verdict) ? r.verdict : 'Not available';
    const hasRisk = typeof r.riskScore === 'number' && Number.isFinite(r.riskScore);
    const hasConf = typeof r.confidence === 'number' && Number.isFinite(r.confidence);

    addWrapped(`Verdict: ${verdict}`, { style: 'bold', size: 10.5, color: [15, 23, 42] });
    addWrapped(`Risk score (0-100): ${hasRisk ? `${Math.round(r.riskScore as number)} / 100` : 'Not available'}`);
    addWrapped(
      `Confidence (0-100, separate from risk): ${hasConf ? `${Math.round(r.confidence as number)} / 100` : 'Not available'}`
    );
    addWrapped(`Summary: ${r.summary?.trim() ? r.summary : 'Not available'}`);
    if (r.confidenceNote?.trim()) {
      addWrapped(`Limitations note: ${r.confidenceNote}`, { size: 8.5, color: [71, 85, 105] });
    }
  }

  // 3. Checks Performed
  addSectionTitle('3. Checks Performed');
  if (!payload.result || !payload.result.checksPerformed || payload.result.checksPerformed.length === 0) {
    addWrapped(
      payload.result
        ? 'Not available'
        : 'No analysis has been run yet. Lip-sync verification: Not checked. Audio track analysis: Not checked.'
    );
  } else {
    for (const c of payload.result.checksPerformed) {
      addWrapped(
        `${c.label}: ${c.status === 'checked' ? 'Checked' : 'Not checked'} — ${c.detail}`,
        { size: 8.8, indent: 2 }
      );
    }
  }

  // 4. Reasons & Observations
  addSectionTitle('4. Reasons & Observations');
  if (!payload.result) {
    addWrapped('No analysis has been run yet — Not available.');
  } else if (Array.isArray(payload.result.forensicObservations) && payload.result.forensicObservations.length > 0) {
    payload.result.forensicObservations.forEach((obs, i) => {
      addWrapped(`${i + 1}. ${obs}`, { size: 9, indent: 2 });
    });
  } else {
    addWrapped('Not available');
  }

  // 5. Suspicious Areas / Timestamps
  addSectionTitle(payload.mediaKind === 'image' ? '5. Suspicious Areas' : '5. Suspicious Timestamps');
  if (!payload.result) {
    addWrapped('No analysis has been run yet — Not available.');
  } else if (Array.isArray(payload.result.suspiciousSegments) && payload.result.suspiciousSegments.length > 0) {
    payload.result.suspiciousSegments.forEach((seg) => {
      const prefix =
        payload.mediaKind === 'image'
          ? `${seg.label || 'Not available'}`
          : `${formatTimestamp(seg.timestampSec)} — ${seg.label || 'Not available'}`;
      addWrapped(`• ${prefix} (${seg.severity ? `${seg.severity} concern` : 'Not available'}): ${seg.explanation || 'Not available'}`, {
        size: 9,
        indent: 2,
      });
    });
  } else if (Array.isArray(payload.result.suspiciousSegments)) {
    addWrapped(
      payload.mediaKind === 'image'
        ? 'No specific suspicious areas were flagged in this image.'
        : 'No suspicious segments flagged in the sampled frames'
    );
  } else {
    addWrapped('Not available');
  }

  // 6. Next Steps
  addSectionTitle('6. Next Steps');
  if (!payload.result) {
    addWrapped('No analysis has been run yet — Not available.');
  } else if (Array.isArray(payload.result.recommendedActions) && payload.result.recommendedActions.length > 0) {
    payload.result.recommendedActions.forEach((step, i) => {
      addWrapped(`${i + 1}. ${step}`, { size: 9, indent: 2 });
    });
  } else {
    addWrapped('Not available');
  }

  // 7. Enhancement Settings
  addSectionTitle('7. Client-Side Enhancement Settings');
  addWrapped(
    `Brightness: ${payload.enhancements.brightness}% · Contrast: ${payload.enhancements.contrast}% · Saturation: ${payload.enhancements.saturate}% · Noise softening: ${payload.enhancements.blurNoise.toFixed(1)} px`
  );
  addWrapped(
    'Note: Crop guide is excluded from exported images. Visual enhancement does not recover the original or alter the source file.',
    { size: 8.5, color: [71, 85, 105] }
  );

  // 8. Optional User-Supplied Reference Comparison
  if (payload.reference) {
    addSectionTitle('8. User-Supplied Reference Comparison');
    const ref = payload.reference;
    addWrapped(`Reference file: ${ref.name} (${ref.kind}, ${formatFileSize(ref.sizeBytes)})`);
    addWrapped(`Reference SHA-256: ${ref.sha256}`, { font: 'courier', size: 8 });
    addWrapped(
      `SHA-256 match: ${ref.hashMatches ? 'Match (identical bytes)' : 'Mismatch (does not match)'}`
    );
    if (!ref.hashMatches) {
      addWrapped('A SHA-256 mismatch alone does not mean the file is fake.', {
        size: 8.5,
        color: [146, 64, 14],
      });
    }
    addWrapped('This tool cannot verify whether the reference file itself is genuine—it only compares the two files supplied by the user.', {
      size: 8.5,
      color: [71, 85, 105],
    });
  }

  // 9. Embedded Frames / Previews
  const sectionNum = payload.reference ? 9 : 8;
  addSectionTitle(payload.mediaKind === 'image' ? `${sectionNum}. Image Preview (Original & Client-Enhanced)` : `${sectionNum}. Sampled Video Frames`);
  if (payload.mediaKind === 'image') {
    ensureSpace(58);
    const boxW = (contentW - 6) / 2;
    const boxH = 48;
    try {
      const origUrl = await renderEnhancedDataUrl(payload.studioSrc, {
        brightness: 100,
        contrast: 100,
        saturate: 100,
        blurNoise: 0,
      });
      const enhUrl = await renderEnhancedDataUrl(payload.studioSrc, payload.enhancements);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(51, 65, 85);
      doc.text('Original', margin, y);
      doc.text('Client-enhanced (no crop guide)', margin + boxW + 6, y);
      y += 2;
      doc.addImage(origUrl, 'JPEG', margin, y, boxW, boxH, undefined, 'FAST');
      doc.addImage(enhUrl, 'JPEG', margin + boxW + 6, y, boxW, boxH, undefined, 'FAST');
      y += boxH + 6;
    } catch {
      addWrapped('Image preview could not be embedded.', { size: 8.5 });
    }
  } else if (payload.frames.length > 0) {
    const cols = 3;
    const gap = 4;
    const tileW = (contentW - gap * (cols - 1)) / cols;
    const tileH = 26;
    for (let i = 0; i < payload.frames.length; i += cols) {
      ensureSpace(tileH + 10);
      const row = payload.frames.slice(i, i + cols);
      row.forEach((f, colIdx) => {
        const x = margin + colIdx * (tileW + gap);
        try {
          doc.addImage(f.dataUrl, 'JPEG', x, y, tileW, tileH, undefined, 'FAST');
        } catch {
          doc.rect(x, y, tileW, tileH);
        }
        doc.setFont('courier', 'normal');
        doc.setFontSize(7.5);
        doc.setTextColor(71, 85, 105);
        doc.text(formatTimestamp(f.timestampSec), x, y + tileH + 4);
      });
      y += tileH + 8;
    }
  } else {
    addWrapped('No preview frames available.');
  }

  // Footer on every page
  const pageCount = doc.getNumberOfPages();
  for (let p = 1; p <= pageCount; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.25);
    doc.line(margin, pageH - 12, pageW - margin, pageH - 12);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('CyberGuard AI · AI result is not final proof.', margin, pageH - 7);
    doc.text(`Page ${p} of ${pageCount}`, pageW - margin - 18, pageH - 7);
  }

  doc.save(`cyberguard-forensic-report-${safeFileBase(payload.fileName)}.pdf`);
}
