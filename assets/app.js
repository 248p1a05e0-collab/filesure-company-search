const DATA_URL = 'data/companies.json';

/* FileSure company search: page wiring.
   Pure search logic lives in assets/search.js; data ships as data/companies.json. */

const { MATCH_THRESHOLD, MAX_QUERY, STATUS_RANK, fold, toTokens, scoreCompany } = window.FileSureSearch;

const el = {
  form: document.getElementById('search-form'),
  input: document.getElementById('q'),
  clear: document.getElementById('clear'),
  state: document.getElementById('state'),
  status: document.getElementById('status'),
  reset: document.getElementById('reset'),
  resetNoMatch: document.getElementById('reset-nomatch'),
  results: document.getElementById('results'),
  count: document.getElementById('count'),
  activeFilters: document.getElementById('active-filters'),
  empty: document.getElementById('state-empty'),
  nomatch: document.getElementById('state-nomatch'),
  nomatchTitle: document.getElementById('nomatch-title'),
  nomatchBody: document.getElementById('nomatch-body'),
  nomatchSuggest: document.getElementById('nomatch-suggest'),
  nomatchChips: document.getElementById('nomatch-chips'),
  examples: document.getElementById('examples'),
  registerCount: document.getElementById('register-count'),
  sheet: document.getElementById('sheet'),
  sheetTitle: document.getElementById('sheet-title'),
  sheetFormer: document.getElementById('sheet-former'),
  sheetFacts: document.getElementById('sheet-facts'),
  sheetEyebrow: document.getElementById('sheet-eyebrow')
};

const STATUS_CLASS = {
  'Active': 'pill--Active',
  'Amalgamated': 'pill--Amalgamated',
  'Strike Off': 'pill--Strike',
  'Under Liquidation': 'pill--Liquidation'
};
/* ---------- page state ---------- */
let companies = [];
let view = [];
let cursor = -1;
let browse = false;
let nameCounts = new Map();

/* ---------- search + render ---------- */

function currentFilters() {
  const status = el.status.querySelector('.is-on');
  return {
    q: el.input.value,
    state: el.state.value,
    status: status ? status.dataset.status : ''
  };
}

function matchesFilters(company, filters) {
  if (filters.state && company.state !== filters.state) return false;
  if (filters.status && company.status !== filters.status) return false;
  return true;
}

function search() {
  const filters = currentFilters();
  if (filters.q.trim() || filters.state || filters.status) browse = false;
  const q = filters.q.trim().slice(0, MAX_QUERY);
  const pool = companies.filter(c => matchesFilters(c, filters));

  let scored;
  if (!q) {
    scored = pool.map(c => ({ company: c, score: 0, why: [] }));
    scored.sort((a, b) =>
      (STATUS_RANK[a.company.status] ?? 9) - (STATUS_RANK[b.company.status] ?? 9) ||
      a.company.name.localeCompare(b.company.name));
  } else {
    const folded = fold(q);
    scored = pool.map(c => ({ company: c, exactName: c.key === folded, ...scoreCompany(c, q) }));
    scored.sort((a, b) => b.score - a.score ||
      Number(b.exactName) - Number(a.exactName) ||
      (STATUS_RANK[a.company.status] ?? 9) - (STATUS_RANK[b.company.status] ?? 9) ||
      b.company.capital - a.company.capital);
  }

  const hits = scored.filter(r => r.score >= (q ? MATCH_THRESHOLD : 0));
  view = hits.map(r => r.company);
  cursor = -1;

  renderResults(hits, scored, q, filters);
  syncUrl(filters);
}

