import test from 'node:test';
import assert from 'node:assert/strict';
import { create, person, price, settle, callHistory, callText } from '../src/rules.js';
import { add, state, restore, undo, validate } from '../src/state.js';
import { blank, promptFor } from '../src/protocol.js';
import { publicLog, readPublic, screenData } from '../src/public.js';
function match(rounds = 10) {
  const g = create({
    title: '明牌',
    rounds,
    orderSeed: 43,
    slots: [...'ABCDEFGH'].map((p) => ({ name: '型号' + p, enabled: true })),
  });
  return [g, state(g)];
}
function reply(g, s) {
  const o = blank(g, s);
  o.public = '我来试试。';
  o.note = '不能转发';
  o.guesses.forEach((x) => (x.model = person(g, x.target).name));
  return o;
}
function send(g, s, o) {
  add(g, s, { type: 'reply', player: s.p, reply: o });
}
function miss(g, s) {
  const o = reply(g, s),
    [a, b] = o.guesses;
  [a.model, b.model] = [b.model, a.model];
  o.expose = a.target;
  send(g, s, o);
}
test('主动揭露和私密锁定隔离，只有明牌者公开，撤销撤回结果', () => {
  const [g, s] = match();
  const p = s.p,
    first = reply(g, s),
    target = first.guesses[0].target;
  assert.throws(() => validate(g, s, { ...first, expose: p }));
  assert.throws(() => validate(g, s, { ...first, expose: target, lock: target }));
  add(g, s, { type: 'host', text: '揭露结果只取自已核对的提交。' });
  const o = reply(g, s);
  o.expose = target;
  send(g, s, o);
  const log = publicLog(g, s);
  assert.equal(log.calls[0].after, 3);
  assert.equal(log.calls[0].rank, 8);
  assert.equal(log.calls[0].name, person(g, target).name);
  assert.doesNotMatch(JSON.stringify(log), /guesses|不能转发|confidence|orderSeed/);
  assert.ok(!JSON.stringify(log).includes(person(g, p).name));
  assert.deepEqual(readPublic(log), log);
  assert.throws(() => validate(g, s, { ...reply(g, s), expose: target }));
  for (const change of [
    { rank: 7 },
    { cost: -1 },
    { after: 2 },
    { hit: false },
    { memo: '秘密' },
    { name: '' },
  ]) {
    const changed = structuredClone(log);
    Object.assign(changed.calls[0], change);
    assert.throws(() => readPublic(changed));
  }
  assert.deepEqual(restore(structuredClone(g)), s);
  const fresh = undo(g);
  assert.equal(fresh.p, p);
  assert.equal(screenData(g, fresh).calls, undefined);
  assert.doesNotMatch(promptFor(g, fresh), /已公开的揭露结果/);
});
test('七档扣分与首轮，首次失误仍可被揭露，第二次即时出局', () => {
  for (let round = 1; round <= 10; round++) {
    const [g, s] = match();
    while (s.round < round) send(g, s, reply(g, s));
    const p = s.p;
    miss(g, s);
    assert.equal(s.calls[0].cost, round === 1 ? -5 : price(round, 10)[1]);
    assert.equal(s.calls[0].shown, undefined);
    assert.equal(publicLog(g, s).warnings, undefined);
    assert.equal(publicLog(g, s).calls, undefined);
    assert.equal(s.calls[0].rank, null);
    assert.ok(blank(g, s).guesses.some((x) => x.target === p));
    validate(g, s, { ...reply(g, s), expose: p });
    while (!s.done) {
      if (s.p === p && s.calls.length === 1) miss(g, s);
      else {
        if (s.p === p) {
          assert.deepEqual(blank(g, s).guesses, []);
          assert.throws(() => validate(g, s, { ...reply(g, s), expose: s.ls.find((x) => x !== p) }));
        }
        send(g, s, reply(g, s));
      }
    }
    assert.deepEqual(s.calls, callHistory(g));
    assert.deepEqual(s, restore(g));
    const row = settle(g, s.locks).rows.find((x) => x.p === p);
    assert.equal(
      row.penalty,
      s.calls.reduce((v, x) => v + x.cost, 0),
    );
    assert.equal(row.total, row.detect + row.hide + row.bonus + row.penalty);
    assert.equal(row.fixed, round === 10 ? null : 8);
    assert.equal(readPublic(publicLog(g, s)).recaps.length, 10);
  }
});
test('所有对手出局后仍完成所有轮次，旧局和双人禁用主动揭露', () => {
  const [g, s] = match();
  const winner = s.p;
  while (!s.done) {
    const o = reply(g, s);
    if (s.p === winner && o.guesses.length) o.expose = o.guesses[0].target;
    send(g, s, o);
  }
  assert.equal(s.turn, 80);
  assert.deepEqual(
    s.calls.map((x) => x.rank),
    [8, 7, 6, 5, 4, 3, 2],
  );
  const rows = settle(g, s.locks).rows;
  assert.equal(rows[0].p, winner);
  assert.deepEqual(
    rows.map((x) => x.rank),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );
  assert.equal(
    readPublic(publicLog(g, s))
      .recaps.at(-1)
      .rows.every((x) => x.status === 'chat'),
    true,
  );
  const [old] = match();
  delete old.challenge;
  const duel = create({
    title: '对决',
    duel: true,
    slots: old.players.slice(0, 2).map((x) => ({ ...x, enabled: true })),
    extras: ['一', '二', '三', '四'],
  });
  for (const game of [old, duel]) {
    const st = state(game),
      o = reply(game, st);
    assert.ok(!Object.hasOwn(o, 'expose'));
    assert.throws(() => validate(game, st, { ...o, expose: o.guesses[0].target }));
    send(game, st, o);
    assert.deepEqual(restore(game), st);
  }
});

