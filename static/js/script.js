'use strict';

const $ = id => document.getElementById(id);
const form = $('bodyFatForm');
const FIELDS = ['age', 'weight', 'height', 'neck', 'waist', 'hip'];
const HISTORY_KEY = 'kazed-bodyfat-history';
const BACKUP_APP = 'kazed-bodyfat';
const PREFS_KEY = 'kazed-bodyfat-prefs';

let lang = 'id';
let units = 'metric';
let trainerName = '';
let ownName = '';
let theme = 'light';       // 'light' atau 'dark'
let mode = 'self';         // 'self' = mengukur diri sendiri, 'trainer' = mengukur klien
let current = null;      // hasil terakhir yang dihitung
let isStale = false;
let isSaved = false;
let errors = {};
let implausible = false;
let nameMissing = false;
let trainerMissing = false;
let history = loadHistory();
let undoCopy = null;
const lastClientEntry = history.filter(e => !e.self).at(-1);
let selectedClient = lastClientEntry ? clientKey(lastClientEntry.name) : null; // null = semua klien
let status = null;          // [kunci teks, ...argumen]
const metric = {};       // nilai tiap input dalam cm/kg, supaya ganti satuan tidak menggeser angka
FIELDS.forEach(f => { metric[f] = null; });

/* ── Penyimpanan ─────────────────────────────────────── */

function readStore(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}

function writeStore(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}

function loadHistory() {
  return cleanEntries(readStore(HISTORY_KEY, []));
}

// Buang data rusak dan ambil hanya kolom yang dikenal, dari penyimpanan maupun file cadangan.
function cleanEntries(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter(e => e && typeof e.date === 'string' && !Number.isNaN(Date.parse(e.date)) &&
      ['bf', 'weight', 'waist'].every(k => Number.isFinite(e[k]) && e[k] > 0) && e.bf < 100)
    .map(({ name, trainer, date, bf, weight, waist, sex, self, ...rest }) => ({
      ...(self === true ? { self: true } : {}),
      name: cleanName(name), trainer: cleanName(trainer), date: new Date(date).toISOString(), bf, weight, waist, sex: sex === 'female' ? 'female' : 'male',
      // Tidak ada di riwayat lama, jadi hanya diambil kalau valid.
      ...Object.fromEntries(['age', 'height', 'neck', 'hip'].filter(k => Number.isFinite(rest[k]) && rest[k] > 0).map(k => [k, rest[k]])),
    }))
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
}

/* ── Klien ───────────────────────────────────────────── */

function cleanName(name) {
  return typeof name === 'string' ? name.trim().replace(/\s+/g, ' ').slice(0, 60) : '';
}

// "Budi" dan "budi " dianggap klien yang sama.
function clientKey(name) {
  return cleanName(name).toLowerCase();
}

// Riwayat pribadi dan riwayat klien disimpan bersama, tapi tidak pernah ditampilkan bersama.
function modeHistory() {
  return history.filter(e => !!e.self === (mode === 'self'));
}

function getClients() {
  const clients = new Map();
  modeHistory().forEach(e => {
    const key = clientKey(e.name);
    if (!clients.has(key)) clients.set(key, e.name);
  });
  return clients;
}

// Klien yang sedang ditampilkan; null berarti semua.
function activeClient() {
  const clients = getClients();
  if (clients.size === 1) return [...clients.keys()][0];
  return clients.has(selectedClient) ? selectedClient : null;
}

function visibleHistory() {
  const key = activeClient();
  return key === null ? modeHistory() : modeHistory().filter(e => clientKey(e.name) === key);
}

const displayName = name => name || t().noName;

/* ── Format dan satuan ───────────────────────────────── */

const t = () => DYNAMIC[lang];
const fmt = (n, d = 1) => n.toLocaleString(t().locale, { minimumFractionDigits: d, maximumFractionDigits: d });
const pct = n => `${fmt(n)}%`;
const fmtDate = iso => new Date(iso).toLocaleDateString(t().locale, { day: 'numeric', month: 'short', year: 'numeric' });
const isMass = f => f === 'weight';
const unitOf = f => (f === 'age' ? t().years : units === 'metric' ? (isMass(f) ? 'kg' : 'cm') : (isMass(f) ? 'lb' : 'in'));

