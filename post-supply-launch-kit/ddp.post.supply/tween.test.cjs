// Deterministic animation tests. Run: node --test tween.test.cjs
'use strict';

const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {test} = require('node:test');
const {runInNewContext} = require('node:vm');

const html = readFileSync(process.env.DDP_HTML || join(__dirname, 'index-body.html'), 'utf8');
const start = html.indexOf('function money(v)');
const end = html.indexOf('function destOf(', start);
assert.ok(start >= 0 && end > start, 'Number rendering source boundaries changed');

// Run the actual rendering functions with a controlled animation-frame clock.
function fresh(reduced = false) {
  const nodes = new Map();
  const callbacks = new Map();
  let now = 0;
  let sequence = 0;
  const $ = id => {
    if (!nodes.has(id)) nodes.set(id, {textContent: ''});
    return nodes.get(id);
  };
  const tween = runInNewContext(html.slice(start, end) + '\n tween;', {
    $, shown: {}, reduced, performance: {now: () => now},
    requestAnimationFrame: callback => {
      callbacks.set(++sequence, callback);
      return sequence;
    },
    cancelAnimationFrame: id => callbacks.delete(id),
  });
  return {
    tween,
    pending: () => callbacks.size,
    shown: id => $(id).textContent,
    tick: ms => {
      now += ms;
      for (const id of [...callbacks.keys()]) {
        const callback = callbacks.get(id);
        if (!callback) continue;
        callbacks.delete(id);
        callback(now);
      }
    },
  };
}

test('rapid quote edits keep only one animation frame pending per amount', () => {
  const app = fresh();
  app.tween('#oPer', 0, true);
  for (let price = 1; price <= 40; price++) app.tween('#oPer', price, true);
  assert.equal(app.pending(), 1);
  app.tick(250);
  assert.equal(app.shown('#oPer'), '$40.00');
  assert.equal(app.pending(), 0);
});

test('retargeting continues from the displayed amount instead of jumping', () => {
  const app = fresh();
  app.tween('#oPer', 0, true);
  app.tween('#oPer', 100, true);
  app.tick(50);
  const visible = app.shown('#oPer');
  assert.equal(visible, '$48.80');
  app.tween('#oPer', 200, true);
  app.tick(0);
  assert.equal(app.shown('#oPer'), visible);
  app.tick(250);
  assert.equal(app.shown('#oPer'), '$200.00');
});

test('unrelated changes with the same target do not restart or snap the animation', () => {
  const app = fresh();
  app.tween('#oTotal', 0);
  app.tween('#oTotal', 100);
  app.tick(50);
  const visible = app.shown('#oTotal');
  for (let i = 0; i < 20; i++) app.tween('#oTotal', 100);
  assert.equal(app.pending(), 1);
  assert.equal(app.shown('#oTotal'), visible);
  app.tick(200);
  assert.equal(app.shown('#oTotal'), '$100');
  assert.equal(app.pending(), 0);
});

test('returning to the currently displayed amount cancels the stale frame', () => {
  const app = fresh();
  app.tween('#oPer', 0, true);
  app.tween('#oPer', 100, true);
  app.tween('#oPer', 0, true);
  assert.equal(app.shown('#oPer'), '$0.00');
  assert.equal(app.pending(), 0);
  app.tick(250);
  assert.equal(app.shown('#oPer'), '$0.00');
});

test('different amounts animate independently and land on their exact totals', () => {
  const app = fresh();
  app.tween('#oPer', 10, true);
  app.tween('#oTotal', 1000);
  app.tween('#oPer', 18.77, true);
  app.tween('#oTotal', 3753.58);
  assert.equal(app.pending(), 2);
  app.tick(250);
  assert.equal(app.shown('#oPer'), '$18.77');
  assert.equal(app.shown('#oTotal'), '$3,754');
  assert.equal(app.pending(), 0);
});

test('reduced motion renders immediately and schedules no frames', () => {
  const app = fresh(true);
  app.tween('#oPer', 10, true);
  app.tween('#oPer', 18.77, true);
  app.tween('#oTotal', 3753.58);
  assert.equal(app.shown('#oPer'), '$18.77');
  assert.equal(app.shown('#oTotal'), '$3,754');
  assert.equal(app.pending(), 0);
});
