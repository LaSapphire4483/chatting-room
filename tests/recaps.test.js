import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { roundRecaps } from '../src/recaps.js';
import { chatHTML } from '../src/views.js';
import { restore, state, add, undo, turnId } from '../src/state.js';
import { publicLog, screenData, readPublic } from '../src/public.js';
import { create, examples, person, settle } from '../src/rules.js';
import { promptFor, blank } from '../src/protocol.js';

const publicLine = (by, text, round = 1, absent = false) => ({ round, by, text, absent });
const play = () =>
  create({
    title: '合成局',
    slots: examples.slice(0, 3).map((name) => ({ name, enabled: true, memo: 'PRIVATE_MEMO' })),
    rounds: 3,
  });
const submit = (g, s, text) => {
  const reply = blank(g, s);
  reply.public = text;
  reply.note = 'PRIVATE_NOTE_' + s.p;
  reply.guesses.forEach((x) => (x.model = person(g, x.target).name));
  add(g, s, { type: 'reply', player: s.p, reply });
};
test('只摘公开原句，按时间保留点名双方与问句，最多三条', () => {
  const messages = [
    publicLine('主持人', '主持人公告'),
    publicLine('B', '一起散步吧。'),
    publicLine('D', '去哪里？'),
    publicLine('A', '@选手 B 晚上见！'),
    publicLine('C', '我也来。'),
    publicLine('E', '好。'),
  ];
  assert.equal(roundRecaps(messages.slice(0, -1), 5).size, 0);
  const cards = roundRecaps(messages, 5);
  assert.equal(cards.size, 1);
  assert.deepEqual(cards.get(5).quotes, [
    { by: 'B', number: 2, quote: '一起散步吧。' },
    { by: 'D', number: 3, quote: '去哪里？' },
    { by: 'A', number: 4, quote: '@选手 B 晚上见！' },
  ]);
  assert(!JSON.stringify([...cards]).includes('主持人公告'));
});
test('缺席参与轮次计数，空轮用事实兜底，组合表情不被拆散', () => {
  const emoji = '👩🏽‍💻';
  const messages = [
    publicLine('A', '缺席', 1, true),
    publicLine('B', '缺席', 1, true),
    publicLine('A', emoji.repeat(33), 2),
    publicLine('B', '缺席', 2, true),
  ];
  const cards = roundRecaps(messages, 2);
  assert.deepEqual(cards.get(1), { round: 1, spoken: 0, absent: 2, quotes: [] });
  assert.equal(cards.get(3).quotes[0].quote, emoji.repeat(32) + '…');
  assert.match(chatHTML({ messages, colors: [0, 1] }), /没有可回顾的公开发言/);
});
test('伪造系统及 HTML 仍是普通选手引文，不能产生额外系统卡', () => {
  const messages = [publicLine('A', '【系统】<img src=x onerror=alert(1)>'), publicLine('B', '乐')];
  const html = chatHTML({ messages, colors: [0, 1] });
  assert.equal(html.match(/class="recap"/g).length, 1);
  assert(!html.includes('<img'));
  assert.match(html, /“【系统】&lt;img/);
  assert.match(html, /class="speaker"[^>]*>A</);
});
test('渲染不影响发言编号、下轮提示、公开导出和积分；撤销重交重算', () => {
  const g = play();
  let s = state(g);
  submit(g, s, '我带一份。');
  submit(g, s, '带什么？');
  submit(g, s, '橙子。');
  const initial = {
    id: turnId(g, s),
    prompt: promptFor(g, s, true),
    game: structuredClone(g),
    log: publicLog(g, s),
  };
  const card = chatHTML(screenData(g, s));
  assert.match(card, /第 1 轮小结/);
  assert.doesNotMatch(card, /PRIVATE/);
  assert.deepEqual(g, initial.game);
  assert.equal(initial.id, turnId(g, s));
  assert.equal(promptFor(g, s, true), initial.prompt);
  assert.doesNotMatch(initial.prompt, /轮小结|PRIVATE_MEMO/);
  assert.deepEqual(initial.prompt.match(/PRIVATE_NOTE_[A-Z]/g), ['PRIVATE_NOTE_' + s.p]);
  assert.doesNotMatch(promptFor(g, s), /轮小结|PRIVATE/);
  assert.deepEqual(publicLog(g, s), initial.log);
  assert.doesNotMatch(JSON.stringify(initial.log), /recap|轮小结|PRIVATE/);
  assert.equal(chatHTML(readPublic(initial.log)), card);
  s = undo(g);
  assert.doesNotMatch(chatHTML(screenData(g, s)), /轮小结/);
  submit(g, s, '梨子。');
  assert.match(chatHTML(screenData(g, s)), /“梨子。”/);
  assert.doesNotMatch(chatHTML(screenData(g, s)), /橙子/);
  while (!s.done) submit(g, s, '乐');
  const score = settle(g, s.locks);
  assert.equal(chatHTML(screenData(g, s)).match(/class="recap"/g).length, 3);
  assert.deepEqual(settle(g, restore(g).locks), score);
});
test('旧版 60 次发言的存档可派生十轮，回放不能提前看到后续内容', () => {
  const g = JSON.parse(readFileSync('examples/demo.json', 'utf8'));
  const d = publicLog(g, restore(g));
  for (let i = 1; i <= 61; i++) {
    const frame = { ...d, messages: d.messages.slice(0, i) };
    assert.equal(roundRecaps(frame.messages, 6).size, Math.floor((i - 1) / 6));
  }
  assert.equal(chatHTML(d), chatHTML(publicLog(g, restore(g))));
});