function renderResults(hits, scored, q, filters) {
  const total = companies.length;
  const filtered = companies.filter(c => matchesFilters(c, filters)).length;
  el.clear.hidden = !q;

  const bits = [];
  if (filters.state) bits.push(filters.state);
  if (filters.status) bits.push(filters.status);
  el.activeFilters.textContent = bits.length ? bits.join(' · ') : '';

  const showCards = Boolean(q) || bits.length > 0 || browse;
  el.results.innerHTML = '';
  el.empty.hidden = showCards;
  el.nomatch.hidden = !(q !== '' && hits.length === 0);

  if (!q && !bits.length) {
    el.count.textContent = browse ? `All ${total} companies` : `${total} companies`;
  } else if (hits.length) {
    el.count.textContent = `${hits.length} ${hits.length === 1 ? 'company' : 'companies'}${q ? ' match' : ''}${bits.length ? ` · ${filtered} after filters` : ''}`;
  } else {
    el.count.textContent = `No matches in ${filtered} companies`;
  }

  if (q && !hits.length) {
    el.nomatchTitle.textContent = `No company matches “${q.length > 40 ? q.slice(0, 40) + '…' : q}”`;
    const near = scored.filter(r => r.score > 0.12).slice(0, 4);
    el.nomatchBody.textContent = near.length
      ? 'The closest names in the register are below. One of them may be the company you meant.'
      : 'Nothing in the register is close to that. Check the spelling, or try the company number.';
    el.nomatchChips.innerHTML = '';
    el.nomatchSuggest.hidden = near.length === 0;
    near.forEach(r => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.textContent = r.company.name;
      b.addEventListener('click', () => { el.input.value = r.company.name; search(); el.input.focus(); });
      el.nomatchChips.appendChild(b);
    });
  }

  if (!showCards) return;

  const frag = document.createDocumentFragment();
  hits.forEach((hit, index) => {
    const c = hit.company;
    const li = document.createElement('li');
    li.className = 'card';
    li.tabIndex = 0;
    li.dataset.index = String(index);
    li.setAttribute('role', 'button');
    li.setAttribute('aria-label', `${c.name}, ${c.state}, ${c.status}`);

    const name = document.createElement('h3');
    name.className = 'card__name';
    name.innerHTML = highlight(c.name, q, hit.why.includes('old') ? '' : q);
    li.appendChild(name);

    if (c.old) {
      const former = document.createElement('p');
      former.className = 'card__former';
      former.innerHTML = `Formerly <strong>${highlight(c.old, q, hit.why.includes('old') ? q : '')}</strong>`;
      li.appendChild(former);
    }

    const meta = document.createElement('div');
    meta.className = 'card__meta';
    const twins = (nameCounts.get(c.name) || 1) - 1;
    const twinNote = twins > 0 ? `<span class="card__twin">1 of ${twins + 1} with this name</span>` : '';
    meta.innerHTML = `<span class="card__num">${c.n}</span><span>${c.state}</span><span>Incorporated ${formatDate(c.inc)}</span>${twinNote}`;
    li.appendChild(meta);

    const side = document.createElement('div');
    side.className = 'card__side';
    const pill = document.createElement('span');
    pill.className = `pill ${STATUS_CLASS[c.status] || ''}`;
    pill.textContent = c.status;
    side.appendChild(pill);
    const cap = document.createElement('span');
    cap.className = 'card__capital';
    cap.textContent = formatMoney(c.capital);
    side.appendChild(cap);
    li.appendChild(side);

    li.addEventListener('click', () => openSheet(c));
    li.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openSheet(c); }
    });

    frag.appendChild(li);
  });
  el.results.appendChild(frag);
}