function factor(f) {
  if (units === 'metric' || f === 'age') return 1;
  return isMass(f) ? KG_PER_LB : CM_PER_INCH;
}

const show = (f, value) => `${fmt(value / factor(f))} ${unitOf(f)}`;

function parseNumber(text) {
  const clean = text.trim().replace(',', '.');
  return /^\d+(\.\d*)?$|^\.\d+$/.test(clean) ? parseFloat(clean) : (clean ? NaN : null);
}

const getSex = () => form.elements.sex.value;

/* ── Form ────────────────────────────────────────────── */

function errorText(f, code) {
  if (code === 'required') return t().required;
  if (code === 'waistNeck') return t().waistNeck;
  if (f === 'age') return t().ageMin;
  const [min, max] = LIMITS[f];
  return t().range(Math.ceil(min / factor(f)), Math.floor(max / factor(f)), unitOf(f));
}

function renderErrors() {
  FIELDS.forEach(f => {
    $(`${f}-error`).textContent = errors[f] ? errorText(f, errors[f]) : '';
    $(f).setAttribute('aria-invalid', errors[f] ? 'true' : 'false');
  });
  $('clientName-error').textContent = nameMissing ? t().nameRequired : '';
  $('clientName').setAttribute('aria-invalid', nameMissing ? 'true' : 'false');
  $('trainer-error').textContent = trainerMissing ? t().trainerRequired : '';
  $('trainer').setAttribute('aria-invalid', trainerMissing ? 'true' : 'false');
  $('formError').textContent = implausible ? t().implausible : '';
}

function renderInputs() {
  FIELDS.forEach(f => {
    if (Number.isFinite(metric[f])) {
      const value = String(Math.round((metric[f] / factor(f)) * 10) / 10);
      $(f).value = lang === 'id' ? value.replace('.', ',') : value;
    }
  });
}

function renderSex() {
  const sex = getSex();
  $('hipField').hidden = sex !== 'female';
  $('figure').dataset.sex = sex;
  $('waist-hint').textContent = t().waistHint[sex];
}

function renderMode() {
  document.querySelector(`input[name="mode"][value="${mode}"]`).checked = true;
  $('nameFields').hidden = mode === 'self';
}

function setMode(next) {
  if (next === mode) return;
  mode = next;
  nameMissing = false;
  trainerMissing = false;
  savePrefs();
  renderMode();
  renderErrors();
  // Hasil yang sudah tersimpan milik mode sebelumnya, jadi harus dihitung ulang.
  if (isSaved) markStale();
  else renderResult();
  renderHistory();
}

function highlight(field) {
  document.querySelectorAll('.tape').forEach(el => el.classList.toggle('active', el.dataset.field === field));
}

function markStale() {
  if (!current) return;
  isStale = true;
  renderResult();
}

function submitForm(event) {
  event.preventDefault();
  const m = { sex: getSex(), ...metric };
  errors = validate(m);
  implausible = false;
  const firstBad = FIELDS.find(f => errors[f]);
  const result = firstBad ? null : computeResult(m);
  if (!firstBad && !result) implausible = true;
  renderErrors();

  if (!result) {
    if (current) markStale();
    if (firstBad) $(firstBad).focus();
    return;
  }

  current = result;
  isStale = false;
  isSaved = false;
  setupTarget();
  renderResult();
  revealResult();
}

function revealResult() {
  const title = $('resultTitle');
  title.focus({ preventScroll: true });
  const { top } = title.getBoundingClientRect();
  if (top < 0 || top > window.innerHeight * 0.5) {
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    $('resultArea').scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' });
  }
}

function resetForm() {
  FIELDS.forEach(f => { metric[f] = null; });
  errors = {};
  implausible = false;
  nameMissing = false;
  trainerMissing = false;
  current = null;
  isStale = false;
  // Event reset berjalan sebelum nilai form dikosongkan.
  setTimeout(() => { $('trainer').value = trainerName; renderMode(); renderErrors(); renderSex(); renderResult(); renderClientHint(); }, 0);
}

/* ── Hasil ───────────────────────────────────────────── */

