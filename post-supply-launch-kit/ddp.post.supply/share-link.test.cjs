// Run from any directory: node --test path/to/share-link.test.cjs
'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const {runInNewContext} = require('node:vm');

const html = readFileSync(process.env.DDP_HTML || join(__dirname, 'index-body.html'), 'utf8');

function section(start, end) {
  const a = html.indexOf(start);
  const b = html.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, 'Calculator source boundary changed: ' + start);
  return html.slice(a, b);
}

// The calculator is inline in HTML. Run its real restore, share and total logic;
// only the surrounding UI, browser storage and translated labels are stubbed.
const calculator = [
  ...['DEST', 'PROD_KEYS', 'PMAP'].map(name => {
    const line = html.split('\n').find(s => s.startsWith('var ' + name + '='));
    assert.ok(line, 'Missing calculator setting: ' + name);
    return line;
  }),
  section('var calcDest=', 'function perU'),
  section('function calc(){', 'var CURRENCY='),
  section('function shareURL(){', '$("#cLink").addEventListener'),
  html.split('\n').find(line => line.startsWith('$("#cReset").addEventListener')),
  'initCalc(); ({calc, shareURL, reset: () => $("#cReset").listeners.click(), result: () => last});',
].join('\n');

function fresh(search = '', saved = null) {
  const nodes = new Map();
  const $ = id => {
    if (!nodes.has(id)) nodes.set(id, {
      value: '', hidden: true, dataset: {}, style: {setProperty() {}},
      classList: {toggle() {}}, listeners: {}, addEventListener(type, handler) {this.listeners[type] = handler}, setAttribute() {},
    });
    return nodes.get(id);
  };
  const app = runInNewContext(calculator, {
    $, $$: () => [], get: () => saved === null ? null : JSON.stringify(saved), set() {},
    location: new URL('https://ddp.post.supply/' + search),
    URLSearchParams, S: {}, T: {en: {}}, lang: 'es', reduced: true, last: {},
    t: () => 'label', contsTxt: String, perU: String, showDelta() {}, summaryText: () => '',
  });
  return {app, $};
}

const fixture = {
  cFobU: '12', cPerCont: '200', cConts: '1', cFrCont: '600', cIns: '1',
  cDuty: '5', cTax: '4', cBroker: '100', cPort: '150', cInland: '200', cOther: '20',
};

for (const [name, overrides, perSheet, reseller = false] of [
  ['complete estimate', {}, '18.77'],
  ['reseller estimate', {}, '18.29', true],
  ['blank broker', {cBroker: ''}, '18.27'],
  ['blank tax', {cTax: ''}, '18.29'],
  ['both blank', {cBroker: '', cTax: ''}, '17.79'],
  ['explicit zero broker', {cBroker: '0'}, '18.27'],
  ['explicit zero tax', {cTax: '0'}, '18.29'],
]) {
  test(name + ' survives a Share Link round trip', () => {
    const sender = fresh();
    const inputs = {...fixture, ...overrides};
    for (const [id, value] of Object.entries(inputs)) sender.$('#' + id).value = value;
    sender.$('#cResell').checked = reseller;
    sender.app.calc();
    const recipient = fresh(new URL(sender.app.shareURL()).search);
    recipient.app.calc();
    assert.equal(sender.app.result().per.toFixed(2), perSheet);
    assert.equal(recipient.app.result().per.toFixed(2), perSheet);
    assert.equal(recipient.$('#cBroker').value, inputs.cBroker);
    assert.equal(recipient.$('#cTax').value, inputs.cTax);
    if (reseller) assert.equal(Math.round(recipient.app.result().cash), 3754);
  });
}

test('old links without broker or tax still get legacy defaults', () => {
  const { $ } = fresh('?dest=PR');
  assert.equal($('#cBroker').value, '350');
  assert.equal($('#cTax').value, '10.5');
});

const mappedInputs = {
  fob: 'cFobU', units: 'cPerCont', cont: 'cConts', fr: 'cFrCont',
  ins: 'cIns', duty: 'cDuty', tax: 'cTax', broker: 'cBroker', port: 'cPort',
  inland: 'cInland', other: 'cOther', cur: 'cCur', sell: 'cSell', target: 'cTarget',
};
const allInputs = {...fixture, cCur: '25', cSell: '28', cTarget: '20'};

