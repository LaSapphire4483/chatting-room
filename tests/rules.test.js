import test from 'node:test';
import assert from 'node:assert/strict';
import { create, letters, person, price, settle, alphabet, endStage } from '../src/rules.js';
import { add, state, restore, undo } from '../src/state.js';
import { blank, promptFor, parseReply, parseJSON } from '../src/protocol.js';
import { publicLog, readPublic, screenData, scoreCSV } from '../src/public.js';
const slots = Array.from(alphabet, (x, i) => ({ name: '型号' + x, enabled: true, memo: 'memo' + i }));
const make = (n = 6, rounds = 10) => create({ title: '测试', slots: slots.slice(0, n), rounds });
const duel = () =>
  create({ title: '对决', duel: true, slots: slots.slice(0, 2), extras: ['c', 'd', 'e', 'f'] });
function reply(g, s, lock = null) {
  const o = blank(g, s);
  o.public = '发言' + s.turn;
  o.note = '秘密' + s.p;
  o.lock = lock;
  o.guesses.forEach((x) => (x.model = person(g, x.target).name));
  return o;
}
const send = (g, s, o = reply(g, s)) => add(g, s, { type: 'reply', player: s.p, reply: o });
const miss = (g, s) => add(g, s, { type: 'absent', player: s.p });
test('隔位启用，独立快照，60 次增量与隐私', () => {
  const seats = slots
    .slice(0, 12)
    .map((x, i) => ({ ...x, enabled: i % 2 === 0, name: i % 2 ? '备用秘密' + i : x.name }));
  const g = create({ title: '六人', slots: seats }),
    s = state(g);
  assert.equal(s.ls.join(''), 'ABCDEF');
  seats[0].name = '备用秘密';
  while (!s.done) {
    const t = promptFor(g, s, true);
    for (const p of s.ls) if (p !== s.p) assert(!t.includes('秘密' + p));
    assert.doesNotMatch(t, /memo|备用秘密/);
    send(g, s);
    assert.doesNotMatch(JSON.stringify(screenData(g, s)), /memo|秘密|型号/);
  }
  assert.equal(s.turn, 60);
  g.stage = endStage(g);
  assert.doesNotMatch(JSON.stringify(readPublic(publicLog(g, s))), /秘密|型号|memo/);
  assert.deepEqual(restore(structuredClone(g)), s);
});
test('容量、查重、顺序和七档边界', () => {
  for (const n of [3, 4, 12, 26])
    for (const r of [3, 8, 10, 30]) {
      const g = make(n, r);
      assert.equal(g.orders.length, r);
      g.orders.forEach((a) => assert.deepEqual(a.slice().sort(), letters(g)));
      assert.deepEqual(price(2, r), [10, -5]);
      assert.deepEqual(price(r, r), [4, -1]);
    }
  assert.deepEqual(
    Array.from({ length: 9 }, (_, i) => price(i + 2, 10)),
    [
      [10, -5],
      [10, -5],
      [9, -4],
      [8, -3],
      [7, -3],
      [7, -3],
      [6, -2],
      [5, -2],
      [4, -1],
    ],
  );
  for (const name of ['型​​号', ' 型号ａ ', '', 'a\nb'])
    assert.throws(() =>
      create({ title: '测试', slots: [...slots.slice(0, 3), { enabled: true, name }] }),
    );
});
test('CADB，增量、插话、重建、重放、撤销', () => {
  const g = make(4);
  delete g.orderSeed; // Hand-authored legacy schedule
  g.orders[0] = [...'CADB'];
  g.orders[1] = [...'ACBD'];
  const s = state(g);
  for (let i = 0; i < 4; i++) {
    const t = promptFor(g, s);
    assert.equal(t, promptFor(g, s));
    for (let j = 0; j < i; j++) assert(t.includes('发言' + j));
    send(g, s);
  }
  const t = promptFor(g, s);
  assert(!t.includes('发言1'));
  assert(t.includes('发言2') && t.includes('发言3'));
  const old = reply(g, s);
  add(g, s, { type: 'host', text: '插话' });
  assert.throws(() => send(g, s, old));
  const a = reply(g, s, 'B');
  send(g, s, a);
  assert.throws(() => send(g, s, a));
  const u = undo(g);
  assert.equal(u.p, 'A');
  assert(!u.locks.A.B);
  assert.throws(() => send(g, u, a));
  assert.deepEqual(restore(g), u);
});
test('协议严格校验及旧格式', () => {
  const g = make(4),
    s = state(g),
    o = reply(g, s);
  const parse = (x) => parseReply(g, s, JSON.stringify(x));
  o.public = '👩‍💻'.repeat(200);
  assert.equal(parseReply(g, s, '```json\n' + JSON.stringify(o) + '\n```').reply.public, o.public);
  for (const bad of [
    { public: o.public + 'a' },
    { public: '\u202e' },
    { public: '秘密判断：xx' },
    { extra: 'x' },
    { turnId: 'old' },
    { player: 'z' },
    { lock: o.guesses[0].target },
    { guesses: [] },
  ])
    assert.throws(() => parse({ ...o, ...bad }));
  for (const bad of [
    { confidence: 101 },
    { confidence: 2.2 },
    { model: 'unknown' },
    { model: o.guesses[1].model },
    { target: s.p },
    { target: o.guesses[1].target },
  ]) {
    const x = structuredClone(o);
    Object.assign(x.guesses[0], bad);
    assert.throws(() => parse(x));
  }
  assert.throws(() => parseJSON('{"a":1,"a":2}'));
  assert.throws(() => parseJSON('{}{}'));
  delete o.turnId;
  assert(parse(o).manual);
  delete o.public;
  assert(parseReply(g, s, '公开发言：hi\n秘密判断：' + JSON.stringify(o)).manual);
  assert.equal(s.turn, 0);
});
test('锁定不可修改、末轮缺席代交、未答、重算与损坏', () => {
  const g = make(3, 3),
    s = state(g);
  while (!s.done) {
    if (s.p === 'A') miss(g, s);
    else if (s.round === 1) send(g, s);
    else if (s.round === 2) send(g, s, reply(g, s, 'A'));
    else {
      const bad = reply(g, s);
      [bad.guesses[0].model, bad.guesses[1].model] = [bad.guesses[1].model, bad.guesses[0].model];
      assert.throws(() => send(g, s, bad));
      miss(g, s);
    }
  }
  assert.equal(s.locks.A.B.source, '未答');
  assert.equal(s.locks.B.C.source, '代交');
  const res = settle(g, s.locks);
  assert(res.rows.every((r) => !r.hide));
  assert.deepEqual(res, settle(g, restore(g).locks));
  for (const change of [
    (x) => x.orders[0].fill('A'),
    (x) => (x.events.at(-1).player = 'Q'),
    (x) => x.version++,
    (x) => (x.events.find((e) => e.reply).reply.lock = 'A'),
  ]) {
    const x = structuredClone(g);
    change(x);
    assert.throws(() => restore(x));
  }
});
function fixture(data) {
  const g = make(4);
  g.players.forEach((x, i) => (x.name = '甲乙丙丁'[i]));
  const locks = {};
  letters(g).forEach((p, i) => {
    locks[p] = {};
    letters(g)
      .filter((x) => x !== p)
      .forEach((target, j) => {
        const [model, r] = data[i].split(' ')[j].split('/');
        locks[p][target] = { target, model, round: Number(r || 10), confidence: 90 };
      });
  });
  return settle(g, locks);
}
test('四人固定算例、排名和各分项', () => {
  const r = fixture(['乙/2 丙/4 丁', '甲 丁 丙', '丁/2 乙 甲', '乙 甲 丙']);
  assert.deepEqual(
    r.rows.map((x) => [x.p, x.detect, x.hide, x.bonus, x.total]),
    [
      ['A', 23, 6, 7, 36],
      ['D', 2, 6, 0, 8],
      ['B', 2, 3, 0, 5],
      ['C', -2, 3, 0, 1],
    ],
  );
});
test('同轮早奖、全对、无人答对、千面和完美犯罪', () => {
  const all = fixture(['乙 丙 丁', '甲 丙 丁', '甲 乙 丁', '甲 乙 丙']);
  assert(all.rows.every((r) => r.rank === 1 && r.bonus === 4));
  assert.equal(all.titles[3][1].length, 6);
  const none = fixture(['丙 丁 乙', '丙 丁 甲', '丁 甲 乙', '乙 丙 甲']);
  assert(
    none.rows.every((r) => r.count === 0 && r.bonus >= 5 && !r.awards.some((a) => a[0] === '火眼金睛')),
  );
  const x = fixture(['乙 丙 丁', '丁 甲 丙', '丁 乙 甲', '乙 甲 丙']).rows.find((r) => r.p === 'A');
  assert.equal(x.bonus, 20);
});
test('双人候选池、不泄露早锁、单锁胜负、同轮组合与末轮', () => {
  assert.throws(() => create({ title: '测试', slots: slots.slice(0, 2), duel: true }));
  for (const a of [true, false, null])
    for (const b of [true, false, null]) {
      const g = duel(),
        s = state(g),
        first = s.p,
        second = g.orders[0][1];
      for (const hit of [a, b]) {
        const o = reply(g, s, hit === null ? null : s.ls.find((x) => x !== s.p));
        if (hit === false) o.guesses[0].model = 'c';
        if (s.turn === 0) {
          const other = structuredClone(s);
          send(g, s, o);
          assert(!s.done);
          other.p = s.p;
          other.position = 2;
          other.chat = s.chat;
          assert.equal(promptFor(g, s), promptFor(g, other));
        } else send(g, s, o);
      }
      if (a === null && b === null) {
        assert(!s.done);
        while (!s.done) miss(g, s);
      }
      const expected =
        a === b ? '平局' : '选手 ' + (a === true || b === false ? first : second) + ' 获胜';
      assert.equal(settle(g, s.locks).result, expected);
    }
  const g = duel(),
    s = state(g);
  while (!s.done) miss(g, s);
  assert.equal(settle(g, s.locks).result, '平局');
});
test('CSV 公式保护、公开回放校验以及翻牌边界', () => {
  const g = make(3, 3);
  g.pool[g.pool.indexOf(g.players[0].name)] = '=1+2';
  g.players[0].name = '=1+2';
  const s = state(g);
  while (!s.done) send(g, s);
  assert.throws(() => scoreCSV(g, s));
  for (let i = 1; i <= 4; i++) {
    g.stage = i;
    const frame = screenData(g, s);
    assert.equal(frame.cards.length, i - 1);
    assert(!frame.cells && !frame.rows);
  }
  g.stage = 5;
  assert(screenData(g, s).cells && !screenData(g, s).rows);
  g.stage = 6;
  assert(scoreCSV(g, s).includes("'=1+2"));
  const bad = publicLog(g, s);
  bad.messages[1].note = 'leak';
  assert.throws(() => readPublic(bad));
});
test('可复现抽签与旧格式分段校对', () => {
  const g = create({ title: '固定', slots: slots.slice(0, 3) }, (n) => n - 1);
  const s = state(g),
    o = reply(g, s);
  const raw =
    '【公开发言】你好\n【秘密判断】\n' +
    o.guesses.map((x) => x.target + '：' + x.model + ' 50%').join('\n') +
    '\n锁定：无\n理由：语气';
  const parsed = parseReply(g, s, raw);
  assert(parsed.manual);
  assert.equal(parsed.reply.public, '你好');
  assert.throws(() => parseReply(g, s, raw.replace('你好', 'note: 秘密')));
});