function renderResult() {
  $('emptyState').hidden = !!current;
  $('resultArea').hidden = !current;
  if (!current) return;

  const r = current;
  const cat = getCategory(r.bf, r.sex);
  const index = CATEGORIES.indexOf(cat);
  $('resultArea').classList.toggle('is-stale', isStale);
  $('staleNote').hidden = !isStale;

  $('result').textContent = pct(r.bf);
  $('category').textContent = t().cat[cat];
  $('categoryInfo').textContent = t().catInfo[cat];

  $('scaleMarker').style.left = `${getMarkerPercent(r.bf, r.sex)}%`;
  $('scaleActive').style.left = `${index * 20}%`;
  $('scaleBounds').replaceChildren(...CATEGORY_BOUNDS[r.sex].slice(1, -1).map((b, i) => {
    const el = document.createElement('span');
    el.textContent = `${b}%`;
    el.style.left = `${(i + 1) * 20}%`;
    return el;
  }));
  $('scaleLabels').replaceChildren(...CATEGORIES.map((c, i) => {
    const el = document.createElement('li');
    el.textContent = t().catShort[c];
    if (i === index) { el.className = 'current'; el.setAttribute('aria-current', 'true'); }
    return el;
  }));

  $('compFat').style.width = `${r.bf}%`;
  $('fatMass').textContent = show('weight', r.fatMass);
  $('leanMass').textContent = show('weight', r.leanMass);
  $('bmiResult').textContent = fmt(r.bmi);
  $('bmiCat').textContent = t().bmiCat[getBmiCategory(r.bmi)];
  $('whtrResult').textContent = fmt(r.whtr, 2);
  $('whtrCat').textContent = t().whtrCat[getWhtrCategory(r.whtr)];
  $('bmiBodyFat').textContent = pct(r.bfBmi);

  $('saveBtn').disabled = isSaved || isStale;
  $('saveBtn').textContent = isSaved ? t().saved : saveLabel();
  renderTarget();
  renderCalories();
}

function saveLabel() {
  const name = mode === 'trainer' ? cleanName($('clientName').value) : '';
  return name ? t().saveFor(name) : staticText('save');
}

function setupTarget() {
  const min = CATEGORY_BOUNDS[current.sex][1];
  const max = Math.ceil(current.bf) - 1;
  const canLose = max > min && current.bmi >= 18.5;
  $('targetLow').hidden = canLose;
  $('targetBody').hidden = !canLose;
  if (!canLose) return;

  // Saran awal: batas atas kategori di bawahnya, atau sedikit turun kalau sudah bugar.
  const [, , fitness, average, obese] = CATEGORY_BOUNDS[current.sex];
  const suggested = current.bf >= obese ? obese - 1 : current.bf >= average ? average - 1 : Math.max(max - 1, fitness);
  const slider = $('target');
  slider.min = min;
  slider.max = max;
  slider.value = Math.min(Math.max(suggested, min), max);
}

function renderTarget() {
  $('targetLow').textContent = t().targetLow;
  if ($('targetBody').hidden) return;
  const goal = Number($('target').value);
  const weight = targetWeight(current.leanMass, goal);
  const bmi = weight / Math.pow(current.height / 100, 2);
  $('targetOut').textContent = `${goal}%`;
  $('target').setAttribute('aria-valuetext', `${goal}%`);
  $('targetWeight').textContent = show('weight', weight);
  $('fatToLose').textContent = show('weight', current.weight - weight);
  $('targetWarn').textContent = bmi < 18.5 ? t().targetBmi
    : goal < CATEGORY_BOUNDS[current.sex][2] ? t().targetLean : '';
}

function renderCalories() {
  const kcal = n => `${fmt(Math.round(n / 10) * 10, 0)} ${t().kcal}`;
  $('tdee').textContent = kcal(current.bmr * Number($('activity').value));
  $('bmr').textContent = kcal(current.bmr);
}

/* ── Riwayat ─────────────────────────────────────────── */

function setHistory(next, { undoable = false, message = null } = {}) {
  undoCopy = undoable ? history : null;
  history = next;
  const stored = writeStore(HISTORY_KEY, history);
  status = stored ? message : ['saveFail'];
  renderHistory();
}

