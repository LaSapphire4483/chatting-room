import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkCreate as createWithVersion,
  mkFrame,
  mkPrompt,
  mkTemplate,
  mkSubmit,
  mkUndo,
  mkReplay,
  mkRestore,
  mkMove,
  mkTrade,
  mkCapacity,
  mkWallet,
  mkInitial,
  mkBot,
  mkReportText,
} from '../src/market.js';

const mkCreate = (roster, rounds, talk, demo, seed, version = 2) =>
  createWithVersion(roster, rounds, talk, demo, seed, version);
const seed = '0'.repeat(64),
  seats = ['甲', '乙'];
const submit = (s, text = '观察', orders = []) =>
  mkSubmit(s, { ...mkTemplate(s), public: text, ...(s.phase === 'trade' ? { orders } : {}) });
const mt = (qty) => ({ code: 'MT', qty });

test('AMX2 commitment binds all settings, legacy saves retain their economics', async () => {
  const s = await mkCreate(seats, 12, true, false, seed);
  const old = await mkCreate(seats, 12, true, false, seed, 1);
  assert.equal(
    s.g.commit,
    createHash('sha256')
      .update(JSON.stringify(['AMX2', 12, seats, true, false, [40, 50, 75], seed]))
      .digest('hex'),
  );
  assert.notEqual(s.g.commit, old.g.commit);
  for (const patch of [
    { version: 1 },
    { rounds: 10 },
    { talk: false },
    { demo: true },
    { names: ['乙', '甲'] },
    { seed: 'a'.repeat(64) },
    { fee: 0 },
  ])
    await assert.rejects(mkRestore({ ...s.g, ...patch }));
  for (const game of [s, old]) {
    submit(game);
    submit(game);
  }
  assert.match(mkPrompt(old), /AMX1.*\n[\s\S]*0\.1%/);
  assert.doesNotMatch(mkPrompt(old), /调查单/);
  submit(old, '持有', [mt(20000)]);
  assert.throws(() => submit(s, '持有', [mt(20000)]), /50%/);
  const resumed = await mkRestore(old.g);
  submit(resumed);
  assert.equal(resumed.history[0].trades[0].fills[0].fee, 65000);
  while (resumed.phase !== 'end') submit(resumed);
  assert(!mkReplay(resumed).research);
  assert.deepEqual((await mkRestore(mkReplay(resumed))).history, resumed.history);
});

test('AMX2 additive industry carry, prior company fundamentals and delisted source', () => {
  const q = mkInitial();
  q[0].trend = 20;
  q[1].trend = -15;
  const calc = (demand) =>
    mkMove(q, 0, { credit: 1, metal: 1, contract: 0, operation: 0, uncovered: 0, demand });
  assert.equal(calc([1, -1]).next.trend, 9);
  assert.equal(calc([1, 1]).next.trend, 23);
  assert.equal(calc([-1, -1]).next.trend, -5);
  assert.equal(calc([1, 1]).factors.earnings - calc([-1, -1]).factors.earnings, 28 * 22);
  q[1].price = 0;
  assert.equal(calc([1, -1]).next.trend, 12);
  q[0].trend = 30;
  assert.equal(calc([1, 1]).next.trend, 30);
});

test('AMX2 exact cap, no forced sell, round-up fees, aggregate opening cash, T+1', () => {
  const q = mkInitial(),
    w = mkWallet();
  const run = (wallet, orders) => mkTrade(wallet, q, orders, 2);
  assert.equal(mkCapacity(w, q, 0), 15384);
  assert.equal(run(w, [mt(15384)]).shares[0], 15384);
  assert.throws(() => run(w, [mt(15385)]), /50%/);
  assert.equal(run(w, [{ code: 'SP', qty: 1 }]).fills[0].fee, 8);
  assert.throws(() => run(w, [mt(15384), { code: 'SP', qty: 27472 }]), /现金/);
  const over = { ...w, shares: [20000, 0, 0, 0, 0, 0], cash: 35000000 };
  assert.equal(mkCapacity(over, q, 0), 0);
  assert.deepEqual(run(over, []).shares, over.shares);
  assert.throws(() => run(over, [mt(1)]), /50%/);
  assert.equal(run(over, [mt(-10)]).shares[0], 19990);
  assert.throws(() => run(over, [mt(-20000), { code: 'SP', qty: 20000 }]), /现金/);
  assert.throws(() => run(over, [mt(-20001)]));
  assert.throws(() => run(over, [mt(-1), mt(1)]));
  assert.throws(() => run(over, [mt(-0.1)]));
});

