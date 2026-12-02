/**
 * Client-side PDF generation (jsPDF): certificates, tickets and reports. Amounts print as "PHP 1,234"
 * because the built-in PDF fonts have no peso glyph.
 */
import type { jsPDF as JsPDF } from 'jspdf';

/** jsPDF (~390 kB) is fetched on the first download only, not on page load. */
let jspdf: Promise<typeof JsPDF> | null = null;
const loadJsPDF = () => (jspdf ??= import('jspdf').then((m) => m.jsPDF));
import QRCode from 'qrcode';
import { LOGO_SVG } from '@/components/brand/Logo';
import { BRAND } from '@/lib/brand';

const clean = (s: string) =>
  s.replace(/₱\s?/g, 'PHP ').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/[★•·]/g, '-').replace(/…/g, '...');

let logoCache: string | null = null;
async function logoPng(): Promise<string | null> {
  if (logoCache) return logoCache;
  try {
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(LOGO_SVG);
    await img.decode();
    const c = document.createElement('canvas');
    c.width = 256; c.height = 256;
    c.getContext('2d')!.drawImage(img, 0, 0, 256, 256);
    logoCache = c.toDataURL('image/png');
    return logoCache;
  } catch { return null; }
}

const FOREST: [number, number, number] = [14, 59, 67]; // Deep Lagoon
const SAGE: [number, number, number] = [143, 201, 193]; // Sea Glass
const CHAMP: [number, number, number] = [232, 96, 60]; // Sunset Coral
const IVORY: [number, number, number] = [250, 243, 232]; // Cebu Sand
const INK: [number, number, number] = [19, 38, 43];

export interface CertificateData {
  participant: string;
  eventTitle: string;
  eventDate: string;
  venue: string;
  title: string;
  subtitle: string;
  body: string;
  signatory1: string;
  signatory1Title: string;
  signatory2: string;
  signatory2Title: string;
  style: 'classic' | 'modern' | 'minimal';
  verifyCode: string;
}