function saveCurrent() {
  if (!current || isStale || isSaved) return;
  const { bf, weight, waist, sex, age, height, neck, hip } = current;
  const personal = mode === 'self';
  const typed = personal ? '' : cleanName($('clientName').value);
  nameMissing = !personal && !typed;
  trainerMissing = !personal && !trainerName;
  if (nameMissing || trainerMissing) {
    renderErrors();
    $(nameMissing ? 'clientName' : 'trainer').focus();
    return;
  }
  const name = getClients().get(clientKey(typed)) ?? typed;
  isSaved = true;
  if (!personal) selectedClient = clientKey(name);
  const entry = { self: personal, name, trainer: personal ? '' : trainerName, date: new Date().toISOString(), bf, weight, waist, sex, age, height, neck, hip };
  setHistory(cleanEntries([...history, entry]));
  renderResult();
}

function statusText() {
  if (!status) return '';
  const [key, ...args] = status;
  const text = t()[key];
  return typeof text === 'function' ? text(...args) : text;
}

function renderClientHint() {
  const key = clientKey($('clientName').value);
  const count = modeHistory().filter(e => clientKey(e.name) === key).length;
  $('clientHint').textContent = !key ? '' : count ? t().knownClient(count) : t().newClient;
}

function renderClients() {
  const clients = [...getClients()].sort((a, b) => a[1].localeCompare(b[1], t().locale));
  const active = activeClient();
  const option = (value, label) => new Option(label, value, false, value === (active === null ? 'all' : `c:${active}`));
  $('clientFilterWrap').hidden = mode === 'self' || clients.length === 0;
  $('clientFilter').replaceChildren(
    ...(clients.length > 1 ? [option('all', t().allClients)] : []),
    ...clients.map(([key, name]) => option(`c:${key}`, displayName(name))),
  );
  $('clientList').replaceChildren(...clients.filter(([key]) => key).map(([, name]) => new Option('', name)));
  $('clearBtn').textContent = active === null || clients.length === 1
    ? staticText('clearAll') : t().clearOne(displayName(getClients().get(active)));
}

function renderHistory() {
  const entries = visibleHistory();
  const showNames = activeClient() === null;
  renderClients();
  renderClientHint();
  const has = entries.length > 0;
  $('historyActions').hidden = !has;
  $('historyEmpty').hidden = has;
  $('backupBtn').disabled = !history.length;
  $('reportBtn').hidden = showNames;
  $('historyBody').hidden = !has;
  $('historyStatus').textContent = statusText();
  $('undoBtn').hidden = !undoCopy;

  $('historyRows').replaceChildren(...entries.map(e => {
    const row = document.createElement('tr');
    [fmtDate(e.date), pct(e.bf), show('weight', e.weight), show('waist', e.waist)].forEach((text, col) => {
      const td = document.createElement('td');
      if (col === 0 && showNames) {
        const name = document.createElement('strong');
        name.className = 'row-name';
        name.textContent = displayName(e.name);
        td.append(name);
      }
      if (col === 3) td.className = 'col-waist';
      td.append(text);
      row.append(td);
    });
    const td = document.createElement('td');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'del';
    btn.textContent = '×';
    btn.setAttribute('aria-label', e.self ? t().delOwn(fmtDate(e.date)) : t().del(displayName(e.name), fmtDate(e.date)));
    btn.addEventListener('click', () => {
      setHistory(history.filter(other => other !== e), { undoable: true, message: ['deleted'] });
      $('undoBtn').focus();
    });
    td.append(btn);
    row.append(td);
    return row;
  }).reverse());
  if (has) renderChart(entries, showNames);
}

function svgEl(name, attrs, text) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', name);
  Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));
  if (text !== undefined) el.textContent = text;
  return el;
}