// The serializer handles every mapped input, not only the two fees that
// initially exposed the regression. Blank and zero must remain distinct.
for (const [key, id] of Object.entries(mappedInputs)) {
  for (const value of ['', '0']) {
    test(key + ' preserves ' + (value === '' ? 'blank' : 'zero'), () => {
      const sender = fresh();
      const inputs = {...allInputs, [id]: value};
      for (const [field, val] of Object.entries(inputs)) sender.$('#' + field).value = val;
      sender.app.calc();
      const url = new URL(sender.app.shareURL());
      assert.equal(url.searchParams.get(key), value);
      const recipient = fresh(url.search);
      recipient.app.calc();
      for (const [field, val] of Object.entries(inputs)) {
        assert.equal(recipient.$('#' + field).value, val, field);
      }
      for (const output of ['q', 'ddp', 'cash', 'per']) {
        assert.equal(recipient.app.result()[output], sender.app.result()[output], output);
      }
    });
  }
}

test('a shared estimate overrides unrelated saved calculator state', () => {
  const sender = fresh();
  const inputs = {...allInputs, cBroker: '', cTax: '0'};
  for (const [field, val] of Object.entries(inputs)) sender.$('#' + field).value = val;
  sender.$('#cResell').checked = true;
  sender.app.calc();
  const saved = {d: 'DO', p: 'interior-doors', u: '2', b: 'CIF', tb: 'CIFD',
    r: false, cFobU: '99', cBroker: '800', cTax: '18'};
  const recipient = fresh(new URL(sender.app.shareURL()).search, saved);
  recipient.app.calc();
  assert.equal(recipient.$('#cBroker').value, '');
  assert.equal(recipient.$('#cTax').value, '0');
  assert.equal(recipient.$('#cResell').checked, true);
  assert.equal(recipient.app.result().per, sender.app.result().per);
  assert.equal(recipient.app.result().cash, sender.app.result().cash);
});

// Spanish mobile keyboards and copied price lists may use decimal commas.
// Verify the goods subtotal and quote after sharing, not just parsing alone.
for (const [name, price, quantity, expectedGoods] of [
  ['decimal comma', '12,50', '1,000', 12500],
  ['single decimal comma', '12,5', '1000', 12500],
  ['leading decimal comma', ',5', '1000', 500],
  ['fractional price', '0,125', '1000', 125],
  ['continental grouping', '1.234,56', '1000', 1234560],
  ['US grouping and decimal', '1,234.56', '1000', 1234560],
  ['US grouped integer', '1,234', '1000', 1234000],
  ['multiple US groups', '1,234,567', '1', 1234567],
  ['US decimal', '12.50', '1000', 12500],
]) {
  test(name + ' produces the intended goods subtotal after sharing', () => {
    const sender = fresh();
    for (const [field, value] of Object.entries({
      ...fixture, cFobU: price, cPerCont: quantity,
    })) sender.$('#' + field).value = value;
    sender.app.calc();
    const recipient = fresh(new URL(sender.app.shareURL()).search);
    recipient.app.calc();
    assert.equal(sender.app.result().goods, expectedGoods);
    assert.equal(recipient.app.result().goods, expectedGoods);
    assert.equal(recipient.$('#cFobU').value, price);
    assert.equal(recipient.$('#cPerCont').value, quantity);
    assert.equal(recipient.app.result().ddp, sender.app.result().ddp);
  });
}

test('decimal comma freight and tax preserve the intended amounts', () => {
  const sender = fresh();
  const inputs = {...fixture, cFrCont: '1.234,56', cTax: '4,5'};
  for (const [field, value] of Object.entries(inputs)) sender.$('#' + field).value = value;
  sender.app.calc();
  const recipient = fresh(new URL(sender.app.shareURL()).search);
  recipient.app.calc();
  for (const app of [sender.app, recipient.app]) {
    assert.equal(app.result().fr, 1234.56);
    assert.equal(app.result().tax, 108);
  }
  assert.equal(recipient.app.result().ddp, sender.app.result().ddp);
});