export async function buildCertificatePDF(d: CertificateData) {
  const jsPDF = await loadJsPDF();
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const W = 297, H = 210;
  doc.setFillColor(...IVORY); doc.rect(0, 0, W, H, 'F');
  const logo = await logoPng();
  const qr = await QRCode.toDataURL(`EVENTOPIA-CERT|${d.verifyCode}|${d.participant}|${d.eventTitle}`, { margin: 1, width: 300, color: { dark: '#1F2526', light: '#F2EDEB' } });

  let cx = W / 2;
  if (d.style === 'modern') {
    doc.setFillColor(...FOREST); doc.rect(0, 0, 70, H, 'F');
    doc.setFillColor(...SAGE); doc.circle(35, 150, 46, 'F');
    doc.setFillColor(...FOREST); doc.circle(35, 150, 30, 'F');
    doc.setFillColor(255, 181, 71); doc.circle(35, 150, 8, 'F');
    if (logo) doc.addImage(logo, 'PNG', 20, 20, 30, 30);
    doc.setTextColor(...IVORY); doc.setFont('helvetica', 'bold'); doc.setFontSize(9);
    doc.text('EVENTOPIA', 35, 60, { align: 'center' });
    cx = 70 + (W - 70) / 2;
  } else {
    doc.setDrawColor(...FOREST); doc.setLineWidth(1.6); doc.rect(9, 9, W - 18, H - 18);
    if (d.style === 'classic') {
      doc.setDrawColor(...CHAMP); doc.setLineWidth(0.5); doc.rect(13, 13, W - 26, H - 26);
      // corner ornaments
      doc.setFillColor(...CHAMP);
      [[13, 13], [W - 13, 13], [13, H - 13], [W - 13, H - 13]].forEach(([x, y]) => doc.circle(x, y, 2.2, 'F'));
    }
    if (logo) doc.addImage(logo, 'PNG', cx - 10, 18, 20, 20);
  }

  const serif = d.style === 'minimal' ? 'helvetica' : 'times';
  doc.setTextColor(...FOREST); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5);
  doc.text(clean(BRAND.name.toUpperCase()), cx, d.style === 'modern' ? 30 : 46, { align: 'center', charSpace: 1 });
  doc.setFont(serif, 'bold'); doc.setFontSize(d.style === 'minimal' ? 30 : 34); doc.setTextColor(...INK);
  doc.text(clean(d.title), cx, d.style === 'modern' ? 50 : 64, { align: 'center' });
  doc.setFont(serif, 'italic'); doc.setFontSize(13); doc.setTextColor(78, 100, 104);
  doc.text(clean(d.subtitle), cx, d.style === 'modern' ? 64 : 77, { align: 'center' });
  doc.setFont(serif, 'bolditalic'); doc.setFontSize(32); doc.setTextColor(...FOREST);
  const ny = d.style === 'modern' ? 84 : 96;
  doc.text(clean(d.participant), cx, ny, { align: 'center' });
  doc.setDrawColor(...CHAMP); doc.setLineWidth(0.6); doc.line(cx - 70, ny + 4, cx + 70, ny + 4);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(11.5); doc.setTextColor(...INK);
  const bodyLines = doc.splitTextToSize(clean(`${d.body}, held on ${d.eventDate} at the ${d.venue}.`), d.style === 'modern' ? 180 : 200);
  doc.text(bodyLines, cx, ny + 16, { align: 'center', lineHeightFactor: 1.5 });

  // signatures
  const sy = 168;
  const sx = d.style === 'modern' ? [cx - 55, cx + 35] : [cx - 75, cx + 35];
  [[d.signatory1, d.signatory1Title], [d.signatory2, d.signatory2Title]].forEach(([n, t], i) => {
    if (!n) return;
    const x = sx[i];
    doc.setDrawColor(...INK); doc.setLineWidth(0.3); doc.line(x - 30, sy, x + 30, sy);
    doc.setFont(serif, 'italic'); doc.setFontSize(15); doc.setTextColor(...FOREST); doc.text(clean(n), x, sy - 3, { align: 'center' });
    doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...INK); doc.text(clean(n), x, sy + 5, { align: 'center' });
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(78, 100, 104); doc.text(clean(t), x, sy + 9.5, { align: 'center' });
  });
  // verification QR
  doc.addImage(qr, 'PNG', W - 46, H - 50, 28, 28);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(78, 100, 104);
  doc.text(`Verify: ${d.verifyCode}`, W - 32, H - 19, { align: 'center' });
  doc.setFontSize(7);
  doc.text('Issued with Eventopia - verify with the code shown on this certificate.', cx, H - 14, { align: 'center' });
  return doc;
}

export async function downloadCertificate(d: CertificateData) {
  const doc = await buildCertificatePDF(d);
  doc.save(`Certificate-${d.participant.replace(/\s+/g, '_')}-${d.eventTitle.slice(0, 30).replace(/\W+/g, '_')}.pdf`);
}

export async function downloadTicketPDF(t: { participant: string; studentId?: string; eventTitle: string; date: string; time: string; venue: string; code: string; payload: string; status: string }) {
  const jsPDF = await loadJsPDF();
  const doc = new jsPDF({ unit: 'mm', format: [100, 170] });
  const logo = await logoPng();
  const qr = await QRCode.toDataURL(t.payload, { margin: 1, width: 400, color: { dark: '#151717', light: '#FFFFFF' } });
  doc.setFillColor(...FOREST); doc.rect(0, 0, 100, 62, 'F');
  if (logo) { doc.setFillColor(...IVORY); doc.circle(14, 14, 7, 'F'); doc.addImage(logo, 'PNG', 8.5, 8.5, 11, 11); }
  doc.setTextColor(255, 181, 71); doc.setFont('helvetica', 'bold'); doc.setFontSize(7); doc.text('EVENT PASSPORT  -  EVENTOPIA', 25, 15, { charSpace: 0.6 });
  doc.setTextColor(...IVORY); doc.setFont('times', 'bold'); doc.setFontSize(16);
  doc.text(doc.splitTextToSize(clean(t.eventTitle), 84), 8, 30);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5);
  doc.text(clean(`${t.date}  |  ${t.time}`), 8, 52); doc.text(clean(t.venue), 8, 57);
  doc.setDrawColor(...CHAMP); doc.setLineDashPattern([1.5, 1.5], 0); doc.line(6, 68, 94, 68); doc.setLineDashPattern([], 0);
  doc.setTextColor(...INK); doc.setFontSize(7); doc.setTextColor(78, 100, 104); doc.text('ATTENDEE', 8, 76);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...INK); doc.text(clean(t.participant), 8, 82);
  if (t.studentId) { doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.text(`ID ${t.studentId}`, 8, 87); }
  doc.addImage(qr, 'PNG', 22, 92, 56, 56);
  doc.setFont('courier', 'bold'); doc.setFontSize(11); doc.text(t.code, 50, 155, { align: 'center' });
  doc.setFont('helvetica', 'normal'); doc.setFontSize(6); doc.setTextColor(78, 100, 104);
  doc.text('Present this pass at the entrance. One admission per pass.', 50, 163, { align: 'center' });
  doc.save(`Ticket-${t.code}.pdf`);
}