function highlight(text, rawQuery, extraQuery) {
  const queries = [rawQuery, extraQuery].filter(Boolean).join(' ').trim();
  if (!queries) return escapeHtml(text);
  const tokens = toTokens(queries).filter(t => t.length >= 2).sort((a, b) => b.length - a.length);
  if (!tokens.length) return escapeHtml(text);

  let out = escapeHtml(text);
  const lower = text.toLowerCase();
  const marks = [];
  tokens.forEach(token => {
    let from = 0;
    while (true) {
      const at = lower.indexOf(token, from);
      if (at === -1) break;
      marks.push([at, at + token.length]);
      from = at + token.length;
    }
  });
  if (!marks.length) return out;

  marks.sort((a, b) => a[0] - b[0]);
  const merged = [];
  marks.forEach(m => {
    const last = merged[merged.length - 1];
    if (last && m[0] <= last[1]) last[1] = Math.max(last[1], m[1]);
    else merged.push([...m]);
  });

  let result = '';
  let at = 0;
  merged.forEach(([start, end]) => {
    result += escapeHtml(text.slice(at, start)) + '<mark>' + escapeHtml(text.slice(start, end)) + '</mark>';
    at = end;
  });
  result += escapeHtml(text.slice(at));
  return result;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

function formatDate(iso) {
  const [y, m, d] = (iso || '').split('-');
  if (!y || !m || !d) return iso || '';
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${Number(d)} ${months[Number(m) - 1]} ${y}`;
}

function formatMoney(value) {
  const n = Number(value) || 0;
  if (n >= 10000000) return `₹${(n / 10000000).toFixed(2).replace(/\.00$/, '')} Cr paid-up`;
  if (n >= 100000) return `₹${(n / 100000).toFixed(2).replace(/\.00$/, '')} L paid-up`;
  return `₹${n.toLocaleString('en-IN')} paid-up`;
}

/* ---------- detail sheet ---------- */

function openSheet(company) {
  el.sheetEyebrow.textContent = company.status === 'Active' ? 'Active company' : `Company · ${company.status}`;
  el.sheetTitle.textContent = company.name;
  el.sheetFormer.hidden = !company.old;
  el.sheetFormer.textContent = company.old ? `Formerly ${company.old}` : '';

  const facts = [
    ['Company number', company.n, true],
    ['Status', company.status, false],
    ['State', company.state, false],
    ['Incorporated', formatDate(company.inc), false],
    ['Paid-up capital', formatMoney(company.capital).replace(' paid-up', ''), false],
    ['Former name', company.old || 'None on record', false]
  ];
  el.sheetFacts.innerHTML = facts
    .map(([k, v, mono]) => `<div><dt>${k}</dt><dd class="${mono ? 'mono' : ''}">${escapeHtml(v)}</dd></div>`)
    .join('');

  el.sheet.hidden = false;
  document.body.style.overflow = 'hidden';
  const close = el.sheet.querySelector('.sheet__close');
  if (close) close.focus();
}

function closeSheet() {
  el.sheet.hidden = true;
  document.body.style.overflow = '';
}

/* ---------- url state ---------- */

function syncUrl(filters) {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.state) params.set('state', filters.state);
  if (filters.status) params.set('status', filters.status);
  const next = params.toString();
  const url = next ? `${location.pathname}?${next}` : location.pathname;
  history.replaceState(null, '', url);
}

function readUrl() {
  const params = new URLSearchParams(location.search);
  const openNumber = params.get('open');
  if (params.get('q')) el.input.value = params.get('q');
  if (params.get('state')) el.state.value = params.get('state');
  const status = params.get('status');
  if (status) {
    el.status.querySelectorAll('.segmented__item').forEach(btn => {
      const on = btn.dataset.status === status;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-pressed', String(on));
    });
  }
}

/* ---------- wiring ---------- */

function debounce(fn, wait) {
  let timer;
  return (...args) => { clearTimeout(timer); timer = setTimeout(() => fn(...args), wait); };
}

function bind() {
  const run = debounce(search, 90);
  el.input.addEventListener('input', run);
  el.form.addEventListener('submit', event => { event.preventDefault(); search(); });

  el.clear.addEventListener('click', () => { el.input.value = ''; search(); el.input.focus(); });

  el.state.addEventListener('change', search);
  el.status.addEventListener('click', event => {
    const btn = event.target.closest('.segmented__item');
    if (!btn) return;
    el.status.querySelectorAll('.segmented__item').forEach(item => {
      item.classList.toggle('is-on', item === btn);
      item.setAttribute('aria-pressed', String(item === btn));
    });
    search();
  });

  const resetAll = () => {
    browse = false;
    el.input.value = '';
    el.state.value = '';
    el.status.querySelectorAll('.segmented__item').forEach((btn, i) => {
      btn.classList.toggle('is-on', i === 0);
      btn.setAttribute('aria-pressed', String(i === 0));
    });
    search();
    el.input.focus();
  };
  const browseAll = document.getElementById('browse-all');
  if (browseAll) browseAll.addEventListener('click', () => { browse = true; search(); });
  el.reset.addEventListener('click', resetAll);
  el.resetNoMatch.addEventListener('click', resetAll);

  el.examples.addEventListener('click', event => {
    const chip = event.target.closest('.chip');
    if (!chip) return;
    el.input.value = chip.dataset.q;
    search();
    el.input.focus();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (!el.sheet.hidden) { closeSheet(); return; }
      if (el.input.value) { el.input.value = ''; search(); }
      return;
    }
    if (!view.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (document.activeElement !== el.input && !el.results.contains(document.activeElement)) return;
      event.preventDefault();
      cursor = event.key === 'ArrowDown'
        ? Math.min(cursor + 1, view.length - 1)
        : Math.max(cursor - 1, 0);
      const card = el.results.querySelector(`[data-index="${cursor}"]`);
      if (card) card.focus();
    }
    if (event.key === 'Enter' && cursor >= 0 && view[cursor]) openSheet(view[cursor]);
  });

  el.sheet.addEventListener('click', event => {
    if (event.target.closest('[data-close]')) closeSheet();
  });

  el.reset.hidden = false;
}

async function start() {
  // paint the empty state before the data arrives, so the page is never blank
  el.count.textContent = 'Loading the register…';
  el.empty.hidden = false;
  el.nomatch.hidden = true;
  try {
    const response = await fetch(DATA_URL);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    companies = payload.companies || [];
    nameCounts = new Map();
    companies.forEach(c => nameCounts.set(c.name, (nameCounts.get(c.name) || 0) + 1));
    el.registerCount.textContent = `${companies.length} companies`;

    const states = [...new Set(companies.map(c => c.state))].sort();
    states.forEach(state => {
      const option = document.createElement('option');
      option.value = state;
      option.textContent = state;
      el.state.appendChild(option);
    });

    readUrl();
    // read this before search(), which rewrites the URL from the search state
    const openNumber = new URLSearchParams(location.search).get('open');
    bind();
    search();
    if (openNumber) {
      const company = companies.find(c => c.num === openNumber.toUpperCase() || c.n === openNumber);
      if (company) openSheet(company);
    }
  } catch (error) {
    el.empty.hidden = true;
    el.count.textContent = 'The company list could not be loaded.';
    el.nomatch.hidden = false;
    el.nomatchTitle.textContent = 'The register did not load';
    el.nomatchBody.textContent = 'Reload the page. If it keeps failing, the data file is missing from the site.';
    el.nomatchSuggest.hidden = true;
    console.error(error);
  }
}

start();
