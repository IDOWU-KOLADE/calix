// A tiny PDF writer for the routine export: A4, built-in Helvetica fonts, text, filled rectangles and lines. No library, no network, no fonts to download.
// Text is limited to what the standard Helvetica set can show (Latin letters, digits, common punctuation); other characters become "?".
const W = 595.28, H = 841.89;
const REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const BLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];
export const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const SUBS: Record<string, string> = { '’': "'", '‘': "'", '“': '"', '”': '"', '–': '-', '—': '-', '…': '...', '→': '->', '•': '-', '\u00A0': ' ' };
export const clean = (s: string) => Array.from(s.replace(/\r/g, '')).map(ch => { if (SUBS[ch]) return SUBS[ch]; const c = ch.codePointAt(0)!; return c === 10 || (c >= 32 && c < 127) || (c >= 160 && c <= 255) ? ch : '?'; }).join('');
export function width(s: string, size: number, bold = false) { const t = bold ? BLD : REG; let w = 0; for (const ch of s) { const c = ch.charCodeAt(0); w += c >= 32 && c <= 126 ? t[c - 32] : 556; } return (w * size) / 1000; }
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const n2 = (n: number) => n.toFixed(2);

export class Pdf {
  pages: string[][] = []; private cur: string[] = []; y = 0; contLabel = '';     // contLabel: printed at the top of a page when a day continues onto it
  readonly margin = 48; readonly cw = W - 96; title: string; footer: string;
  constructor(title: string, footer: string) { this.title = title; this.footer = footer; this.newPage(); }
  newPage() { if (this.cur.length || this.pages.length) this.pages.push(this.cur); this.cur = []; this.y = H - this.margin - 8; if (this.pages.length === 0) { /* first page */ } this.header(); }
  private header() {
    this.rect(0, H - 52, W, 52, '#0C0D0F');
    this.text('CALI', this.margin, H - 33, 18, true, '#FFFFFF'); this.text('X', this.margin + width('CALI', 18, true) + 1, H - 33, 18, true, '#C6F432');
    const r = clean(this.title); this.text(r, W - this.margin - width(r, 10), H - 31, 10, false, '#B8BDC6'); this.y = H - 52 - 34;
    if (this.contLabel) { this.text(this.contLabel, this.margin, this.y + 6, 10, true, '#5B616B'); this.y -= 14; }
  }
  rect(x: number, y: number, w: number, h: number, color: string) { const [r, g, b] = hex(color); this.cur.push(`${n2(r)} ${n2(g)} ${n2(b)} rg ${n2(x)} ${n2(y)} ${n2(w)} ${n2(h)} re f`); }
  line(x1: number, y1: number, x2: number, y2: number, color = '#D5D8DE', w = 0.6) { const [r, g, b] = hex(color); this.cur.push(`${n2(r)} ${n2(g)} ${n2(b)} RG ${w} w ${n2(x1)} ${n2(y1)} m ${n2(x2)} ${n2(y2)} l S`); }
  text(s: string, x: number, y: number, size = 11, bold = false, color = '#15171B') { const [r, g, b] = hex(color); this.cur.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${n2(r)} ${n2(g)} ${n2(b)} rg ${n2(x)} ${n2(y)} Td (${esc(clean(s))}) Tj ET`); }
  need(h: number) { if (this.y - h < this.margin + 24) this.newPage(); }
  gap(h: number) { this.y -= h; }
  wrap(s: string, size: number, bold: boolean, maxW: number): string[] {
    const out: string[] = [];
    for (const para of clean(s).split('\n')) {
      let line = '';
      for (const word of para.split(' ')) {
        let w = word;
        while (width(w, size, bold) > maxW) { let k = w.length; while (k > 1 && width(w.slice(0, k), size, bold) > maxW) k--; if (line) { out.push(line); line = ''; } out.push(w.slice(0, k)); w = w.slice(k); }   // a very long word is broken
        const t = line ? line + ' ' + w : w;
        if (width(t, size, bold) <= maxW) line = t; else { if (line) out.push(line); line = w; }
      }
      out.push(line);
    }
    return out;
  }
  para(s: string, o: { size?: number; bold?: boolean; color?: string; indent?: number; lead?: number; after?: number } = {}) {
    const size = o.size ?? 11, lead = o.lead ?? size * 1.4, ind = o.indent ?? 0, lines = this.wrap(s, size, !!o.bold, this.cw - ind);
    for (const l of lines) { this.need(lead); this.text(l, this.margin + ind, this.y, size, !!o.bold, o.color); this.y -= lead; }
    this.y -= o.after ?? 0;
  }
  // --- measuring (mirrors the drawing code below so a block can be kept together on one page) ---
  usable() { return H - 52 - 34 - this.margin - 24; }                       // text height of a fresh page
  remaining() { return this.y - (this.margin + 24); }
  hPara(s: string, o: { size?: number; bold?: boolean; indent?: number; lead?: number; after?: number } = {}) { const size = o.size ?? 11; return this.wrap(s, size, !!o.bold, this.cw - (o.indent ?? 0)).length * (o.lead ?? size * 1.4) + (o.after ?? 0); }
  hRow(text: string, labelW = 92) { return Math.max(1, this.wrap(text, 10.5, false, this.cw - labelW - 6).length) * 14.5; }
  keep(h: number) { if (h <= this.usable() && h > this.remaining()) this.newPage(); }   // start a new page if this whole block would not fit in what is left
  // day heading: dark band with the day, and what it is (TRAINING / REST), then the full name of the day's workout
  dayBar(day: string, tag: string, title: string) {
    this.need(34 + this.hPara(title, { size: 12.5, bold: true, after: 4 }));
    this.rect(this.margin, this.y - 9, this.cw, 27, '#15171B');
    this.text(day, this.margin + 12, this.y, 13, true, '#FFFFFF');
    this.text(tag, this.margin + this.cw - 12 - width(tag, 9.5, true), this.y + 1, 9.5, true, '#C6F432');
    this.y -= 30; this.para(title, { size: 12.5, bold: true, after: 4 });
  }
  // section heading inside a combined day: a lime marker bar and "SECTION n: BLOCK"
  sectionBar(label: string) {
    this.need(24); this.rect(this.margin, this.y - 4, 3.5, 17, '#C6F432');
    this.text(label, this.margin + 11, this.y, 11.5, true, '#15171B'); this.y -= 22;
  }
  h1(s: string) { this.need(40); this.para(s, { size: 22, bold: true, after: 4 }); }
  h2(s: string) { this.need(46); this.gap(8); this.line(this.margin, this.y + 4, W - this.margin, this.y + 4); this.gap(10); this.para(s, { size: 14, bold: true, after: 3 }); }
  h3(s: string) { this.need(28); this.para(s, { size: 11.5, bold: true, after: 1 }); }
  muted(s: string, indent = 0) { this.para(s, { size: 9.5, color: '#5B616B', indent, after: 1 }); }
  // two columns: label | text (wraps)
  row(label: string, text: string, labelW = 92) {
    const lines = this.wrap(text, 10.5, false, this.cw - labelW - 6), h = Math.max(1, lines.length) * 14.5;
    this.need(h); this.text(label, this.margin, this.y, 10.5, true, '#15171B');
    lines.forEach((l, i) => this.text(l, this.margin + labelW, this.y - i * 14.5, 10.5, false)); this.y -= h;
  }
  build(): Uint8Array {
    this.pages.push(this.cur); this.cur = [];
    const total = this.pages.length, enc = (s: string) => { const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); b[i] = c < 256 ? c : 63; } return b; };
    const objs: string[] = []; const add = (s: string) => { objs.push(s); return objs.length; };
    add('<< /Type /Catalog /Pages 2 0 R >>'); add('PAGES'); add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const kids: number[] = [];
    this.pages.forEach((ops, i) => {
      const foot = clean(`${this.footer}   |   Page ${i + 1} of ${total}`);
      const stream = ops.join('\n') + `\nBT /F1 8.5 Tf 0.36 0.38 0.42 rg ${n2(this.margin)} 28 Td (${esc(foot)}) Tj ET`;
      const content = add(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
      kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n2(W)} ${n2(H)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${content} 0 R >>`));
    });
    objs[1] = `<< /Type /Pages /Kids [${kids.map(k => `${k} 0 R`).join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n'; const offs: number[] = [];
    objs.forEach((o, i) => { offs.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = out.length; out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info << /Title (${esc(clean(this.title))}) /Producer (CALIX) >> >>\nstartxref\n${xref}\n%%EOF\n`;
    return enc(out);
  }
}