// A truncated, older or manually edited shared quote must not silently
// turn an unsupported duty/tax basis into the calculator's else branch.
const basisQuery = 'prod=pvc-panel&fob=12&units=200&cont=1&fr=600&ins=1&duty=5&tax=4&broker=100&port=150&inland=200&other=20';
function assertBasis(app, expectedDb, expectedTb) {
  const url = new URL(app.shareURL());
  assert.equal(url.searchParams.get('db'), expectedDb);
  assert.equal(url.searchParams.get('tb'), expectedTb);
}
for (const [name, dest, basis, expectedDb, expectedTb] of [
  ['invalid PR basis', 'PR', '&db=invalid&tb=invalid', 'FOB', 'FOB'],
  ['swapped basis names', 'PR', '&db=CIFD&tb=CIF', 'FOB', 'FOB'],
  ['missing basis metadata', 'PR', '', 'FOB', 'FOB'],
  ['invalid DO basis', 'DO', '&db=invalid&tb=invalid', 'CIF', 'CIFD'],
  ['valid custom duty basis', 'XX', '&db=FOB&tb=invalid', 'FOB', 'CIFD'],
  ['valid custom tax basis', 'XX', '&db=invalid&tb=FOB', 'CIF', 'FOB'],
  ['valid custom basis pair', 'XX', '&db=FOB&tb=FOB', 'FOB', 'FOB'],
  ['valid explicit CIF basis on earlier PR link', 'PR', '&db=CIF&tb=CIFD', 'CIF', 'CIFD'],
]) {
  test(name + ' restores supported basis and matching arithmetic', () => {
    const prefix = '?dest=' + dest + '&' + basisQuery;
    const restored = fresh(prefix + basis);
    const expected = fresh(prefix + '&db=' + expectedDb + '&tb=' + expectedTb);
    restored.app.calc();
    expected.app.calc();
    assertBasis(restored.app, expectedDb, expectedTb);
    for (const field of ['duty', 'tax', 'ddp', 'per']) {
      assert.equal(restored.app.result()[field], expected.app.result()[field], field);
    }
  });
}

for (const [name, overrides] of [
  ['older saved quote without basis keys', {}],
  ['saved quote with invalid keys', {b: 'unknown', tb: 'CIF'}],
  ['saved quote with empty keys', {b: '', tb: ''}],
]) {
  test(name + ' uses current destination defaults', () => {
    const saved = {d: 'PR', p: 'pvc-panel', u: '0', r: false, ...fixture, ...overrides};
    const restored = fresh('', saved);
    restored.app.calc();
    assertBasis(restored.app, 'FOB', 'FOB');
    assert.equal(restored.app.result().duty, 120);
    assert.equal(restored.app.result().tax, 96);
    assert.equal(restored.app.result().per.toFixed(2), '18.77');
  });
}

// Reset is a new estimate, not the historical sample used only for sparse links.
// Test the actual reset click listener and then reopen the copied query.
for (const [dest, rate] of [['PR', '10.5'], ['DO', '18'], ['XX', '0']]) {
  test(dest + ' reset clears quote inputs while retaining destination and product', () => {
    const sender = fresh('?dest=' + dest + '&prod=pvc-panel&db=FOB&tb=FOB');
    for (const [id, value] of Object.entries(allInputs)) sender.$('#' + id).value = value;
    sender.$('#cResell').checked = true;
    sender.app.calc();
    sender.app.reset();
    const link = new URL(sender.app.shareURL());
    assert.equal(link.searchParams.get('dest'), dest);
    assert.equal(link.searchParams.get('prod'), 'pvc-panel');
    assert.equal(link.searchParams.get('resell'), '0');
    const recipient = fresh(link.search);
    recipient.app.calc();
    for (const [key, id] of Object.entries(mappedInputs)) {
      const expected = id === 'cConts' ? '1' : id === 'cTax' ? rate : '';
      assert.equal(String(sender.$('#' + id).value), expected, id);
      assert.equal(link.searchParams.get(key), expected, key);
      assert.equal(String(recipient.$('#' + id).value), expected, id + ' reopened');
    }
    assert.equal(sender.app.result().goods, 0);
    assert.equal(recipient.app.result().goods, 0);
  });
}
