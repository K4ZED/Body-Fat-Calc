'use strict';

// Logo horizontal Kazed (dari static/img/logo-horizontal.svg, busur diubah ke kurva Bezier)
const LOGO_W = 1382.392;
const LOGO_PATHS = [
  ['#14283a', 'M 88 34.3 L 88 176 L 152 5.8 C 166.1 2.4 180.5 0.4 195 0.1 L 195 113.5 L 136 200 L 195 286.5 L 195 399.9 C 180.5 399.6 166.1 397.6 152 394.2 L 88 224 L 88 365.7 C 33 328.5 0 266.4 0 200 C -0 133.6 33 71.5 88 34.3 Z'],
  ['#e4500b', 'M 205 0.1 C 293.5 2.3 370 62.4 393.1 147.9 L 286 304 L 370.8 304 C 335.5 362.1 273 398.2 205 399.9 L 205 260.7 L 318 96 L 205 96 Z'],
  ['#14283a', 'M 595 118 L 660.3 118 L 601.4 185.4 L 661.4 282 L 599.3 282 L 565.2 222 L 536.6 245.3 L 536.6 282 L 484 282 L 484 118 L 536.6 118 L 536.6 188 Z M 795.6 282 L 788.7 258.9 L 731.3 258.9 L 724.4 282 L 670.5 282 L 730.3 118 L 791.7 118 L 851.4 282 Z M 742.3 222.1 L 777.7 222.1 L 760.7 163.8 L 759.7 163.8 Z M 943.7 242.6 L 1021.6 242.6 L 1021.6 282 L 862.5 282 L 862.5 265.1 L 938.6 157.4 L 868.3 157.4 L 868.3 118 L 1019.6 118 L 1019.6 134.9 Z M 1050 118 L 1191.7 118 L 1191.7 157.4 L 1102.6 157.4 L 1102.6 180 L 1178.9 180 L 1178.9 217.7 L 1102.6 217.7 L 1102.6 242.6 L 1193.5 242.6 L 1193.5 282 L 1050 282 Z M 1382.4 200 C 1382.4 254.7 1353.7 282 1296.3 282 L 1225.3 282 L 1225.3 118 L 1296.3 118 C 1353.7 118 1382.4 145.3 1382.4 200 Z M 1277.9 242.6 L 1295.3 242.6 C 1317.4 242.6 1328.4 230.8 1328.4 207.2 L 1328.4 192.8 C 1328.4 169.2 1317.4 157.4 1295.3 157.4 L 1277.9 157.4 Z'],
];

