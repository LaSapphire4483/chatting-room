import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  mkCreate,
  mkFirms,
  mkFrame,
  mkMove,
  mkPrompt,
  mkReplay,
  mkRestore,
  mkSubmit,
  mkTemplate,
  mkUndo,
  mkBot,
  mkTrade,
  mkWallet,
  mkInitial,
} from '../src/market.js';

const labels = ['甲', '乙'];
const hex = (n) => n.toString(16).padStart(64, '0');
const draw = (seed, key, r) => createHash('sha256').update(['AMX3', seed, key, r].join('/')).digest();
const play = (s, line = '观察') => mkSubmit(s, { ...mkTemplate(s), public: line });
function both(map, key, status) {
  const flags = map.get(key) || new Set();
  flags.add(status);
  map.set(key, flags);
}

// Reconstruct the macro and company inputs independently of the wire.
function reconstruct(s, d) {
  const { seed } = s.g;
  const macro = draw(seed, 'macro', d.round),
    ops = draw(seed, 'operation', d.round);
  const credit = macro[2] % 4 ? d.forecast.rate : -d.forecast.rate;
  const metal = macro[3] % 4 ? d.forecast.ore : -d.forecast.ore;
  return d.moves.map((m, i) => ({
    credit,
    metal,
    demand: s.research[d.round - 1].facts[i],
    operation: (ops[i] % 13) - 6,
    contract: m.factors?.contract || 0,
    uncovered: m.factors?.audit ? -m.factors.audit / 55 : 0,
  }));
}
test('AMX3 mixed facts across 200 seeds: timing, evidence, price attribution, private coverage', async () => {
  const variants = new Map(),
    quantities = new Map();
  let conflicts = 0,
    errors = 0,
    stories = 0,
    cross = 0,
    matches = 0,
    forecastMisses = 0,
    trueButDown = 0;
  const hits = [0, 0];
  for (let k = 0; k < 200; k++) {
    const s = await mkCreate(labels, 12, true, false, hex(k));
    for (const d of s.tape) {
      const { news, checks, round } = d,
        n = news.length;
      const falseN = checks.filter((x) => !x.confirmed).length;
      assert(n >= 4 && n <= 6 && n === checks.length);
      assert(falseN >= 1 && falseN < n);
      both(quantities, n, falseN);
      stories += n;
      errors += falseN;
      assert.equal(new Set(news.map((x) => x.source)).size, n);
      assert.equal(d.bulletin[0][0], '市场预期');
      const inputs = reconstruct(s, d);
      if (d.forecast.rate !== inputs[0].credit) forecastMisses++;
      const seen = new Map();
      const reports = s.research[round - 1].reports;
      reports.forEach((h, i) => {
        assert(h);
        hits[i] += Number(h.direction === inputs[h.firm].demand[h.channel]);
      });
      checks.forEach((c, i) => {
        const story = news[i];
        assert.equal(story.id, 'R' + round + '-' + (i + 1));
        assert.deepEqual(Object.keys(story).sort(), ['claim', 'clue', 'id', 'source']);
        assert.equal(c.id, story.id);
        assert.equal(c.confirmed, c.reported === c.actual);
        assert(story.claim.includes(' ' + c.reported));
        assert(c.evidence.includes('为' + c.actual));
        const key = c.topic + '/' + c.firm;
        if (seen.has(key)) {
          const earlier = seen.get(key);
          assert.equal(c.actual, earlier.actual);
          assert.notEqual(c.reported, earlier.reported);
          assert.deepEqual(c.impact, earlier.impact);
          conflicts++;
        }
        seen.set(key, c);
        for (const key of [
          'index' + i,
          story.source,
          c.topic,
          story.claim.split('，')[0].split('：')[0],
          story.clue,
        ]) {
          both(variants, key, c.confirmed);
        }
        const { firm, topic, actual } = c;
        const input = inputs[firm ?? 0];
        if (topic === 'home' || topic === 'away') {
          const channel = topic === 'home' ? 0 : 1;
          assert.equal(Math.sign(actual - 100), input.demand[channel]);
          for (const h of reports)
            if (h.firm === firm && h.channel === channel) {
              cross++;
              matches += Number(h.direction === Math.sign(actual - 100));
            }
        } else if (topic === 'delivery') assert.equal(actual - 100, input.operation);
        else if (topic === 'credit') assert.equal(Math.sign(actual - 100), input.credit);
        else if (topic === 'metal') assert.equal(Math.sign(100 - actual), input.metal);
        else {
          assert.equal(topic, 'audit');
          assert.equal(actual, input.uncovered);
        }
        if (
          firm !== null &&
          c.confirmed &&
          actual > 100 &&
          d.moves[firm].next.price < d.quotes[firm].price
        )
          trueButDown++;
        const effects = [];
        for (const [j, f] of mkFirms.entries()) {
          if (!d.quotes[j].price || (firm !== null && j !== firm)) continue;
          const neutral = structuredClone(inputs[j]);
          if (topic === 'home' || topic === 'away') neutral.demand[topic === 'home' ? 0 : 1] = 0;
          else
            neutral[
              { credit: 'credit', metal: 'metal', audit: 'uncovered', delivery: 'operation' }[topic]
            ] = 0;
          const close = mkMove(d.quotes, j, inputs[j]).next.price;
          assert.equal(close, d.moves[j].next.price);
          effects.push([f.code, close - mkMove(d.quotes, j, neutral).next.price]);
        }
        assert.deepEqual(c.impact, effects);
      });
    }
  }
  for (const n of [4, 5, 6]) assert.equal(quantities.get(n).size, n - 1);
  for (const [key, values] of variants) assert.equal(values.size, 2, key);
  assert(conflicts && forecastMisses && trueButDown);
  assert(cross > 500 && matches > 0.65 * cross && matches < 0.85 * cross);
  assert(hits.every((x) => x >= 0.7 * 2400 && x <= 0.8 * 2400));
  console.log(
    'AMX3 2400 rounds',
    JSON.stringify({ stories, errors, conflicts, cross, matches, hits, forecastMisses, trueButDown }),
  );
});
test('AMX3 same public facts independent of roster, hidden checks never travel ahead of price', async () => {
  const s = await mkCreate(labels, 12, true, false, hex(5));
  for (const group of [
    ['单人'],
    [...labels].reverse(),
    Array.from({ length: 12 }, (_, i) => '席' + i),
  ]) {
    const other = await mkCreate(group, 12, false, false, hex(5));
    assert.deepEqual(s.tape, other.tape);
    assert.notEqual(s.g.commit, other.g.commit);
  }
  assert.notDeepEqual(s.tape, (await mkCreate(labels, 12, true, false, hex(6))).tape);
  const queues = s.research.flatMap((x) => x.reports);
  while (s.phase !== 'end') {
    const n = s.history.length,
      seat = s.pending.length,
      d = s.tape[n];
    const prompt = mkPrompt(s),
      frame = mkFrame(s);
    const personal = s.research[n].reports[seat];
    assert.equal(frame.history.length, n);
    assert.deepEqual(Object.keys(frame.open).sort(), [
      'bulletin',
      'forecast',
      'news',
      'quotes',
      'round',
    ]);
    assert.deepEqual(frame.open.news, d.news);
    assert(!frame.seed && !frame.research);
    assert(!prompt.includes(s.g.seed));
    assert(
      queues.every(
        (h) =>
          !JSON.stringify(frame).includes(h.ref) &&
          (personal === h || !prompt.includes('调查单 ' + h.ref)),
      ),
    );
    for (const future of s.tape.slice(n + 1)) assert(!prompt.includes('R' + future.round + '-'));
    if (n) assert(s.history.at(-1).checks.every((c) => prompt.includes(c.evidence)));
    assert.throws(() => mkReplay(s));
    play(s, 'R' + d.round + '-1 已证实？我还想再看看。');
  }
  const final = mkReplay(s);
  const replay = await mkRestore(final);
  for (let n = 0; n < 12; n++) {
    const frame = mkFrame(replay, n);
    assert(!frame.seed && !frame.research);
    assert.equal(frame.history.length, n);
    assert(!frame.open || n === 0);
  }
  assert.deepEqual(mkFrame(replay).history, s.history);
});
test('AMX3 commitment, withdrawal, restore, full audit and tamper rejection', async () => {
  const s = await mkCreate(labels, 3, true, false, hex(72));
  const binding = ['AMX3', 3, labels, true, false, [40, 50, 75, 4, 6], hex(72)];
  assert.equal(createHash('sha256').update(JSON.stringify(binding)).digest('hex'), s.g.commit);
  const before = mkFrame(s);
  play(s);
  mkUndo(s);
  assert.deepEqual(mkFrame(s), before);
  play(s);
  const restored = await mkRestore(s.g);
  assert.equal(mkPrompt(restored), mkPrompt(s));
  while (restored.phase !== 'end') mkSubmit(restored, mkBot(restored));
  const f = mkReplay(restored);
  assert.deepEqual((await mkRestore(f)).history, restored.history);
  for (const change of [
    (g) => (g.version = 2),
    (g) => (g.ledger[0].news[0].claim += '!'),
    (g) => (g.ledger[0].checks[0].confirmed = !g.ledger[0].checks[0].confirmed),
    (g) => (g.ledger[0].checks[0].evidence = '更改'),
    (g) => g.ledger[0].checks[0].impact[0][1]++,
    (g) => g.ledger[0].bulletin.pop(),
    (g) => (g.research[0].reports[0].direction *= -1),
  ]) {
    const bad = structuredClone(f);
    change(bad);
    await assert.rejects(mkRestore(bad));
  }
});
test('AMX3 retains cap, fee and T+1, accepts both old formats without a new wire', async () => {
  const w = mkWallet(),
    q = mkInitial(),
    stock = (qty) => ({ code: 'MT', qty });
  assert.equal(mkTrade(w, q, [stock(1)], 3).fills[0].fee, 13);
  assert.throws(() => mkTrade(w, q, [stock(15385)], 3), /50%/);
  assert.throws(
    () =>
      mkTrade(
        { ...w, shares: [30000, 0, 0, 0, 0, 0], cash: 2500000 },
        q,
        [stock(-30000), { code: 'SP', qty: 2000 }],
        3,
      ),
    /现金/,
  );
  for (const v of [1, 2]) {
    const s = await mkCreate(labels, 3, true, false, hex(17), v);
    assert(!mkPrompt(s).includes('待核报道'));
    while (s.phase !== 'end') play(s);
    assert.deepEqual(mkFrame(await mkRestore(mkReplay(s))), mkFrame(s));
  }
});
