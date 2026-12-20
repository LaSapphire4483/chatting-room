import test from 'node:test';
import assert from 'node:assert/strict';
import { makeOrders, create, alphabet } from '../src/rules.js';
import { restore } from '../src/state.js';
test('3000 组三人种子和多种人数的洗牌、轮界和席位分布', () => {
  for (const n of [3, 4, 6, 12, 26]) {
    const ls = [...alphabet.slice(0, n)],
      samples = n === 3 ? 3000 : 250;
    const starts = Array(n).fill(0),
      sum = Array(n).fill(0),
      unique = new Set();
    for (let seed = 0; seed < samples; seed++) {
      const rows = makeOrders(ls, 30, seed);
      if (seed < 10) assert.deepEqual(makeOrders(ls, 30, seed), rows);
      unique.add(rows.map((x) => x.join('')).join(','));
      let prev;
      for (const row of rows) {
        assert.deepEqual(row.slice().sort(), ls);
        if (prev) {
          assert.notEqual(row[0], prev.at(-1));
          assert.notDeepEqual(row, prev);
          assert.notDeepEqual(row, prev.slice().reverse());
        }
        starts[ls.indexOf(row[0])]++;
        row.forEach((p, i) => (sum[ls.indexOf(p)] += i + 1));
        prev = row;
      }
    }
    assert.ok(unique.size > samples * 0.95);
    if (n === 3) {
      assert.ok(starts.every((x) => Math.abs(x / (samples * 30) - 1 / 3) < 0.01));
      assert.ok(sum.every((x) => Math.abs(x / (samples * 30) - 2) < 0.01));
    }
  }
});
test('双人保留两种轮界，旧档原排表不改写，新档校验种子', () => {
  const ls = [...'AB'];
  assert.deepEqual(
    makeOrders(ls, 3, 6).map((x) => x.join('')),
    ['AB', 'BA', 'BA'],
  );
  const g = create({
    title: '排表',
    rounds: 3,
    slots: [...'ABC'].map((name) => ({ name, enabled: true })),
    orderSeed: 123,
  });
  assert.deepEqual(g.orders, makeOrders([...'ABC'], 3, 123));
  g.orders = [[...'ABC'], [...'CBA'], [...'ABC']];
  assert.throws(() => restore(g));
  delete g.orderSeed;
  g.events.push({ type: 'absent', player: 'A' });
  g.revision = 1;
  const saved = structuredClone(g);
  assert.equal(restore(g).p, 'B');
  assert.deepEqual(g, saved);
});