function renderChart(entries, mixed) {
  const box = $('chart');
  if (mixed || entries.length < 2) {
    const p = document.createElement('p');
    p.className = 'muted';
    p.textContent = mixed ? t().pickClient : t().chartOne;
    box.replaceChildren(p);
    return;
  }

  const W = Math.max(box.clientWidth, 260), H = 240;
  const left = 38, right = W - 30, top = 26, bottom = H - 28;
  const values = entries.map(e => e.bf);
  const range = Math.max(...values) - Math.min(...values);
  const step = [1, 2, 5, 10, 20].find(s => range / s <= 4) ?? 50;
  let lo = Math.floor(Math.min(...values) / step) * step;
  let hi = Math.ceil(Math.max(...values) / step) * step;
  if (lo === hi) { lo = Math.max(lo - step, 0); hi += step; }

  // Beberapa hasil pada hari yang sama tetap terpisah: jarak dibuat sama kalau rentangnya di bawah sehari.
  const times = entries.map(e => Date.parse(e.date));
  const span = times[times.length - 1] - times[0];
  const even = span < 864e5;
  const x = i => left + (even ? i / (entries.length - 1) : (times[i] - times[0]) / span) * (right - left);
  const y = v => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
  const last = entries.length - 1;

  const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', 'aria-label': t().chartLabel(entries.length, pct(values[0]), pct(values[last])) });
  for (let v = lo; v <= hi + 1e-9; v += step) {
    svg.append(svgEl('line', { class: 'grid', x1: left, x2: right, y1: y(v), y2: y(v) }));
    svg.append(svgEl('text', { x: left - 8, y: y(v) + 4, 'text-anchor': 'end' }, `${v}%`));
  }
  svg.append(svgEl('text', { x: left, y: H - 6 }, fmtDate(entries[0].date)));
  if (fmtDate(entries[0].date) !== fmtDate(entries[last].date)) {
    svg.append(svgEl('text', { x: right, y: H - 6, 'text-anchor': 'end' }, fmtDate(entries[last].date)));
  }
  const cross = svgEl('line', { class: 'cross', y1: top, y2: bottom, visibility: 'hidden' });
  svg.append(cross);
  svg.append(svgEl('polyline', { class: 'line', points: values.map((v, i) => `${x(i)},${y(v)}`).join(' ') }));
  values.forEach((v, i) => svg.append(svgEl('circle', { class: 'dot', cx: x(i), cy: y(v), r: 5 })));
  svg.append(svgEl('text', { class: 'value', x: right, y: y(values[last]) - 11, 'text-anchor': 'middle' }, pct(values[last])));

  const tip = document.createElement('div');
  tip.className = 'tooltip';
  tip.hidden = true;
  const hide = () => { tip.hidden = true; cross.setAttribute('visibility', 'hidden'); };
  svg.addEventListener('pointermove', e => {
    const rect = svg.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const i = values.reduce((best, _, j) => (Math.abs(x(j) - px) < Math.abs(x(best) - px) ? j : best), 0);
    const strong = document.createElement('strong');
    strong.textContent = pct(values[i]);
    tip.replaceChildren(strong, `${fmtDate(entries[i].date)}, ${show('weight', entries[i].weight)}`);
    tip.hidden = false;
    cross.setAttribute('x1', x(i));
    cross.setAttribute('x2', x(i));
    cross.setAttribute('visibility', 'visible');
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.min(Math.max((x(i) / W) * rect.width, half), rect.width - half)}px`;
    const above = (y(values[i]) / H) * rect.height - tip.offsetHeight - 12;
    tip.style.top = `${above >= 0 ? above : (y(values[i]) / H) * rect.height + 14}px`;
  });
  svg.addEventListener('pointerleave', hide);
  box.replaceChildren(svg, tip);
}

function downloadCsv() {
  // Nama dikutip; awalan ' mencegah spreadsheet membacanya sebagai rumus.
  const csvName = name => `"${(/^[=+\-@]/.test(name) ? `'${name}` : name).replace(/"/g, '""')}"`;
  const personal = mode === 'self';
  const rows = visibleHistory().map(e => [...(personal ? [] : [csvName(e.name), csvName(e.trainer)]), e.date, e.bf.toFixed(1), e.weight.toFixed(1), e.waist.toFixed(1)].join(','));
  const blob = new Blob(['\ufeff', [`${personal ? '' : 'name,trainer,'}date,body_fat_percent,weight_kg,waist_cm`, ...rows].join('\n')], { type: 'text/csv' });
  downloadFile(blob, 'body-fat-history.csv');
}

function downloadFile(blob, name) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/* ── Laporan PDF ─────────────────────────────────────── */

