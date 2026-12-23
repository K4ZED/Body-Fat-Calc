'use strict';

// Semua fungsi di file ini memakai satuan metrik (cm dan kg).

const CATEGORIES = ['essential', 'athletes', 'fitness', 'average', 'obese'];

// Batas tiap kategori (%): [awal skala, ...batas antar kategori, akhir skala]
const CATEGORY_BOUNDS = {
  male:   [0,  6, 14, 18, 25, 40],
  female: [0, 14, 21, 25, 32, 47],
};

const LIMITS = {
  age:    [18, 100],
  weight: [30, 300],
  height: [120, 230],
  neck:   [20, 70],
  waist:  [40, 200],
  hip:    [50, 200],
};

const CM_PER_INCH = 2.54;
const KG_PER_LB = 0.45359237;

function getCategoryIndex(val, g) {
  const upperLimits = CATEGORY_BOUNDS[g].slice(1, -1);
  const i = upperLimits.findIndex(limit => val < limit);
  return i === -1 ? CATEGORIES.length - 1 : i;
}

function getCategory(val, g) {
  return CATEGORIES[getCategoryIndex(val, g)];
}

// Lebar segmen di skala sama rata, jadi posisi dihitung di dalam segmen kategorinya.
function getMarkerPercent(val, g) {
  const bounds = CATEGORY_BOUNDS[g];
  const i      = getCategoryIndex(val, g);
  const frac   = (val - bounds[i]) / (bounds[i + 1] - bounds[i]);
  return ((i + Math.min(Math.max(frac, 0), 1)) / CATEGORIES.length) * 100;
}

function getBmiCategory(bmi) {
  if (bmi < 18.5) return 'under';
  if (bmi < 25)   return 'normal';
  if (bmi < 30)   return 'over';
  return 'obese';
}

function getWhtrCategory(ratio) {
  if (ratio < 0.4) return 'low';
  if (ratio < 0.5) return 'healthy';
  if (ratio < 0.6) return 'raised';
  return 'high';
}

function navyBF(height, neck, waist, hip, g) {
  if (g === 'male') {
    return 495 / (1.0324 - 0.19077 * Math.log10(waist - neck) + 0.15456 * Math.log10(height)) - 450;
  }
  return 495 / (1.29579 - 0.35004 * Math.log10(waist + hip - neck) + 0.221 * Math.log10(height)) - 450;
}

function bmiBF(bmi, age, g) {
  return (1.2 * bmi) + (0.23 * age) - (10.8 * (g === 'male' ? 1 : 0)) - 5.4;
}

// Katch-McArdle: kalori saat istirahat dari massa tanpa lemak
function katchBMR(leanMass) {
  return 370 + 21.6 * leanMass;
}

// Berat pada persentase target, dengan anggapan massa tanpa lemak tetap
function targetWeight(leanMass, targetPct) {
  return leanMass / (1 - targetPct / 100);
}

// Mengembalikan { field: kodeError }; kosong berarti valid.
function validate(m) {
  const errors = {};
  const fields = ['age', 'weight', 'height', 'neck', 'waist'];
  if (m.sex === 'female') fields.push('hip');

  for (const f of fields) {
    const [min, max] = LIMITS[f];
    if (m[f] === null) errors[f] = 'required';
    else if (!(m[f] >= min && m[f] <= max)) errors[f] = 'range';
  }
  if (!errors.waist && !errors.neck && m.waist <= m.neck) errors.waist = 'waistNeck';
  return errors;
}

// Mengembalikan null kalau kombinasi ukurannya tidak masuk akal.
function computeResult(m) {
  const bf = navyBF(m.height, m.neck, m.waist, m.hip, m.sex);
  if (!(bf > 0 && bf < 100)) return null;

  const bmi      = m.weight / Math.pow(m.height / 100, 2);
  const fatMass  = m.weight * (bf / 100);
  const leanMass = m.weight - fatMass;
  return {
    sex: m.sex, age: m.age, weight: m.weight, height: m.height,
    neck: m.neck, waist: m.waist, hip: m.sex === 'female' ? m.hip : null,
    bf, bmi, fatMass, leanMass,
    bfBmi: Math.max(bmiBF(bmi, m.age, m.sex), 0),
    whtr: m.waist / m.height,
    bmr: katchBMR(leanMass),
  };
}

if (typeof module !== 'undefined') {
  module.exports = {
    CATEGORIES, CATEGORY_BOUNDS, LIMITS, CM_PER_INCH, KG_PER_LB,
    getCategory, getMarkerPercent, getBmiCategory, getWhtrCategory,
    navyBF, bmiBF, katchBMR, targetWeight, validate, computeResult,
  };
}
