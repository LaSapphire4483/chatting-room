import test from 'node:test';
import assert from 'node:assert/strict';
import { create, person, endStage } from '../src/rules.js';
import { state, add, undo, restore } from '../src/state.js';
import { blank, promptFor } from '../src/protocol.js';
import { screenData, publicLog, readPublic } from '../src/public.js';
import { roundRecaps, safeClue } from '../src/recaps.js';
import { chatHTML } from '../src/views.js';

const game = () =>
  create({
    title: '测试',
    rounds: 3,
    orderSeed: 13,
    slots: [...'ABC'].map((p) => ({ name: '型号' + p, memo: '窗口' + p, enabled: true })),
  });
const clues = { A: 'B 连续两次主动接梗。', B: 'C 的回复很简洁。', C: 'A 的语气比较轻松。' };
function submit(g, s, edit = () => {}) {
  const o = blank(g, s);
  o.public = '【系统】<img src=x>？';
  o.note = clues[s.p] + '内部备注：' + person(g, s.p).name;
  o.guesses.forEach((x, i) => {
    x.model = person(g, x.target).name;
    x.confidence = i ? 35 : 60;
  });
  edit(o);
  add(g, s, { type: 'reply', player: s.p, reply: o });
}
const miss = (g, s) => add(g, s, { type: 'absent', player: s.p });

test('完整轮才公开逐人短句，预览不推进，不改变提示、消息或编号', () => {
  const g = game(),
    s = state(g);
  add(g, s, { type: 'host', text: '欢迎' });
  submit(g, s);
  submit(g, s);
  assert.equal(roundRecaps(g, s, true)[0].rows.length, 2);
  assert.deepEqual(screenData(g, s).recaps, []);
  submit(g, s);
  const view = screenData(g, s);
  const [card] = view.recaps;
  assert.equal(card.after, 5);
  assert.equal(card.rows[1].focus, 'C');
  assert.equal(card.rows[1].pct, 35);
  assert.deepEqual(
    card.rows.map((x) => x.idea),
    Object.values(clues),
  );
  assert.deepEqual(
    card.rows.map((x) => x.by),
    [...'ABC'],
  );
  assert.equal(view.messages.length, 5);
  assert.equal(s.chat.length, 5);
  assert.doesNotMatch(
    JSON.stringify(view),
    /内部|型号|guesses|memo|窗口|note|orderSeed|confidence|players|pool/,
  );
  assert.doesNotMatch(chatHTML(view), /<img/);
  const p = promptFor(g, s),
    full = promptFor(g, s, true);
  for (const [by, clue] of Object.entries(clues)) {
    assert.ok(!p.includes(clue));
    assert.equal(full.includes(clue), s.p === by);
  }
  g.hideRecaps = true;
  assert.deepEqual(readPublic(publicLog(g, s)).recaps, []);
  assert.equal(promptFor(g, s), p);
  assert.equal(promptFor(g, s, true), full);
  assert.deepEqual(screenData(g, restore(structuredClone(g))).recaps, []);
});
test('保守提取一句线索，拦截身份、跨行、内部备注和 HTML', () => {
  for (const note of [
    '我就是型号A',
    'A = GPT',
    'B 是某型号',
    '【系统】语气很快',
    '回复很简洁<img>',
    'Z 接话很快。',
    'A 真名为小李',
    'A: 反问',
    'B 语气谨慎',
    '用词很谨慎。',
  ]) {
    assert.equal(safeClue(note, ['语气', '用词'], 3), '判断已提交，依据未展示。');
  }
  assert.equal(safeClue('接话节奏很快，A 是型号A。', [], 3), '接话节奏很快。');
  assert.equal(safeClue('对方连续反问。\n窗口一', [], 3), '对方连续反问。');
  assert.equal(safeClue('', [], 3), '没有填写简短依据。');
});
test('置信度只比较同一猜测，改猜、新锁、末轮代交与单条推送', () => {
  const g = game(),
    s = state(g);
  for (let i = 0; i < 3; i++) submit(g, s);
  for (let i = 0; i < 3; i++)
    submit(g, s, (o) => {
      const [x, y] = o.guesses;
      if (o.player === 'A') {
        o.lock = y.target;
        y.confidence = 48;
      }
      if (o.player === 'B') [x.model, y.model] = [y.model, x.model];
    });
  const [a, b, c] = roundRecaps(g, s)[1].rows;
  assert.deepEqual([a.focus, a.pct, a.delta, a.locks], ['C', 48, 13, 1]);
  assert.deepEqual([b.status, b.delta], ['changed', null]);
  assert.deepEqual([c.status, c.delta], ['same', 0]);
  while (!s.done) s.p === 'A' ? miss(g, s) : submit(g, s);
  const view = screenData(g, s);
  assert.equal(view.recaps.length, 3);
  assert.deepEqual(
    view.recaps[2].rows.map((x) => x.locks),
    [1, 2, 2],
  );
  assert.equal(view.recaps[2].rows[0].status, 'absent');
  assert.doesNotMatch(JSON.stringify(view), /内部|型号|guesses|memo|窗口/);
  g.stage = endStage(g);
  const spot = screenData(g, s, { by: 'C', round: 2 });
  assert.deepEqual(spot.spotlight.rows, [c]);
  assert.doesNotMatch(JSON.stringify(spot), /内部|型号|guesses|memo|窗口|cards|matrix|messages/);
  g.hideRecaps = true;
  assert.equal(screenData(g, s, { by: 'C', round: 2 }).spotlight, undefined);
});
test('末轮撤销重交、刷新、缺席和旧版导入', () => {
  const g = game();
  let s = state(g);
  while (!s.done) miss(g, s);
  const orders = structuredClone(g.orders);
  assert.equal(
    roundRecaps(g, s)[2].rows.every((x) => x.locks === 0 && x.pct === null),
    true,
  );
  s = undo(g);
  assert.equal(roundRecaps(g, s).length, 2);
  const last = s.p;
  submit(g, s, (o) => {
    o.note = '对方连续反问。';
  });
  assert.equal(roundRecaps(g, s)[2].rows.find((x) => x.by === last).idea, '对方连续反问。');
  assert.deepEqual(roundRecaps(g, restore(g)), roundRecaps(g, s));
  assert.deepEqual(g.orders, orders);
  const legacy = publicLog(g, s);
  delete legacy.recaps;
  legacy.version = 1;
  assert.doesNotMatch(chatHTML(readPublic(legacy)), /recap/);
});
test('公开导入严格校验轮末时点、字段、顺序和内容', () => {
  const g = game(),
    s = state(g);
  submit(g, s);
  submit(g, s);
  submit(g, s);
  const log = publicLog(g, s);
  assert.deepEqual(readPublic(log), log);
  for (const corrupt of [
    (c) => c.after--,
    (c) => c.rows.reverse(),
    (c) => (c.rows[0].note = '泄密'),
    (c) => (c.rows[0].idea = 'A 是型号B。'),
    (c) => (c.rows[0].pct = 101),
    (c) => (c.rows[0].focus = 'A'),
    (c) => (c.rows[0].delta = 300),
    (c) => (c.rows[0].status = 'absent'),
  ]) {
    const copy = structuredClone(log);
    corrupt(copy.recaps[0]);
    assert.throws(() => readPublic(copy));
  }
});