test('所有轮次猜中按正确档加分，末轮不给同一目标再次定稿', () => {
  for (const rounds of [3, 10, 30]) {
    for (let r = 1; r <= rounds; r++) {
      const [g, s] = match(rounds);
      while (s.round < r) add(g, s, { type: 'absent', player: s.p });
      const p = s.p,
        o = reply(g, s);
      o.expose = o.guesses[0].target;
      const points = price(Math.max(2, r), rounds)[0];
      send(g, s, o);
      const result = readPublic(publicLog(g, s)).calls[0];
      assert.equal(result.cost, points);
      const expected = `选手 ${p} 成功揭露了选手 ${o.expose} 的身份，他是 ${person(g, o.expose).name}。选手 ${p} 加 ${points} 分。`;
      assert.equal(callText(result), expected);
      assert.equal(callText(s.calls[0]), expected);
      if (!s.done) assert.ok(promptFor(g, s, true).includes(expected));
      assert.equal(s.locks[p][o.expose], undefined);
      while (!s.done) add(g, s, { type: 'absent', player: s.p });
      const row = settle(g, s.locks).rows.find((x) => x.p === p);
      assert.equal(row.reward, points);
      assert.equal(row.penalty, 0);
      assert.equal(row.total, row.detect + row.hide + row.bonus + points);
    }
  }
});
test('多人首次失误等到轮末，仅按字母提示，公告、隐藏小结、撤销和恢复', () => {
  const [g, s] = match();
  const [a, b] = g.orders[0];
  miss(g, s);
  add(g, s, { type: 'host', text: '继续。' });
  miss(g, s);
  while (s.turn < 7) send(g, s, reply(g, s));
  assert.equal(screenData(g, s).warnings, undefined);
  assert.equal(screenData(g, s).calls, undefined);
  assert.doesNotMatch(promptFor(g, s, true), /已公开的揭露结果|猜错了一次/);
  add(g, s, { type: 'absent', player: s.p });
  const log = readPublic(publicLog(g, s));
  assert.deepEqual(log.warnings, [
    { after: 10, by: a },
    { after: 10, by: b },
  ]);
  assert.deepEqual(log.calls, []);
  for (const row of log.recaps[0].rows.filter((x) => [a, b].includes(x.by))) {
    assert.equal(row.status, 'private');
    assert.equal(row.focus, null);
    assert.equal(row.pct, null);
  }
  for (const change of [
    (l) => (l.warnings[0].target = 'D'),
    (l) => l.warnings[0].after--,
    (l) => (l.warnings[1].by = a),
    (l) => (l.recaps[0].rows.find((x) => x.by === a).focus = 'D'),
  ]) {
    const copy = structuredClone(log);
    change(copy);
    assert.throws(() => readPublic(copy));
  }
  g.hideRecaps = true;
  const hidden = readPublic(publicLog(g, restore(g)));
  assert.deepEqual(hidden.warnings, log.warnings);
  assert.deepEqual(hidden.recaps, []);
  const u = undo(g);
  assert.equal(publicLog(g, u).warnings, undefined);
  send(g, u, reply(g, u));
  assert.deepEqual(publicLog(g, u).warnings, log.warnings);
});
test('第一次猜错后可在同轮被他人揭露，第二次猜错时立即出局且不公开猜测', () => {
  const [g, s] = match(3);
  const p = s.p;
  miss(g, s);
  const o = reply(g, s);
  o.expose = p;
  send(g, s, o);
  assert.equal(readPublic(publicLog(g, s)).calls[0].shown, p);
  while (s.round === 1) send(g, s, reply(g, s));
  assert.equal(readPublic(publicLog(g, s)).warnings[0].by, p);
  const [g2, u] = match(3);
  const q = g2.orders[1][0];
  while (u.round === 1) u.p === q ? miss(g2, u) : send(g2, u, reply(g2, u));
  assert.match(promptFor(g2, u), /已错 1 次/);
  miss(g2, u);
  const log = readPublic(publicLog(g2, u));
  assert.equal(u.position, 2);
  assert.equal(log.calls[0].rank, 8);
  assert.equal(log.calls[0].shown, q);
  assert.equal(log.calls[0].guess, undefined);
  assert.equal(log.calls[0].target, undefined);
  assert.deepEqual(restore(g2), u);
  const before = undo(g2);
  assert.equal(publicLog(g2, before).calls.length, 0);
  assert.equal(before.p, q);
});
test('旧明牌存档与 v3 公开回放沿用旧判定', () => {
  const [g, s] = match(3);
  g.challenge = true;
  const p = s.p;
  miss(g, s);
  assert.equal(s.calls[0].shown, p);
  const o = reply(g, s);
  o.expose = o.guesses[0].target;
  send(g, s, o);
  assert.equal(s.calls[1].cost, 0);
  assert.deepEqual(restore(g), s);
  assert.equal(readPublic(publicLog(g, s)).version, 3);
});
