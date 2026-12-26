/* Pure search logic for the FileSure company search: no DOM, so it runs in the
   browser and under node for the tests (`node tests/search.test.js`). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FileSureSearch = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

const MATCH_THRESHOLD = 0.42;
const MAX_QUERY = 120;
const SUFFIXES = new Set(['private','pvt','limited','ltd','llp','plc','india','the','and','co','company','corporation','corp','incorporated','inc']);
const STATUS_RANK = { 'Active': 0, 'Amalgamated': 1, 'Under Liquidation': 2, 'Strike Off': 3 };

function fold(text) {
  return (text || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function toTokens(text) {
  return fold(text).split(' ').filter(t => t && !SUFFIXES.has(t));
}

function damerau(a, b) {
  if (a === b) return 0;
  const al = a.length, bl = b.length;
  if (!al) return bl;
  if (!bl) return al;
  const max = al + bl;
  const d = Array.from({ length: al + 2 }, () => new Array(bl + 2).fill(0));
  d[0][0] = max;
  for (let i = 0; i <= al; i++) { d[i + 1][0] = max; d[i + 1][1] = i; }
  for (let j = 0; j <= bl; j++) { d[0][j + 1] = max; d[1][j + 1] = j; }
  const last = new Map();
  for (let i = 1; i <= al; i++) {
    let db = 0;
    for (let j = 1; j <= bl; j++) {
      const i1 = last.get(b[j - 1]) || 0;
      const j1 = db;
      let cost = 1;
      if (a[i - 1] === b[j - 1]) { cost = 0; db = j; }
      d[i + 1][j + 1] = Math.min(
        d[i][j] + cost,
        d[i + 1][j] + 1,
        d[i][j + 1] + 1,
        d[i1][j1] + (i - i1 - 1) + 1 + (j - j1 - 1)
      );
    }
    last.set(a[i - 1], i);
  }
  return d[al + 1][bl + 1];
}

function trigrams(word) {
  const padded = `  ${word} `;
  const out = new Set();
  for (let i = 0; i < padded.length - 2; i++) out.add(padded.slice(i, i + 3));
  return out;
}

function trigramSim(a, b) {
  if (!a || !b) return 0;
  const ta = trigrams(a), tb = trigrams(b);
  let shared = 0;
  ta.forEach(g => { if (tb.has(g)) shared++; });
  return shared / (ta.size + tb.size - shared);
}

function tokenScore(qt, ct) {
  if (qt === ct) return 1;
  const ql = qt.length, cl = ct.length;
  if (cl >= 3 && ct.startsWith(qt)) return 0.94;
  if (ql >= 3 && qt.startsWith(ct)) return 0.9;
  if (ql >= 3 && ct.includes(qt)) return 0.82;
  const longest = Math.max(ql, cl);
  if (longest >= 4) {
    const dist = damerau(qt, ct);
    if (dist === 1) return 0.78;
    if (dist === 2 && longest >= 6) return 0.58;
  }
  const sim = trigramSim(qt, ct);
  if (sim >= 0.5) return 0.42 + 0.34 * sim;
  return 0;
}

function looksLikeNumber(raw) {
  const compact = raw.replace(/[^A-Za-z0-9]/g, '');
  return compact.length >= 4 && /\d/.test(compact);
}

function scoreCompany(company, query) {
  const raw = query.trim();
  if (!raw) return { score: 0, why: [] };

  const compact = raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (looksLikeNumber(raw) && compact.length >= 4) {
    if (company.num === compact) return { score: 1, why: ['number'] };
    if (company.num.startsWith(compact)) return { score: 0.9, why: ['number'] };
    if (company.num.includes(compact)) return { score: 0.74, why: ['number'] };
  }

  const qTokens = toTokens(raw);
  if (!qTokens.length) return { score: 0, why: [] };

  const why = [];
  const scoreAgainst = (tokens) => {
    let sum = 0, matched = 0;
    for (const qt of qTokens) {
      let best = 0;
      for (const ct of tokens) {
        const s = tokenScore(qt, ct);
        if (s > best) best = s;
        if (best === 1) break;
      }
      if (best >= 0.5) matched++;
      sum += best;
    }
    const coverage = matched / qTokens.length;
    return { coverage, avg: sum / qTokens.length };
  };

  const nameHit = scoreAgainst(company.tokens);
  const oldHit = company.oldTokens.length ? scoreAgainst(company.oldTokens) : { coverage: 0, avg: 0 };

  let nameScore = Math.pow(nameHit.coverage, 1.35) * nameHit.avg;
  let oldScore = Math.pow(oldHit.coverage, 1.35) * oldHit.avg * 0.96;

  if (company.key.includes(fold(raw)) && fold(raw).length >= 4) { nameScore += 0.22; why.push('phrase'); }
  if (company.key === fold(raw)) { nameScore += 0.4; why.push('exact'); }
  if (company.oldKey && company.oldKey.includes(fold(raw)) && fold(raw).length >= 4) { oldScore += 0.2; why.push('old'); }
  if (oldHit.coverage >= 0.99 && oldScore > 0.3) why.push('old');

  const score = Math.min(1, Math.max(nameScore, oldScore));
  return { score, why, oldMatched: oldScore > nameScore };
}

  return { MATCH_THRESHOLD, MAX_QUERY, STATUS_RANK, fold, toTokens, damerau, trigramSim, tokenScore, scoreCompany, looksLikeNumber };
}));
