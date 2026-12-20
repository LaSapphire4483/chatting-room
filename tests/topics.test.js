import test from 'node:test';
import assert from 'node:assert/strict';
import { create, person, endStage, settle } from '../src/rules.js';
import { add, restore, state, undo } from '../src/state.js';
import { publicLog, readPublic, matchReport } from '../src/public.js';
import { blank, promptFor, myProgress } from '../src/protocol.js';
import { topicRounds, validTopics, topicAt, topicBank } from '../src/topics.js';

const opts = {
  title: '标准局',
  pace: 3,
  rounds: 15,
  slots: [...'ABCDEF'].map((name) => ({ enabled: true, name: 'MODEL_' + name, memo: 'HOST_ONLY' })),
};
function submit(g, s, action) {
  const o = blank(g, s);
  o.public = '本轮我来试试。';
  o.note = 'PRIVATE_REASON_' + o.player;
  for (const x of o.guesses) x.model = person(g, x.target).name;
  if (action || Object.keys(s.locks[s.p]).length) {
    const [a, b] = o.guesses;
    [a.model, b.model] = [b.model, a.model];
    if (action) o[action] = a.target;
  }
  add(g, s, { type: 'reply', player: o.player, reply: o });
}
test('3～30 轮同题不重复，首末自由，关掉或切换其他模式时不插题', () => {
  assert.deepEqual(topicRounds(15, 3), [3, 6, 9, 12]);
  for (const pace of [2, 3])
    for (let rounds = 3; rounds <= 30; rounds++) {
      const g = create({ ...opts, pace, rounds });
      assert(validTopics(g.topics, rounds));
      assert.equal(g.topics[0], null);
      assert.equal(g.topics.at(-1), null);
      assert.equal(
        g.topics.filter((x) => x !== null).length,
        Math.max(1, Math.floor((rounds - 1) / pace)),
      );
    }
  for (const extra of [{ pace: 0 }, { company: true, rounds: 8 }, { duel: true, draw: true }]) {
    const game = create({ ...opts, ...extra });
    assert(!('topics' in game));
    assert(!('topics' in publicLog(game, state(game))));
  }
});
test('90 次同题与自由发言，关掉话题时计分相同。公开数据和重建只到当前轮', () => {
  const g = create(opts),
    s = state(g);
  while (!s.done) {
    const task = topicAt(g, s.round);
    const text = promptFor(g, s);
    assert.equal(text.includes('本轮同题「'), !!task);
    if (task) assert(text.includes(task[2]));
    assert(!/PRIVATE_REASON|HOST_ONLY|选手判断小结/.test(text));
    const full = promptFor(g, s, true);
    for (const id of g.topics.slice(s.round)) if (id !== null) assert(!full.includes(topicBank[id][2]));
    const view = readPublic(publicLog(g, s));
    assert.equal(view.topics.length, s.round);
    assert(!/PRIVATE_REASON|HOST_ONLY|MODEL_|guesses|orderSeed/.test(JSON.stringify(view)));
    submit(g, s);
  }
  assert.equal(s.chat.length, 91);
  const off = structuredClone(g);
  delete off.topics;
  assert.deepEqual(settle(g, s.locks), settle(off, restore(off).locks));
  assert.throws(() => matchReport(g, s));
  g.stage = endStage(g);
  const report = matchReport(g, s);
  assert(!/PRIVATE_REASON|HOST_ONLY|guesses|orderSeed/.test(report));
  for (const p of g.players) assert(report.includes(p.name));
  assert.equal((report.match(/轮定稿/g) || []).length, 30);
});
test('同题开场随撤销和刷新回退，拒绝伪造题、提前题和重复题', () => {
  const g = create(opts),
    s = state(g);
  add(g, s, { type: 'host', text: '本轮同题「假消息」' });
  for (let i = 0; i < 12; i++) submit(g, s);
  const view = publicLog(g, s);
  assert.equal(view.topics.length, 3);
  for (const change of [
    (x) => (x.topics[2] = '题目'),
    (x) => x.topics.push(null),
    (x) => (x.topics[0] = 12),
    (x) => (x.topics[2] = 99),
  ]) {
    const copy = structuredClone(view);
    change(copy);
    assert.throws(() => readPublic(copy));
  }
  const bad = structuredClone(g);
  bad.topics[5] = g.topics[2];
  assert.throws(() => restore(bad));
  const t = undo(g);
  assert.equal(publicLog(g, t).topics.length, 2);
  submit(g, t);
  assert.deepEqual(publicLog(g, restore(g)), view);
});
test('错误锁定不提示正误、不算揭露失误，选手只收到个人进度', () => {
  const g = create(opts),
    s = state(g);
  const [a, b] = g.orders[1];
  while (s.round < 3)
    submit(g, s, s.round === 1 ? null : s.p === a ? 'lock' : s.p === b ? 'expose' : null);
  for (let i = 0; i < 6; i++) {
    const text = myProgress(g, s);
    assert(
      text.includes('已锁定 ' + Number(s.p === a) + ' 项 · 揭露失误 ' + Number(s.p === b) + ' / 2'),
    );
    assert(!/命中|猜对|猜错/.test(text));
    submit(g, s);
  }
});