test('AMX2 12 seats rotate across sectors and both channels, odds symmetric over 200 seeds', async () => {
  const labels = Array.from({ length: 12 }, (_, i) => '席' + i);
  const hits = labels.map(() => 0),
    counts = labels.map(() => Array(6).fill(0));
  let intact = 0,
    losses = 0;
  for (let k = 0; k < 200; k++) {
    const s = await mkCreate(labels, 12, false, false, k.toString(16).padStart(64, '0'));
    const topics = labels.map(() => new Set());
    for (const [r, { reports, facts }] of s.research.entries()) {
      const day = s.tape[r];
      assert.equal(reports.length, 12);
      const live = day.quotes.filter((x) => x.price).length;
      assert.equal(new Set(reports.map((h) => h.ref)).size, 12);
      assert.equal(new Set(reports.map((h) => [h.firm, h.channel].join('/'))).size, 2 * live);
      reports.forEach((h, i) => {
        assert(day.quotes[h.firm].price > 0);
        counts[i][h.firm]++;
        topics[i].add([h.firm, h.channel].join('/'));
        hits[i] += Number(h.direction === facts[h.firm][h.channel]);
      });
      for (const [i, m] of day.moves.entries()) {
        if (!m.factors?.bankrupt) continue;
        losses++;
        assert(day.news.some(([a]) => a === '偿付预警'));
        assert.equal(m.next.price, 0);
      }
    }
    if (s.tape.at(-1).quotes.every((q) => q.price)) {
      intact++;
      for (const coverage of topics) assert.equal(coverage.size, 12);
    }
  }
  assert(intact && losses);
  for (const i of labels.keys()) {
    assert(hits[i] > 0.7 * 2400 && hits[i] < 0.8 * 2400);
    assert(counts[i].every((x) => x > 290 && x < 510));
  }
  console.log('AMX2 200 markets: hits/2400 by seat', hits, 'liquidations', losses, 'full rings', intact);
});

test('AMX2 private survey boundary, same clue on retry or reload, verifiable only at end', async () => {
  const s = await mkCreate(seats, 12, true, false, seed);
  const swapped = await mkCreate([...seats].reverse(), 12, false, false, seed);
  assert.deepEqual(s.tape, swapped.tape);
  assert.deepEqual(s.research, swapped.research);
  const all = s.research.flatMap((x) => x.reports);
  while (s.phase !== 'end') {
    const { reports } = s.research[s.history.length];
    const mine = reports[s.pending.length];
    const text = mkPrompt(s);
    assert(text.includes(mkReportText(mine)));
    assert(!text.includes(seed));
    assert(all.every((h) => h === mine || !text.includes(h.ref)));
    const frame = JSON.stringify(mkFrame(s));
    assert(
      !frame.includes(seed) && !frame.includes('research') && all.every((h) => !frame.includes(h.ref)),
    );
    assert.throws(() => mkReplay(s));
    if (!s.pending.length) {
      assert.throws(() => submit(s, mkReportText(mine)));
      submit(s);
      mkUndo(s);
      assert(mkPrompt(s).includes(mkReportText(mine)));
      assert.equal(mkPrompt(await mkRestore(s.g)), mkPrompt(s));
    }
    submit(s, '关注企业订单。');
  }
  const file = mkReplay(s);
  assert.deepEqual(mkFrame(s).research, s.research);
  const loaded = await mkRestore(file);
  assert.deepEqual(mkFrame(loaded), mkFrame(s));
  assert(!mkFrame(loaded, 11).research);
  for (const edit of [
    (r) => (r.facts[0][0] *= -1),
    (r) => (r.reports[0].direction *= -1),
    (r) => r.reports.pop(),
  ]) {
    const bad = structuredClone(file);
    edit(bad.research[0]);
    await assert.rejects(mkRestore(bad));
  }
});

test('AMX2 fills and cash invariant to reversing seats and no effect on the tape', async () => {
  const a = await mkCreate(seats, 12, false, false, seed),
    b = await mkCreate([...seats].reverse(), 12, false, false, seed);
  for (let i = 0; i < 12; i++) {
    const day = a.tape[i];
    const trades = [[], [{ code: 'SP', qty: i % 2 ? -9876 : 9876 }]];
    const before = a.wallets[1];
    for (const orders of trades) submit(a, '合成', orders);
    for (const orders of trades.reverse()) submit(b, '合成', orders);
    assert.deepEqual(a.wallets, [...b.wallets].reverse());
    const fill = a.history[i].trades[1].fills[0];
    assert.equal(fill.price, day.quotes[4].price);
    assert.equal(before.cash - fill.qty * fill.price - fill.fee, a.wallets[1].cash);
    assert.equal(before.shares[4] + fill.qty, a.wallets[1].shares[4]);
  }
  assert.deepEqual(a.tape, b.tape);
  const demo = await mkCreate(['甲', '乙', '丙', '丁', '戊', '己'], 15, false, true, seed);
  while (demo.phase !== 'end') mkSubmit(demo, mkBot(demo));
  assert.equal(demo.history.length, 15);
});
