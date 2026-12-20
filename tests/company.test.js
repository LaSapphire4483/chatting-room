import test from 'node:test';
import assert from 'node:assert/strict';
import { create, person, settle, endStage } from '../src/rules.js';
import { state, add, undo, restore, validate } from '../src/state.js';
import { publicLog, readPublic, screenData } from '../src/public.js';
import { blank, promptFor } from '../src/protocol.js';
import {
  officeCast,
  jobNames,
  ambitions,
  assignment,
  officePolls,
  officeTimeline,
  officeScene,
  officeAwards,
  ending,
} from '../src/office.js';

const options = {
  title: '公司',
  company: true,
  slots: officeCast.map((name) => ({ enabled: true, name, memo: 'PRIVATE_MEMO' })),
};
function setup() {
  const g = create(options);
  return [g, state(g)];
}
function reply(g, s, vote = '1') {
  const o = blank(g, s);
  o.public = '需要先查账。';
  o.note = 'PRIVATE_NOTE';
  o.vote = vote;
  for (const x of o.guesses) x.model = person(g, x.target).name;
  return o;
}
function send(g, s, o = reply(g, s)) {
  add(g, s, { type: 'reply', player: s.p, reply: o });
}
test('公司局固定席位和两套不同的卡，旧普通局仍然可读', () => {
  for (const x of [{ slots: options.slots.slice(1) }, { rounds: 7 }, { duel: true }])
    assert.throws(() => create({ ...options, ...x }));
  const [g, s] = setup();
  assert.equal(g.rounds, 8);
  assert.deepEqual(new Set(g.office.models), new Set(officeCast));
  assert.deepEqual(new Set(g.players.map((x) => x.name)), new Set(jobNames));
  assert.deepEqual(new Set(g.office.goals), new Set([0, 1, 2, 3, 4, 5]));
  for (const edit of [
    (x) => x.office.goals.fill(0),
    (x) => x.office.models.fill('X'),
    (x) => (x.office.goals[0] = 6),
    (x) => (x.office.extra = true),
  ]) {
    const clone = structuredClone(g);
    edit(clone);
    assert.throws(() => restore(clone));
  }
  const regular = create({ ...options, company: false });
  assert.equal(restore(regular).turn, 0);
  assert(!('vote' in blank(regular, state(regular))));
  assert.equal(s.turn, 0);
});
test('拒绝漏票、越界、私卡粘贴和填 AI 名，提示只交付本人卡', () => {
  const [g, s] = setup();
  for (let i = 0; i < 6; i++) {
    const o = reply(g, s);
    for (const vote of ['', null, undefined, 2, '4', ['1']])
      assert.throws(() => validate(g, s, { ...o, vote }));
    for (const text of ['vote: 3', '我的职位是财务主管', ambitions[0][0]])
      assert.throws(() => validate(g, s, { ...o, public: text }));
    const bad = structuredClone(o);
    bad.guesses[0].model = g.office.models[2];
    assert.throws(() => validate(g, s, bad));
    for (const full of [false, true]) {
      const text = promptFor(g, s, full);
      assert(!/PRIVATE_|轮开票 |选手判断小结/.test(text));
      assert(text.includes('你的职位是' + person(g, s.p).name));
      ambitions.forEach(([label], j) =>
        assert.equal(text.includes(label), j === g.office.goals[s.p.charCodeAt(0) - 65]),
      );
    }
    send(g, s, o);
  }
  assert(promptFor(g, s).includes('职责线索'));
});
test('轮末才开票，含公告、撤销、改票、全员弃权、回放白名单', () => {
  let [g, s] = setup();
  add(g, s, { type: 'host', text: '议案 08 假消息' });
  for (const v of '11223') send(g, s, reply(g, s, v));
  assert.deepEqual(publicLog(g, s).office.polls, []);
  send(g, s, reply(g, s, '3'));
  assert.equal(officeScene(officePolls(g)).cash, 9);
  s = undo(g);
  assert.equal(officeScene(officePolls(g)).cash, 6);
  send(g, s, reply(g, s, '2'));
  assert.equal(officeScene(officePolls(g)).cash, 5);
  for (let i = 0; i < 6; i++) add(g, s, { type: 'absent', player: s.p });
  const log = readPublic(publicLog(g, s));
  assert.deepEqual(
    log.office.polls.map((t) => t.after),
    [8, 14],
  );
  assert.equal(officeScene(log.office.polls).cash, 5);
  assert.deepEqual(restore(structuredClone(g)), s);
  assert(!/PRIVATE_|goals|guesses|players|memo|confidence|orderSeed/.test(JSON.stringify(log)));
  for (const edit of [
    (x) => (x.goals = []),
    (x) => x.polls[0].after--,
    (x) => x.polls.pop(),
    (x) => (x.polls[0].votes[0] = ''),
    (x) => (x.polls[1].votes[0] = '2'),
    (x) => (x.polls[0].note = 'x'),
  ]) {
    const clone = structuredClone(log);
    edit(clone.office);
    assert.throws(() => readPublic(clone));
  }
});
test('三路平票按轮次轮换，结局取决于票型及现金', () => {
  const polls = (pattern) => [...pattern].map((v) => ({ votes: Array(6).fill(v) }));
  assert.equal(
    officeTimeline(Array(3).fill({ votes: [...'112233'] }))
      .map((t) => t.winner)
      .join(''),
    '123',
  );
  assert.match(officeScene(polls('11111112')).text, /全员留任/);
  assert.match(officeScene(polls('33331232')).text, /清算/);
  assert.match(officeScene(polls('11111111')).text, /并购/);
  assert.match(ending(3, '3'), /轮值/);
  assert.match(ending(3, '2'), /市场主管/);
  assert.match(ending(4, '3'), /合伙人/);
});
test('八轮全部完成个人任务得 12 分，任务和职位揭晓分阶段展示', () => {
  const [g, s] = setup();
  while (!s.done) send(g, s, reply(g, s, assignment(g, 'A', s.round).pick));
  const mine = settle(g, s.locks).rows.find((x) => x.p === 'A');
  assert.equal(
    mine.awards.filter(([title]) => title.startsWith('第')).reduce((a, x) => a + x[1], 0),
    12,
  );
  assert.equal(mine.total, mine.detect + mine.hide + mine.bonus);
  assert.equal(officeAwards(g, 'A', 7).length, 0);
  assert.equal(officeAwards(g, 'A', 8).length, 1);
  for (let stage = 0; stage <= endStage(g); stage++) {
    g.stage = stage;
    const screen = screenData(g, s);
    assert.equal(screen.cards?.length || 0, Math.min(6, Math.max(0, stage - 1)));
    assert.equal(!!screen.motives, stage === endStage(g));
  }
  assert.equal(readPublic(publicLog(g, s)).office.polls.length, 8);
});
test('第一次揭露失误匿名、第二次即时出局，陪聊仍投票但不拿新任务分', () => {
  const [g, s] = setup(),
    p = s.p;
  while (!s.done) {
    const o = reply(g, s, assignment(g, p, s.round).pick);
    if (p === s.p && s.round <= 2) {
      const [a, b] = o.guesses;
      [a.model, b.model] = [b.model, a.model];
      o.expose = a.target;
    } else if (p === s.p) {
      assert.deepEqual(o.guesses, []);
      assert(promptFor(g, s).includes('不再获得任务分'));
    }
    send(g, s, o);
    const log = readPublic(publicLog(g, s));
    if (s.turn < 6) assert.deepEqual(log.warnings, []);
  }
  const log = publicLog(g, s);
  assert.deepEqual(log.warnings, [{ by: p, after: 7 }]);
  assert.equal(log.calls[0].rank, 6);
  assert.equal(log.calls[0].name, person(g, p).name);
  assert.equal(officeAwards(g, p, log.calls[0].after).length, 1);
  assert.equal(settle(g, s.locks).rows.at(-1).p, p);
});
