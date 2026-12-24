import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkBot,
  mkCash,
  mkClear,
  mkCreate as createWithVersion,
  mkFirms,
  mkFrame,
  mkInitial,
  mkMove,
  mkParse,
  mkPrompt,
  mkQuote,
  mkRank,
  mkReplay,
  mkRestore,
  mkSubmit,
  mkTape,
  mkTemplate,
  mkTrade,
  mkUndo,
  mkWallet,
} from '../src/market.js';

// Preserve the original cases as compatibility checks for imported AMX1 games.
const mkCreate = (roster, rounds, talk, demo, seed) =>
  createWithVersion(roster, rounds, talk, demo, seed, 1);
const seed = 'a'.repeat(64),
  roster = ['甲', '乙', '丙', '丁', '戊', '己'];
const launch = (talk = false) => mkCreate(roster, 12, talk, false, seed);
const submit = (s, orders = [], line = '观察') =>
  mkSubmit(s, { ...mkTemplate(s), public: line, ...(s.phase === 'trade' ? { orders } : {}) });
const mt = (qty) => ({ code: 'MT', qty });
test('AMX1 independent commitment, deterministic tape and streams', async () => {
  const a = await launch(),
    b = await launch(true),
    c = await mkCreate(roster, 12, false, false, 'b'.repeat(64));
  assert.equal(
    a.g.commit,
    createHash('sha256')
      .update(JSON.stringify(['AMX1', 12, roster, false, false, seed]))
      .digest('hex'),
  );
  assert.deepEqual(a.tape, b.tape);
  assert.notEqual(a.g.commit, b.g.commit);
  assert.notDeepEqual(a.tape, c.tape);
  assert.deepEqual(a.tape, await mkTape(seed, 12));
  for (let r = 0; r < 12; r++)
    assert.deepEqual(a.tape[r].forecast, (await mkTape(seed, 15))[r].forecast);
});
test('AMX1 rate, metal, supply link and actual vs forecast', () => {
  const quotes = mkInitial();
  const run = (j, credit, metal) =>
    mkMove(quotes, j, { credit, metal, operation: 0, contract: 0, uncovered: 0 });
  assert(run(5, 1, 1).next.price > run(5, -1, 1).next.price);
  assert(run(0, 1, 1).next.price > run(0, 1, -1).next.price);
  assert(run(1, 1, 1).next.price < run(1, 1, -1).next.price);
  quotes[2].gap = -12;
  assert.equal(run(1, 1, 1).factors.link, -150);
  quotes[2].gap = 11;
  assert.equal(run(1, 1, 1).factors.link, 150);
  quotes[0].expect = 50;
  const shock = mkMove(quotes, 0, { credit: 0, metal: 0, contract: 0, uncovered: 0, operation: 22 });
  assert.equal(shock.next.growth, 30);
  assert.equal(shock.factors.earnings, -440);
  assert.equal(shock.next.price, 3107);
});
test('AMX1 contracts resolve next close, cash warnings precede write-off, 200 seeds', async () => {
  let yes = 0,
    no = 0,
    audit = 0,
    delisted = 0;
  for (let k = 0; k < 200; k++) {
    const tape = await mkTape(k.toString(16).padStart(64, '0'), 12);
    for (const [r, d] of tape.entries()) {
      if (r % 2) {
        const earlier = tape[r - 1].news.find((x) => x[0] === '未核实');
        const verdict = d.result.find((x) => ['合同证实', '公司澄清'].includes(x[0]));
        assert(earlier && verdict && earlier[1].slice(0, 4) === verdict[1].slice(0, 4));
        if (verdict[0] === '合同证实') yes++;
        else no++;
      }
      d.moves.forEach(({ next, factors }, i) => {
        if (!d.quotes[i].price) {
          assert.equal(next.price, 0);
          return;
        }
        assert.equal(mkQuote(d.quotes[i].price, factors), next.price);
        if (factors.audit < 0) {
          audit++;
          assert(d.news.some(([a, b]) => a === '审计预告' && b.includes(mkFirms[i].name)));
        }
        if (factors.bankrupt) {
          delisted++;
          assert(d.quotes[i].stress >= 1 && next.debt >= 98 && next.flow < 0);
          assert(d.news.some(([a, b]) => a === '偿付预警' && b.includes(mkFirms[i].name)));
          const w = mkClear(mkWallet(), d, [{ code: mkFirms[i].code, qty: 5 }]);
          assert.equal(w.wallet.total, w.wallet.cash);
          assert.equal(w.wallet.shares[i], 0);
          assert.deepEqual(w.writeoffs, [[mkFirms[i].code, 5]]);
        }
      });
    }
  }
  assert(yes && no && delisted && audit);
});
test('AMX1 invalid quantities, short orders, fee and same-round cash restrictions', () => {
  const w = mkWallet(),
    q = mkInitial();
  for (const orders of [
    null,
    [mt(1.2)],
    [mt(0)],
    [mt(-1)],
    [mt('10')],
    [mt(1000001)],
    [mt(NaN)],
    [mt(1), mt(-1)],
    [mt(2), mt(3)],
    [{ code: 'BAD', qty: 1 }],
    [mt(30000), { code: 'SP', qty: 10000 }],
    [mt(30769)],
  ])
    assert.throws(() => mkTrade(w, q, orders));
  assert.equal(mkTrade(w, q, [mt(1)]).cash, mkCash - 3250 - 4);
  const small = { ...w, cash: 100, shares: [100, 0, 0, 0, 0, 0] };
  assert.throws(() => mkTrade(small, q, [mt(-100), { code: 'SP', qty: 1 }]));
  const dead = mkInitial();
  dead[0].price = 0;
  assert.throws(() => mkTrade(w, dead, [mt(1)]));
  assert.deepEqual(mkTrade(w, q, []), { cash: mkCash, shares: w.shares, fills: [] });
});
test('AMX1 sealed talk and orders, no future frames, undo, stale or duplicate tickets', async () => {
  const s = await launch(true),
    base = mkFrame(s);
  const first = { ...mkTemplate(s), public: '同轮讨论测试' };
  mkSubmit(s, first);
  assert(!JSON.stringify(mkFrame(s)).includes(first.public) && !mkPrompt(s).includes(first.public));
  assert.throws(() => mkSubmit(s, first));
  mkUndo(s);
  assert.throws(() => mkSubmit(s, first));
  for (let i = 0; i < 6; i++) submit(s, [], '讨论' + i);
  assert(mkPrompt(s).includes('讨论5'));
  assert.throws(() => mkUndo(s));
  const reply = { ...mkTemplate(s), public: '秘密订单标记', orders: [mt(999)] };
  assert.throws(() => mkParse(s, JSON.stringify(reply).replace('"orders":', '"orders":[],"orders":')));
  assert.throws(() => mkParse(s, JSON.stringify({ ...reply, extra: 1 })));
  mkSubmit(s, reply);
  assert.throws(() => mkSubmit(s, reply));
  assert.throws(() => mkReplay(s));
  const live = mkFrame(s);
  assert.deepEqual(live.open, base.open);
  assert.deepEqual(live.wallets, base.wallets);
  for (const v of [mkPrompt(s), JSON.stringify(live)]) {
    assert(
      !v.includes(reply.public) &&
        !v.includes(seed) &&
        !v.includes('"moves"') &&
        !v.includes('"pending"'),
    );
  }
  const restored = await mkRestore(s.g);
  assert.equal(mkPrompt(restored), mkPrompt(s));
  for (let i = 1; i < 6; i++) submit(restored);
  assert.equal(restored.history[0].trades[0].fills[0].qty, 999);
  assert(mkPrompt(restored).includes(reply.public));
  assert.throws(() => mkUndo(restored));
});
test('AMX1 common open, reversed seat order, conservation and ranking', async () => {
  const a = await launch(),
    b = await mkCreate([...roster].reverse(), 12, false, false, seed);
  while (a.phase !== 'end') {
    const r = a.history.length;
    const orders = roster.map((x, i) => [mt((i + 1) * (r % 2 ? -10 : 10))]);
    for (const row of orders) submit(a, row);
    for (const row of orders.reverse()) submit(b, row);
    assert.deepEqual(a.wallets, [...b.wallets].reverse());
    for (const [i, t] of a.history[r].trades.entries()) {
      const prior = r ? a.history[r - 1].trades[i].wallet : mkWallet(),
        fill = t.fills[0];
      assert.equal(fill.price, a.tape[r].quotes[0].price);
      assert.equal(t.wallet.cash + fill.qty * fill.price + fill.fee, prior.cash);
      assert.equal(t.wallet.shares[0], prior.shares[0] + fill.qty);
      assert.equal(t.wallet.total, t.wallet.cash + t.wallet.shares[0] * a.tape[r].moves[0].next.price);
    }
  }
  assert.deepEqual(
    mkRank([mkWallet(), mkWallet(), { ...mkWallet(), total: 0 }]).map((x) => x.rank),
    [1, 1, 3],
  );
});
test('AMX1 end disclosure, byte-stable restore and replay tamper checks', async () => {
  const s = await launch();
  while (s.phase !== 'end') mkSubmit(s, mkBot(s));
  const file = mkReplay(s),
    restored = await mkRestore(file);
  assert.deepEqual(mkFrame(restored), mkFrame(s));
  assert.equal(mkFrame(s).seed, seed);
  const past = mkFrame(restored, 4);
  assert(!past.seed && !past.open && past.history.length === 4);
  for (const change of [
    (x) => (x.seed = 'f'.repeat(64)),
    (x) => x.names.reverse(),
    (x) => x.events.pop(),
    (x) => (x.events[0].public = 'tampered'),
    (x) => x.ledger[0].trades[0].wallet.cash++,
    (x) => x.ledger[2].moves[2].next.price++,
  ]) {
    const copy = structuredClone(file);
    change(copy);
    await assert.rejects(() => mkRestore(copy));
  }
});
test('AMX1 short and full-size games support cash-only play and bounded reviews', async () => {
  for (const [count, rounds, talk] of [
    [2, 3, false],
    [12, 15, true],
  ]) {
    const seats = Array.from({ length: count }, (_, i) => '选手' + i);
    const s = await mkCreate(seats, rounds, talk, false, seed);
    for (let r = 0; r < rounds; r++) {
      if (talk) for (const seat of seats) submit(s, [], seat + '讨论');
      for (const seat of seats) submit(s, [], seat + '观望');
      const past = mkFrame(s, r + 1, true);
      assert.equal(past.open, undefined);
      assert.equal(past.history.length, r + 1);
      assert.deepEqual(past.chat, []);
      assert.equal(past.seed, r + 1 === rounds ? seed : undefined);
      assert.deepEqual(past.wallets, seats.map(mkWallet));
    }
    const restored = await mkRestore(JSON.parse(JSON.stringify(mkReplay(s))));
    assert.deepEqual(mkFrame(restored), mkFrame(s));
  }
  await assert.rejects(mkCreate(['A', 'a'], 12, false, false, seed));
  await assert.rejects(mkCreate(roster, 16, false, false, seed));
});
test('AMX1 single seat skips discussion and still settles, saves and verifies', async () => {
  await assert.rejects(mkCreate([], 3, false, false, seed));
  await assert.rejects(
    mkCreate(
      Array.from({ length: 13 }, (_, i) => '席' + i),
      3,
      false,
      false,
      seed,
    ),
  );
  const s = await mkCreate(['Qwen'], 3, true, false, seed);
  assert.equal(s.phase, 'trade');
  assert.equal(s.g.talk, false);
  assert.equal(s.g.commit, (await mkCreate(['Qwen'], 3, false, false, seed)).g.commit);
  submit(s, [mt(10)]);
  assert.equal(s.history.length, 1);
  const resumed = await mkRestore(s.g);
  assert.equal(mkPrompt(resumed), mkPrompt(s));
  submit(resumed, [mt(-10)]);
  submit(resumed);
  const replay = await mkRestore(mkReplay(resumed));
  assert.equal(replay.phase, 'end');
  assert.deepEqual(mkFrame(replay), mkFrame(resumed));
  assert.equal(mkRank(replay.wallets)[0].rank, 1);
});