export interface ReportSection { heading: string; kv?: [string, string][]; table?: { head: string[]; rows: (string | number)[][] }; note?: string }

export async function downloadReportPDF(title: string, subtitle: string, sections: ReportSection[], filename: string) {
  const jsPDF = await loadJsPDF();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 16;
  const logo = await logoPng();
  let y = 0;
  const header = () => {
    doc.setFillColor(...FOREST); doc.rect(0, 0, W, 30, 'F');
    if (logo) { doc.setFillColor(...IVORY); doc.circle(M + 6, 15, 7.5, 'F'); doc.addImage(logo, 'PNG', M + 0.5, 9.5, 11, 11); }
    doc.setTextColor(...IVORY); doc.setFont('times', 'bold'); doc.setFontSize(17); doc.text(clean(title), M + 18, 14);
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(214, 224, 200);
    doc.text(clean(`${subtitle}  |  ${BRAND.name}  |  Generated ${new Date().toLocaleString()}`), M + 18, 21);
    y = 40;
  };
  const ensure = (h: number) => { if (y + h > 280) { doc.addPage(); header(); } };
  header();
  for (const s of sections) {
    ensure(16);
    doc.setTextColor(...FOREST); doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.text(clean(s.heading.toUpperCase()), M, y, { charSpace: 0.4 });
    doc.setDrawColor(...CHAMP); doc.setLineWidth(0.5); doc.line(M, y + 2, W - M, y + 2);
    y += 8;
    if (s.kv) {
      const colW = (W - 2 * M) / 3;
      s.kv.forEach(([k, v], i) => {
        const col = i % 3;
        if (col === 0) ensure(14);
        const x = M + col * colW;
        doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.setTextColor(78, 100, 104); doc.text(clean(k.toUpperCase()), x, y);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...INK); doc.text(clean(v), x, y + 6);
        if (col === 2 || i === s.kv!.length - 1) y += 13;
      });
    }
    if (s.table) {
      const n = s.table.head.length;
      const colW = (W - 2 * M) / n;
      ensure(10);
      doc.setFillColor(243, 237, 227); doc.rect(M, y - 4.5, W - 2 * M, 7, 'F');
      doc.setFont('helvetica', 'bold'); doc.setFontSize(8); doc.setTextColor(...INK);
      s.table.head.forEach((h, i) => doc.text(clean(h), M + 2 + i * colW, y));
      y += 6;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8);
      s.table.rows.forEach((r, ri) => {
        ensure(7);
        if (ri % 2 === 1) { doc.setFillColor(250, 247, 242); doc.rect(M, y - 4.2, W - 2 * M, 6.4, 'F'); }
        r.forEach((c, i) => {
          const text = doc.splitTextToSize(clean(String(c)), colW - 3)[0] ?? '';
          doc.text(text, M + 2 + i * colW, y);
        });
        y += 6.4;
      });
      y += 4;
    }
    if (s.note) { ensure(10); doc.setFont('helvetica', 'italic'); doc.setFontSize(8.5); doc.setTextColor(78, 100, 104); const l = doc.splitTextToSize(clean(s.note), W - 2 * M); doc.text(l, M, y); y += l.length * 4.5 + 4; }
    y += 4;
  }
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(7); doc.setTextColor(120, 128, 120);
    doc.text(`Eventopia  |  Page ${i} of ${pages}`, W / 2, 291, { align: 'center' });
  }
  doc.save(filename);
}
