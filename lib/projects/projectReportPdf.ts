import type jsPDF from 'jspdf';
import { format } from 'date-fns';
import type { ProjectsReportRow } from '@/lib/api/projects';
import { PROJECT_STATUSES, projectStatusLabel, projectTabBucket, countProjectStatuses, type ProjectStatus } from '@/lib/projects/projectStatus';

/**
 * Projects Overview Report — ONE A4 (landscape) PDF of every project the user may
 * see except Completed, Planning and Cancelled ones: header, status summary tiles,
 * then a details table (name, assigned members, status, status change reason, due date).
 *
 * Those statuses (normalised, so 'done', 'planned', 'canceled' too) are excluded —
 * by the server AND again here (reportableProjects), so the tiles, the table and
 * the download toast all count the same rows. They have no tiles.
 *
 * Status = the same bucket the Projects page tabs use (projectTabBucket: the
 * normalised SAVED status), so the summary counts always add up to the total and
 * match the page's tab counts. Archiving is a flag, not a status: an archived
 * project shows its real status with an "(Archived)" note. Status Change Reason =
 * the reason given with the project's LATEST status change ("Not provided" when
 * none was). Assignees and reasons arrive scoped from the server (GET /projects/report).
 *
 * jsPDF + jspdf-autotable (the app's PDF convention); not html2canvas, which can't
 * parse this app's oklch() palette.
 *
 * NON-LATIN TEXT (Malayalam etc.): jsPDF writes glyphs without OpenType shaping,
 * so even with an embedded Malayalam font vowel signs land on the wrong side and
 * conjuncts never form (verified). Any string outside Latin-1 is therefore drawn
 * by the browser's own text engine (correct shaping, the OS's Malayalam font) on a
 * canvas and placed as a high-resolution image. Latin-1 text stays vector Helvetica.
 * ponytail: image text isn't selectable/searchable in the PDF; a shaping PDF engine
 * (pdfkit/fontkit or harfbuzz) + a bundled Noto font is the upgrade if that matters.
 */

export const ORGANIZATION_NAME = 'Shahi Solutions';
const TITLE = 'Projects Overview Report';

type RGB = [number, number, number];
const M = 36; // page margin (pt)
const C = {
  ink: [15, 23, 42] as RGB,
  slate: [71, 85, 105] as RGB,
  muted: [148, 163, 184] as RGB,
  rule: [203, 213, 225] as RGB,
  zebra: [248, 250, 252] as RGB,
  brand: [37, 99, 235] as RGB,
};
const BODY_PT = 8.5;
const PAD = { top: 6, bottom: 6, left: 6, right: 6 };
const NOT_SET = 'Not set';
const NOT_PROVIDED = 'Not provided';
const NO_ASSIGNEE = 'No developer assigned';

// Status colours — same tones as the on-screen badges (PROJECT_STATUSES).
const BLUE: RGB = [29, 78, 216], GREEN: RGB = [4, 120, 87], AMBER: RGB = [180, 83, 9], RED: RGB = [185, 28, 28];
const STATUS_COLOR: Record<ProjectStatus, RGB> = {
  active: BLUE, delayed: RED, 'on-hold': [109, 40, 217], uat: [15, 118, 110], completed: GREEN,
  planning: [67, 56, 202], 'at-risk': AMBER, cancelled: RED,
};
const tint = (c: RGB): RGB => c.map((v) => Math.round(v + (255 - v) * 0.92)) as RGB;

/**
 * dd/MM/yyyy. Stored project dates are 'YYYY-MM-DD' strings from a date input —
 * built as LOCAL dates (`new Date('2026-01-05')` is UTC midnight and shows the
 * previous day west of UTC). Full timestamps go through Date as-is.
 * Missing → "Not set"; unparseable → shown as stored, never guessed.
 */
export function reportDateLabel(v?: string | null): string {
  const s = (v ?? '').trim();
  if (!s) return NOT_SET;
  const ymd = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const d = ymd ? new Date(+ymd[1], +ymd[2] - 1, +ymd[3]) : new Date(s);
  return Number.isNaN(d.getTime()) ? s : format(d, 'dd/MM/yyyy');
}

/** Statuses the report leaves out (the server drops them too). */
export const REPORT_EXCLUDED_STATUSES: ReadonlySet<ProjectStatus> = new Set<ProjectStatus>(['completed', 'planning', 'cancelled']);

/** The rows the report prints: excluded statuses dropped (defensive — the server already drops them). */
export const reportableProjects = (rows: ProjectsReportRow[]): ProjectsReportRow[] =>
  rows.filter((r) => !REPORT_EXCLUDED_STATUSES.has(projectTabBucket(r)));

/** Counts per status bucket + total, computed from exactly the rows in the report. */
export function projectsReportSummary(rows: ProjectsReportRow[]): { total: number; counts: Record<ProjectStatus, number> } {
  const counts = countProjectStatuses(reportableProjects(rows)); // same rule as the page tabs and the Master Dashboard
  return { total: counts.all, counts };
}