// Menyusun laporan klien. `entries` milik satu orang, urut dari yang terlama.
// `personal`: laporan untuk diri sendiri tanpa trainer, `name` boleh kosong.
// `ui` berisi fungsi format dari script.js: { t, fmt, pct, show, fmtDate, factor }.
function buildReport({ entries, name, trainer, note, personal = false, ui }) {
  const INK = '#14283a', MUTED = '#566574', LINE = '#dce3e9', TAPE = '#f5c200', PALE = '#fbecb0', BLUE = '#37617f';
  const L = 48, R = PDF_W - 48, W = R - L, BOTTOM = PDF_H - 78;
  const { t, fmt, pct, show, fmtDate, factor } = ui;
  const r = t.report;
  const first = entries[0];
  const last = entries[entries.length - 1];
  const fatOf = e => e.weight * e.bf / 100;
  const leanOf = e => e.weight - fatOf(e);
  const doc = new PdfDoc(name ? `${r.title}: ${name}` : r.title);
  let y = 0;

  const ensure = height => {
    if (y + height > BOTTOM) { doc.addPage(); y = 56; }
  };
  const heading = (text, needed) => {
    ensure(needed + 30);
    y += 14;
    doc.text(L, y, text, { size: 13, bold: true });
    y += 12;
  };

  // Kepala laporan
  LOGO_PATHS.forEach(([color, d]) => doc.path(d, L, 34, 94 / LOGO_W, color));
  doc.text(R, 51, fmtDate(new Date().toISOString()), { color: MUTED, align: 'right' });
  doc.text(L, 104, r.title, { size: 25, bold: true });
  doc.text(L, 125, doc.fit(name, trainer ? W * 0.55 : W, 14, true), { size: 14, bold: true, color: BLUE });
  if (trainer) doc.text(R, 125, doc.fit(r.trainer(trainer), W * 0.42, 11), { size: 11, color: MUTED, align: 'right' });
  doc.line([[L, 140], [R, 140]], LINE);

  // Hasil terbaru
  const cat = getCategory(last.bf, last.sex);
  const catIndex = CATEGORIES.indexOf(cat);
  doc.text(L, 163, r.latest(fmtDate(last.date)), { color: MUTED });
  doc.text(L, 207, pct(last.bf), { size: 46, bold: true });
  const infoX = L + doc.width(pct(last.bf), 46, true) + 22;
  doc.text(infoX, 184, t.cat[cat], { size: 15, bold: true });
  doc.wrap(t.catInfo[cat], R - infoX, 10.5).forEach((line, i) => doc.text(infoX, 201 + i * 14, line, { size: 10.5, color: MUTED }));

  // Skala pita ukur
  const seg = W / 5, top = 234;
  doc.rect(L, top, W, 20, PALE);
  doc.rect(L + catIndex * seg, top, seg, 20, TAPE);
  for (let i = 0; i <= 50; i += 1) doc.line([[L + i * W / 50, top], [L + i * W / 50, top + (i % 5 ? 4.5 : 8.5)]], INK, i % 5 ? 0.4 : 0.9);
  const mark = L + getMarkerPercent(last.bf, last.sex) / 100 * W;
  doc.rect(mark - 3, top - 5, 6, 30, '#ffffff');
  doc.rect(mark - 1.5, top - 5, 3, 30, INK);
  CATEGORY_BOUNDS[last.sex].slice(1, -1).forEach((b, i) => doc.text(L + (i + 1) * seg, top + 34, `${b}%`, { size: 8.5, color: MUTED, align: 'center' }));
  CATEGORIES.forEach((c, i) => doc.text(L + (i + 0.5) * seg, top + 47, t.catShort[c], { size: 9.5, bold: i === catIndex, color: i === catIndex ? INK : MUTED, align: 'center' }));

  // Angka pendukung
  const cells = [[r.fat, show('weight', fatOf(last)), ''], [r.lean, show('weight', leanOf(last)), '']];
  if (last.height) {
    const bmi = last.weight / Math.pow(last.height / 100, 2);
    const whtr = last.waist / last.height;
    cells.push([r.bmi, fmt(bmi), t.bmiCat[getBmiCategory(bmi)]], [r.whtr, fmt(whtr, 2), t.whtrCat[getWhtrCategory(whtr)]]);
  }
  y = 312;
  doc.line([[L, y - 12], [R, y - 12]], LINE);
  cells.forEach(([label, value, sub], i) => {
    const x = L + i * (W / 4);
    doc.text(x, y + 4, label, { size: 9.5, color: MUTED });
    doc.text(x, y + 22, value, { size: 15, bold: true });
    if (sub) doc.text(x, y + 36, sub, { size: 9.5, color: MUTED });
  });
  y += last.height ? 46 : 32;
  doc.line([[L, y], [R, y]], LINE);
  y += 12;

  // Catatan trainer
  if (note) {
    const lines = doc.wrap(note, W - 28, 10.5);
    heading(personal ? r.ownNote : r.note, Math.min(lines.length, 4) * 15);
    lines.forEach(line => {
      ensure(15);
      doc.rect(L, y, 3, 15, TAPE);
      doc.text(L + 14, y + 11, line, { size: 10.5 });
      y += 15;
    });
    y += 14;
  }

  if (entries.length > 1) {
    // Perbandingan pengukuran pertama dan terbaru
    const signed = (n, text) => (Math.abs(n) < 0.01 ? r.same : `${n > 0 ? '+' : '-'}${text}`);
    // Selisih dihitung dari angka yang sudah dibulatkan, supaya cocok dengan yang terbaca di tabel.
    const row = (label, get, format, k, unitText = format) => {
      const shown = e => Number((get(e) / k).toFixed(1));
      const diff = (shown(last) - shown(first)) * k;
      return [label, format(get(first)), format(get(last)), signed(diff, unitText(Math.abs(diff)))];
    };
    const rows = [
      row(r.bf, e => e.bf, pct, 1, n => `${fmt(n)} ${r.points}`),
      row(r.weight, e => e.weight, n => show('weight', n), factor('weight')),
      row(r.fat, fatOf, n => show('weight', n), factor('weight')),
      row(r.lean, leanOf, n => show('weight', n), factor('weight')),
      row(r.waist, e => e.waist, n => show('waist', n), factor('waist')),
    ];
    const cols = [L, L + W * 0.55, L + W * 0.78, R];
    heading(r.progress, 130);
    doc.text(cols[1], y + 10, r.first(fmtDate(first.date)), { size: 9.5, color: MUTED, align: 'right' });
    doc.text(cols[2], y + 10, fmtDate(last.date), { size: 9.5, color: MUTED, align: 'right' });
    doc.text(cols[3], y + 10, r.change, { size: 9.5, color: MUTED, align: 'right' });
    y += 17;
    rows.forEach(cellsOfRow => {
      doc.line([[L, y], [R, y]], LINE, 0.7);
      cellsOfRow.forEach((text, i) => doc.text(cols[i], y + 14, text, { size: 10.5, bold: i === 3, align: i ? 'right' : 'left' }));
      y += 20;
    });
    y += 14;

    // Grafik body fat
    heading(r.chart, 130);
    const values = entries.map(e => e.bf);
    const range = Math.max(...values) - Math.min(...values);
    const step = [1, 2, 5, 10, 20].find(s => range / s <= 4) ?? 50;
    let lo = Math.floor(Math.min(...values) / step) * step;
    let hi = Math.ceil(Math.max(...values) / step) * step;
    if (lo === hi) { lo = Math.max(lo - step, 0); hi += step; }
    const cTop = y + 14, cBottom = y + 104, cL = L + 30, cR = R - 18;
    const times = entries.map(e => Date.parse(e.date));
    const span = times[times.length - 1] - times[0];
    const px = i => cL + (span < 864e5 ? i / (entries.length - 1) : (times[i] - times[0]) / span) * (cR - cL);
    const py = v => cBottom - (v - lo) / (hi - lo) * (cBottom - cTop);
    for (let v = lo; v <= hi; v += step) {
      doc.line([[cL, py(v)], [cR, py(v)]], LINE, 0.7);
      doc.text(cL - 7, py(v) + 3, `${v}%`, { size: 8.5, color: MUTED, align: 'right' });
    }
    doc.line(values.map((v, i) => [px(i), py(v)]), BLUE, 1.6);
    values.forEach((v, i) => { doc.dot(px(i), py(v), 4, '#ffffff'); doc.dot(px(i), py(v), 3, BLUE); });
    // Label pertama di bawah titik kalau garisnya naik, supaya tidak tertimpa.
    doc.text(cL, py(values[0]) + (values[1] > values[0] ? 15 : -8), pct(values[0]), { size: 9.5, bold: true });
    doc.text(cR, py(values[values.length - 1]) - 8, pct(values[values.length - 1]), { size: 9.5, bold: true, align: 'center' });
    doc.text(cL, cBottom + 15, fmtDate(first.date), { size: 8.5, color: MUTED });
    if (fmtDate(first.date) !== fmtDate(last.date)) doc.text(cR, cBottom + 15, fmtDate(last.date), { size: 8.5, color: MUTED, align: 'right' });
    y = cBottom + 30;

    // Semua pengukuran
    const tCols = [L, L + W * 0.38, L + W * 0.56, L + W * 0.78, R];
    const tableHead = () => {
      [r.date, r.bf, r.weight, r.lean, r.waist].forEach((text, i) => doc.text(tCols[i], y + 10, text, { size: 9.5, color: MUTED, align: i ? 'right' : 'left' }));
      y += 17;
    };
    heading(r.all, 60);
    tableHead();
    [...entries].reverse().forEach(e => {
      if (y + 18 > BOTTOM) { doc.addPage(); y = 56; tableHead(); }
      doc.line([[L, y], [R, y]], LINE, 0.7);
      [fmtDate(e.date), pct(e.bf), show('weight', e.weight), show('weight', leanOf(e)), show('waist', e.waist)]
        .forEach((text, i) => doc.text(tCols[i], y + 13, text, { size: 10, align: i ? 'right' : 'left' }));
      y += 18;
    });
  }

  // Kaki setiap halaman
  doc.pages.forEach((_, i) => {
    doc.page = i;
    doc.line([[L, PDF_H - 62], [R, PDF_H - 62]], LINE);
    doc.wrap(r.disclaimer, W - 60, 8.5).forEach((line, j) => doc.text(L, PDF_H - 48 + j * 11, line, { size: 8.5, color: MUTED }));
    doc.text(R, PDF_H - 48, `${i + 1} / ${doc.pages.length}`, { size: 8.5, color: MUTED, align: 'right' });
  });
  return doc.toBytes();
}
