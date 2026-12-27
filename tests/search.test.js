/* Unit tests for the search logic. Run: node tests/search.test.js */
const assert = require('assert');
const path = require('path');
const search = require(path.join(__dirname, '..', 'assets', 'search.js'));
const data = require(path.join(__dirname, '..', 'data', 'companies.json'));

const companies = data.companies;
let passed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`ok   ${name}`);
  } catch (error) {
    console.error(`FAIL ${name}\n     ${error.message}`);
    process.exitCode = 1;
  }
}

function top(query, limit = 3) {
  const folded = search.fold(query);
  return companies
    .map(c => ({ c, exactName: c.key === folded, ...search.scoreCompany(c, query) }))
    .filter(r => r.score >= search.MATCH_THRESHOLD)
    .sort((a, b) => b.score - a.score || Number(b.exactName) - Number(a.exactName))
    .slice(0, limit)
    .map(r => r.c.name);
}

test('exact name finds the company', () => {
  assert.deepStrictEqual(top('Chandika Textiles Private Limited').slice(0, 1), ['Chandika Textiles Private Limited']);
});

test('partial name finds the company', () => {
  // 20 companies share the word "Chandika", so they tie on score and the order
  // among them is the page's tie-break, not relevance. A partial word must
  // return the company somewhere in the matches, not first.
  const hits = top('Chandika', 50);
  assert.ok(hits.includes('Chandika Textiles Private Limited'), `got ${hits.length} hits`);
  assert.ok(hits.every(n => n.includes('Chandika')), 'a partial word must not pull in other names');
});

test('misspelling still finds the company', () => {
  assert.ok(top('Chandka Textles').includes('Chandika Textiles Private Limited'), 'expected Chandika first');
});

test('transposed letters still find the company', () => {
  assert.ok(top('Bleupeak Infra').includes('Bluepeak Infra India Limited'));
});

test('old name finds the renamed company', () => {
  const hits = top('Everline Foods');
  assert.ok(hits.includes('Quillon Agro India Private Limited'), `got ${hits.join(', ')}`);
});

test('company number finds the company', () => {
  assert.deepStrictEqual(top('U26441RJ1988PLC100137').slice(0, 1), ['Bluepeak Infra India Limited']);
});

test('company number prefix finds the company', () => {
  assert.ok(top('U26441').includes('Bluepeak Infra India Limited'));
});

test('nonsense returns nothing', () => {
  assert.deepStrictEqual(top('zzzzqqqq'), []);
});

test('empty query scores nothing', () => {
  assert.strictEqual(search.scoreCompany(companies[0], '   ').score, 0);
});

test('suffixes are ignored when matching', () => {
  const withSuffix = top('Chandika Textiles Private Limited').length;
  const without = top('Chandika Textiles').length;
  assert.strictEqual(withSuffix, without);
});

test('every company is reachable by its own name', () => {
  // 132 names appear twice in the register, so a name search must return both twins.
  const unreachable = companies.filter(c => !top(c.name, 2).includes(c.name));
  assert.deepStrictEqual(unreachable.map(c => c.name).slice(0, 5), []);
});

test('twins with the same name both come back', () => {
  const hits = top('Aarohan Agro Private Limited', 2);
  assert.strictEqual(hits.filter(n => n === 'Aarohan Agro Private Limited').length, 2);
});

test('every company is reachable by its company number', () => {
  const unreachable = companies.filter(c => {
    const hits = top(c.n, 1);
    return hits[0] !== c.name;
  });
  assert.deepStrictEqual(unreachable.map(c => c.name).slice(0, 5), []);
});

console.log(`\n${passed} checks passed`);