function openReport() {
  const entry = visibleHistory().at(-1);
  if (!entry || activeClient() === null) return;
  $('reportTitle').textContent = mode === 'self' ? t().reportOwn : t().reportFor(displayName(entry.name));
  $('ownNameField').hidden = mode !== 'self';
  $('trainerNameField').hidden = mode === 'self';
  $('noteLabel').textContent = t().noteLabel[mode];
  $('noteHint').textContent = t().noteHint[mode];
  $('ownName').value = ownName;
  $('trainerName').value = entry.trainer || trainerName;
  $('reportNote').value = '';
  $('reportError').textContent = '';
  $('shareBtn').hidden = !canShareFiles();
  $('reportDialog').showModal();
}

function canShareFiles() {
  try {
    return !!navigator.canShare?.({ files: [new File(['x'], 'x.pdf', { type: 'application/pdf' })] });
  } catch { return false; }
}

function makeReportFile() {
  const entries = visibleHistory();
  const personal = mode === 'self';
  if (personal) { ownName = cleanName($('ownName').value); savePrefs(); }
  const name = personal ? ownName : displayName(entries[0].name);
  const bytes = buildReport({
    entries, name, personal, trainer: personal ? '' : cleanName($('trainerName').value), note: $('reportNote').value.trim(),
    ui: { t: t(), fmt, pct, show, fmtDate, factor },
  });
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const parts = [t().reportFile, slug, localDay()].filter(Boolean);
  return new File([bytes], `${parts.join('-')}.pdf`, { type: 'application/pdf' });
}

async function deliverReport(share) {
  $('reportError').textContent = '';
  try {
    const file = makeReportFile();
    if (share) await navigator.share({ files: [file] });
    else downloadFile(file, file.name);
    $('reportDialog').close();
  } catch (err) {
    if (err.name !== 'AbortError') $('reportError').textContent = t().reportFail; // AbortError: pengguna batal membagikan
  }
}

/* ── Cadangan ────────────────────────────────────────── */

// YYYY-MM-DD menurut waktu setempat
function localDay() {
  return new Date().toLocaleDateString('sv-SE');
}

function downloadBackup() {
  const data = { app: BACKUP_APP, version: 1, history };
  downloadFile(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `kazed-bodyfat-${localDay()}.json`);
}

function restoreBackup(text) {
  let data = null;
  try { data = JSON.parse(text); } catch { /* ditangani di bawah */ }
  const entries = data?.app === BACKUP_APP ? cleanEntries(data.history) : [];
  if (!entries.length) {
    status = ['restoreFail'];
    renderHistory();
    return;
  }

  const idOf = e => JSON.stringify([!!e.self, clientKey(e.name), e.date, e.bf]);
  const known = new Set(history.map(idOf));
  const added = entries.filter(e => {
    const id = idOf(e);
    if (known.has(id)) return false;
    known.add(id);
    return true;
  });
  if (!added.length) {
    status = ['restoredNone'];
    renderHistory();
    return;
  }
  if (!history.length) selectedClient = null;
  // Tampilkan mode yang isinya baru dipulihkan.
  if (!added.some(e => !!e.self === (mode === 'self'))) setMode(mode === 'self' ? 'trainer' : 'self');
  setHistory(cleanEntries([...history, ...added]), { undoable: true, message: ['restored', added.length, entries.length - added.length] });
}

/* ── Bahasa dan satuan ───────────────────────────────── */

const staticNodes = [...document.querySelectorAll('[data-i18n]')];
const STATIC_ID = Object.fromEntries(staticNodes.map(el => [el.dataset.i18n, el.textContent]));
const staticText = key => (lang === 'en' ? STATIC_EN : STATIC_ID)[key];

function renderAll() {
  document.documentElement.lang = lang;
  document.title = t().pageTitle;
  staticNodes.forEach(el => { el.textContent = staticText(el.dataset.i18n); });
  document.querySelectorAll('[data-unit]').forEach(el => { el.textContent = unitOf(el.dataset.unit === 'mass' ? 'weight' : 'height'); });
  renderTheme();
  renderMode();
  renderSex();
  renderInputs();
  renderErrors();
  renderResult();
  renderHistory();
}

function renderTheme() {
  applyTheme(theme);
  const label = theme === 'dark' ? t().toLight : t().toDark;
  $('themeBtn').setAttribute('aria-label', label);
  $('themeBtn').title = label;
}

function toggleTheme() {
  theme = theme === 'dark' ? 'light' : 'dark';
  savePrefs();
  renderTheme();
}