/** Helvetica (WinAnsi) can draw it as vector text. */
const isLatin1 = (s: string) => /^[\x00-\xFF]*$/.test(s);

interface Raster { url: string; w: number; h: number } // w/h in pt
const PX_PER_PT = 5; // ≈360 dpi
const FONT_STACK = 'Helvetica, Arial, "Noto Sans Malayalam", "Nirmala UI", "Kartika", "Malayalam Sangam MN", sans-serif';

/** Shaped, word-wrapped text (keeps its own line breaks) rendered by the browser → PNG sized in pt, never wider than maxWidthPt. */
function rasterText(text: string, sizePt: number, bold: boolean, italic: boolean, color: RGB, maxWidthPt: number): Raster {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d')!;
  const font = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${sizePt * PX_PER_PT}px ${FONT_STACK}`;
  ctx.font = font;
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.trim().split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (line && ctx.measureText(next).width > maxWidthPt * PX_PER_PT) { lines.push(line); line = word; } else line = next;
    }
    lines.push(line);
  }
  const lineH = sizePt * 1.5 * PX_PER_PT; // room for Malayalam marks above/below the line
  canvas.width = Math.ceil(Math.max(1, ...lines.map((l) => ctx.measureText(l).width)) + 4);
  canvas.height = Math.ceil(lineH * lines.length);
  ctx.font = font; // resizing the canvas resets its state
  ctx.fillStyle = `rgb(${color.join(',')})`;
  ctx.textBaseline = 'middle';
  lines.forEach((l, i) => ctx.fillText(l, 0, lineH * (i + 0.5)));
  // A single word wider than the column is scaled down rather than cut off.
  const scale = Math.min(1, (maxWidthPt * PX_PER_PT) / canvas.width);
  return { url: canvas.toDataURL('image/png'), w: (canvas.width / PX_PER_PT) * scale, h: (canvas.height / PX_PER_PT) * scale };
}

// Details table columns (landscape A4: 770pt usable). Status Change Reason (free
// text) takes the rest (240pt).
const COLS = [
  { key: 'no', title: '#', width: 24 },
  { key: 'name', title: 'Project Name', width: 180 },
  { key: 'members', title: 'Assigned Members', width: 150 },
  { key: 'status', title: 'Status', width: 100 },
  { key: 'reason', title: 'Status Change Reason', width: 0 },
  { key: 'due', title: 'Due Date', width: 76 },
] as const;
const COL = Object.fromEntries(COLS.map((c, i) => [c.key, i])) as Record<(typeof COLS)[number]['key'], number>;

export async function buildProjectsReportPdf(rows: ProjectsReportRow[], generatedAt = new Date()): Promise<jsPDF> {
  rows = reportableProjects(rows); // table, tiles and row lookups below all use the included rows
  // Loaded on demand — only when a report is actually downloaded.
  const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const doc = new JsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const W = pageW - M * 2;
  const widths = COLS.map((c) => c.width || W - COLS.reduce((s, x) => s + x.width, 0));
  const generated = format(generatedAt, 'dd/MM/yyyy, hh:mm a');
  const { total, counts } = projectsReportSummary(rows);

  const text = (s: string, x: number, y: number, sizePt: number, bold: boolean, color: RGB, align: 'left' | 'right' = 'left') => {
    doc.setFont('helvetica', bold ? 'bold' : 'normal');
    doc.setFontSize(sizePt);
    doc.setTextColor(...color);
    doc.text(s, x, y, { baseline: 'top', align });
  };

  // ── A. Report header (page 1) ──
  let y = M;
  text(TITLE, M, y, 22, true, C.ink);
  text(`Generated: ${generated}`, pageW - M, y + 2, 9.5, false, C.slate, 'right');
  text(`Total projects: ${total}`, pageW - M, y + 16, 9.5, true, C.ink, 'right');
  text('Completed, Planning and Cancelled projects are excluded from this report.', pageW - M, y + 30, 8.5, false, C.slate, 'right');
  y += 28;
  text(ORGANIZATION_NAME, M, y, 12, true, C.brand);
  y += 22;
  doc.setDrawColor(...C.ink);
  doc.setLineWidth(2);
  doc.line(M, y, pageW - M, y);
  y += 16;

  // ── B. Overall project summary: Total + one tile per included status (excluded ones are always 0 here) — one row ──
  text('Project Summary', M, y, 12.5, true, C.ink);
  y += 22;
  const tiles = [
    { label: 'Total Projects', count: total, color: C.ink },
    ...PROJECT_STATUSES.filter((s) => !REPORT_EXCLUDED_STATUSES.has(s.value))
      .map((s) => ({ label: s.label, count: counts[s.value], color: STATUS_COLOR[s.value] })),
  ];
  const perRow = tiles.length, gap = 10, th = 46;
  const tw = (W - gap * (perRow - 1)) / perRow;
  tiles.forEach((t, i) => {
    const x = M + (i % perRow) * (tw + gap);
    const ty = y + Math.floor(i / perRow) * (th + gap);
    doc.setFillColor(...tint(t.color));
    doc.setDrawColor(...C.rule);
    doc.setLineWidth(0.6);
    doc.rect(x, ty, tw, th, 'FD');
    doc.setFillColor(...t.color);
    doc.rect(x, ty, 4, th, 'F');
    text(t.label, x + 14, ty + 9, 8.5, false, C.slate);
    text(String(t.count), x + 14, ty + 22, 16, true, t.color);
  });
  y += Math.ceil(tiles.length / perRow) * (th + gap) + 8;

  // ── C. Complete project details ──
  text('Project Details', M, y, 12.5, true, C.ink);
  y += 20;

  const body = rows.map((r, i) => {
    const members = r.assignees.length > 1 ? r.assignees.map((n, k) => `${k + 1}. ${n}`).join('\n') : r.assignees[0] || NO_ASSIGNEE;
    return [
      String(i + 1),
      r.name?.trim() || NOT_SET,
      members,
      projectStatusLabel(projectTabBucket(r)) + (r.is_archived ? ' (Archived)' : ''),
      r.statusChangeReason?.trim() || NOT_PROVIDED,
      reportDateLabel(r.endDate),
    ];
  });
  const rasters = new Map<string, Raster>(); // `${row}:${col}` → cell image

  autoTable(doc, {
    startY: y,
    head: [COLS.map((c) => c.title)],
    body: body.length ? body : [[{ content: 'No projects to report.', colSpan: COLS.length, styles: { halign: 'center', textColor: C.muted, fontStyle: 'italic' } }]],
    theme: 'grid',
    rowPageBreak: 'avoid',
    showHead: 'everyPage',
    margin: { left: M, right: M, top: M + 28, bottom: M + 22 },
    tableWidth: W,
    styles: {
      font: 'helvetica', fontSize: BODY_PT, textColor: C.ink, cellPadding: PAD,
      lineColor: C.rule, lineWidth: 0.5, overflow: 'linebreak', valign: 'top',
    },
    headStyles: { fillColor: C.ink, textColor: [255, 255, 255], fontStyle: 'bold', valign: 'middle' },
    alternateRowStyles: { fillColor: C.zebra },
    columnStyles: Object.fromEntries(widths.map((w, i) => [i, { cellWidth: w }])),
    didParseCell: (d) => {
      if (d.section !== 'body' || !rows.length) return;
      const r = rows[d.row.index], c = d.column.index;
      const raw = d.cell.raw as string;
      const missing = raw === NOT_SET || (c === COL.reason && raw === NOT_PROVIDED) || (c === COL.members && !r.assignees.length);
      if (c === COL.no) { d.cell.styles.halign = 'center'; d.cell.styles.textColor = C.slate; }
      if (c === COL.name) d.cell.styles.fontStyle = 'bold';
      if (c === COL.status) {
        d.cell.styles.fontStyle = 'bold';
        d.cell.styles.textColor = STATUS_COLOR[projectTabBucket(r)];
      }
      if (missing) {
        d.cell.styles.fontStyle = 'italic';
        d.cell.styles.textColor = C.muted;
      }
      if (isLatin1(raw)) return;
      const style = d.cell.styles;
      const img = rasterText(raw, BODY_PT, style.fontStyle === 'bold', style.fontStyle === 'italic', style.textColor as RGB,
        widths[c] - PAD.left - PAD.right);
      rasters.set(`${d.row.index}:${c}`, img);
      d.cell.text = [''];
      d.cell.styles.minCellHeight = img.h + PAD.top + PAD.bottom - 2;
    },
    didDrawCell: (d) => {
      const img = d.section === 'body' ? rasters.get(`${d.row.index}:${d.column.index}`) : undefined;
      if (img) doc.addImage(img.url, 'PNG', d.cell.x + PAD.left, d.cell.y + PAD.top - 1, img.w, img.h, undefined, 'FAST');
    },
  });

  // ── Running header (pages 2+) and footer with page numbers (every page) ──
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i);
    if (i > 1) {
      text(TITLE, M, M - 6, 10, true, C.ink);
      text(`${ORGANIZATION_NAME}  ·  Generated ${generated}`, pageW - M, M - 5, 8.5, false, C.slate, 'right');
      doc.setDrawColor(...C.rule);
      doc.setLineWidth(0.8);
      doc.line(M, M + 12, pageW - M, M + 12);
    }
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.8);
    doc.line(M, pageH - M - 8, pageW - M, pageH - M - 8);
    text(`${ORGANIZATION_NAME}  ·  ${TITLE}`, M, pageH - M, 8, false, C.slate);
    text(`Page ${i} of ${pages}`, pageW - M, pageH - M, 8, false, C.slate, 'right');
  }
  return doc;
}

export const projectsReportFileName = (at = new Date()): string => `projects-overview-report-${format(at, 'yyyyMMdd-HHmm')}.pdf`;

/** Saves the PDF; returns how many projects it lists (excluded statuses left out). */
export async function downloadProjectsReportPdf(rows: ProjectsReportRow[]): Promise<number> {
  const at = new Date();
  (await buildProjectsReportPdf(rows, at)).save(projectsReportFileName(at));
  return reportableProjects(rows).length;
}
