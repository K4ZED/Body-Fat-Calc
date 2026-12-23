'use strict';

// Pembuat PDF kecil (A4, font Helvetica bawaan PDF) supaya tidak perlu library tambahan.
// Koordinat memakai titik (pt) dari kiri atas halaman.

const PDF_W = 595;
const PDF_H = 842;

// Lebar huruf Helvetica untuk kode 32 sampai 126, per 1000 satuan
const HELVETICA = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
const HELVETICA_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

const WIN_ANSI = { '–': '\x96', '—': '\x97', '‘': '\x91', '’': '\x92', '“': '\x93', '”': '\x94', '•': '\x95', '…': '\x85' };

// Font bawaan PDF hanya mengenal huruf Latin; huruf lain disederhanakan atau menjadi "?".
function toWinAnsi(text) {
  return [...String(text)].map(ch => {
    if (WIN_ANSI[ch]) return WIN_ANSI[ch];
    const code = ch.codePointAt(0);
    if (code === 0x202f || code === 0x2009) return ' ';
    if ((code >= 32 && code <= 126) || (code >= 160 && code <= 255)) return ch;
    const base = ch.normalize('NFD')[0];
    return base >= ' ' && base <= '~' ? base : (code < 32 ? ' ' : '?');
  }).join('');
}

class PdfDoc {
  constructor(title) {
    this.title = title;
    this.pages = [];
    this.addPage();
  }

  addPage() {
    this.pages.push([]);
    this.page = this.pages.length - 1;
  }

  op(s) { this.pages[this.page].push(s); }

  static rgb(hex) {
    return [1, 3, 5].map(i => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
  }

  width(text, size, bold = false) {
    const table = bold ? HELVETICA_BOLD : HELVETICA;
    return [...toWinAnsi(text)].reduce((sum, ch) => sum + (table[ch.charCodeAt(0) - 32] ?? (ch === '\x85' || ch === '\x97' ? 1000 : 556)), 0) * size / 1000;
  }

  text(x, y, text, { size = 10, bold = false, color = '#14283a', align = 'left' } = {}) {
    const w = this.width(text, size, bold);
    const left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
    const safe = toWinAnsi(text).replace(/[\\()]/g, '\\$&');
    this.op(`BT ${PdfDoc.rgb(color)} rg /${bold ? 'F2' : 'F1'} ${size} Tf ${left.toFixed(2)} ${(PDF_H - y).toFixed(2)} Td (${safe}) Tj ET`);
  }

  wrap(text, maxWidth, size, bold = false) {
    const lines = [];
    String(text).split(/\r?\n/).forEach(paragraph => {
      let line = '';
      paragraph.split(/\s+/).filter(Boolean).forEach(word => {
        // Kata yang lebih panjang dari satu baris dipotong.
        while (this.width(word, size, bold) > maxWidth) {
          let n = word.length - 1;
          while (n > 1 && this.width(word.slice(0, n), size, bold) > maxWidth) n -= 1;
          if (line) { lines.push(line); line = ''; }
          lines.push(word.slice(0, n));
          word = word.slice(n);
        }
        const next = line ? `${line} ${word}` : word;
        if (this.width(next, size, bold) > maxWidth) { lines.push(line); line = word; } else line = next;
      });
      lines.push(line);
    });
    return lines;
  }

  // Potong teks satu baris dengan elipsis
  fit(text, maxWidth, size, bold = false) {
    let s = String(text);
    if (this.width(s, size, bold) <= maxWidth) return s;
    while (s && this.width(`${s}…`, size, bold) > maxWidth) s = s.slice(0, -1);
    return `${s.trimEnd()}…`;
  }

  rect(x, y, w, h, color) {
    this.op(`${PdfDoc.rgb(color)} rg ${x.toFixed(2)} ${(PDF_H - y - h).toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re f`);
  }

  line(points, color, width = 1) {
    const path = points.map(([x, y], i) => `${x.toFixed(2)} ${(PDF_H - y).toFixed(2)} ${i ? 'l' : 'm'}`).join(' ');
    this.op(`${PdfDoc.rgb(color)} RG ${width} w 1 j ${path} S`);
  }

  // Isi bentuk dari path sederhana (M, L, C, Z absolut) yang diskalakan dari titik (x, y)
  path(d, x, y, scale, color) {
    const ops = { M: 'm', L: 'l', C: 'c', Z: 'h' };
    const body = d.match(/[MLCZ][^MLCZ]*/g).map(part => {
      const nums = part.slice(1).trim().split(' ').filter(Boolean)
        .map((n, i) => (i % 2 ? PDF_H - y - n * scale : x + n * scale).toFixed(3));
      return [...nums, ops[part[0]]].join(' ');
    }).join(' ');
    this.op(`${PdfDoc.rgb(color)} rg ${body} f`);
  }

  dot(x, y, r, color) {
    const k = r * 0.5523, Y = PDF_H - y, f = n => n.toFixed(2);
    this.op(`${PdfDoc.rgb(color)} rg ${f(x + r)} ${f(Y)} m ` +
      `${f(x + r)} ${f(Y + k)} ${f(x + k)} ${f(Y + r)} ${f(x)} ${f(Y + r)} c ` +
      `${f(x - k)} ${f(Y + r)} ${f(x - r)} ${f(Y + k)} ${f(x - r)} ${f(Y)} c ` +
      `${f(x - r)} ${f(Y - k)} ${f(x - k)} ${f(Y - r)} ${f(x)} ${f(Y - r)} c ` +
      `${f(x + k)} ${f(Y - r)} ${f(x + r)} ${f(Y - k)} ${f(x + r)} ${f(Y)} c f`);
  }

  toBytes() {
    const n = this.pages.length;
    const pageId = i => 6 + i * 2;
    // Judul memakai UTF-16 supaya nama dengan huruf apa pun tetap benar.
    const title = [...`\ufeff${this.title}`].flatMap(ch => ch.split('')).map(u => u.charCodeAt(0).toString(16).padStart(4, '0')).join('');
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Count ${n} /Kids [${this.pages.map((_, i) => `${pageId(i)} 0 R`).join(' ')}] >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      `<< /Title <${title}> /Producer (Kazed) >>`,
    ];
    this.pages.forEach((ops, i) => {
      const stream = ops.join('\n');
      objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_W} ${PDF_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageId(i) + 1} 0 R >>`);
      objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    });

    let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n';
    const offsets = objects.map((body, i) => {
      const at = out.length;
      out += `${i + 1} 0 obj\n${body}\nendobj\n`;
      return at;
    });
    const xref = out.length;
    out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map(o => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
    out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF`;
    return Uint8Array.from(out, ch => ch.charCodeAt(0));
  }
}