function savePrefs() { writeStore(PREFS_KEY, { lang, units, trainerName, ownName, mode, theme }); }

/* ── Event ───────────────────────────────────────────── */

form.addEventListener('submit', submitForm);
form.addEventListener('reset', resetForm);

FIELDS.forEach(f => {
  $(f).addEventListener('input', () => {
    const value = parseNumber($(f).value);
    metric[f] = value === null ? null : value * factor(f);
    if (errors[f] || implausible) {
      delete errors[f];
      implausible = false;
      renderErrors();
    }
    markStale();
  });
});

form.querySelectorAll('input[name="sex"]').forEach(el => el.addEventListener('change', () => { renderSex(); markStale(); }));
['neck', 'waist', 'hip'].forEach(f => {
  $(f).addEventListener('focus', () => highlight(f));
  $(f).addEventListener('blur', () => highlight(null));
});
document.querySelectorAll('.tape').forEach(el => el.addEventListener('click', () => $(el.dataset.field).focus()));

$('themeBtn').addEventListener('click', toggleTheme);
document.querySelectorAll('input[name="lang"]').forEach(el => el.addEventListener('change', () => { lang = el.value; savePrefs(); renderAll(); }));
document.querySelectorAll('input[name="units"]').forEach(el => el.addEventListener('change', () => { units = el.value; savePrefs(); renderAll(); }));

form.querySelectorAll('input[name="mode"]').forEach(el => el.addEventListener('change', () => setMode(el.value)));
$('clientName').addEventListener('input', () => {
  if (nameMissing) { nameMissing = false; renderErrors(); }
  renderClientHint();
  const key = clientKey($('clientName').value);
  if (key && getClients().has(key)) { selectedClient = key; renderHistory(); }
  // Hasil yang sudah tersimpan milik klien sebelumnya, jadi klien baru harus dihitung ulang.
  if (isSaved) markStale();
  else renderResult();
});
$('trainer').addEventListener('input', () => {
  trainerName = cleanName($('trainer').value);
  savePrefs();
  if (trainerMissing) { trainerMissing = false; renderErrors(); }
});
$('clientFilter').addEventListener('change', () => {
  const { value } = $('clientFilter');
  selectedClient = value === 'all' ? null : value.slice(2);
  renderHistory();
});
$('target').addEventListener('input', renderTarget);
$('activity').addEventListener('change', renderCalories);
$('saveBtn').addEventListener('click', saveCurrent);
$('csvBtn').addEventListener('click', downloadCsv);
$('clearBtn').addEventListener('click', () => { const shown = visibleHistory(); setHistory(history.filter(e => !shown.includes(e)), { undoable: true, message: ['deleted'] }); $('undoBtn').focus(); });
$('reportBtn').addEventListener('click', openReport);
$('reportForm').addEventListener('submit', e => { e.preventDefault(); deliverReport(false); });
$('shareBtn').addEventListener('click', () => deliverReport(true));
$('cancelReport').addEventListener('click', () => $('reportDialog').close());
$('backupBtn').addEventListener('click', downloadBackup);
$('restoreBtn').addEventListener('click', () => $('restoreFile').click());
$('restoreFile').addEventListener('change', async () => {
  const [file] = $('restoreFile').files;
  if (!file) return;
  const text = await file.text().catch(() => '');
  $('restoreFile').value = ''; // supaya file yang sama bisa dipilih lagi
  restoreBackup(text);
});
$('undoBtn').addEventListener('click', () => { if (undoCopy) setHistory(undoCopy); });

let resizeTimer;
window.addEventListener('resize', () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (modeHistory().length) renderHistory(); }, 150);
});

const prefs = readStore(PREFS_KEY, {});
if (prefs.lang === 'en') lang = 'en';
if (prefs.theme === 'dark') theme = 'dark';
if (prefs.units === 'imperial') units = 'imperial';
trainerName = cleanName(prefs.trainerName);
ownName = cleanName(prefs.ownName);
mode = ['self', 'trainer'].includes(prefs.mode) ? prefs.mode : lastClientEntry ? 'trainer' : 'self';
$('trainer').value = trainerName;
document.querySelector(`input[name="lang"][value="${lang}"]`).checked = true;
document.querySelector(`input[name="units"][value="${units}"]`).checked = true;
renderAll();
