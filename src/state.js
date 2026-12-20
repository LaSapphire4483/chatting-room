import { validTopics } from './topics.js';
import { jobNames, ambitions } from './office.js';
import {
  opening,
  makeOrders,
  makeCall,
  eliminated,
  publicNames,
  letters,
  person,
  check,
  clean,
  integer,
  validText,
  line,
  names,
  endStage,
} from './rules.js';
export function state(g) {
  const ls = letters(g),
    locks = Object.fromEntries(ls.map((p) => [p, {}])),
    last = {},
    read = {};
  const chat = [{ round: 1, by: '主持人', text: opening }];
  return {
    ls,
    locks,
    last,
    read,
    chat,
    calls: [],
    turn: 0,
    done: false,
    round: 1,
    position: 1,
    p: g.orders[0][0],
  };
}
export const turnId = (g, s) =>
  g.code +
  '-R' +
  String(s.round).padStart(2, '0') +
  '-T' +
  String(s.position).padStart(2, '0') +
  '-' +
  s.p +
  '-' +
  g.revision;
export const canLock = (g, s) => (g.duel || s.round > 1) && s.round < g.rounds;
export function exact(o, keys) {
  check(o && typeof o === 'object' && !Array.isArray(o), '需要一个 JSON 对象');
  const all = keys.split(' ');
  for (const k of Object.keys(o)) check(all.includes(k), '未知字段 ' + k);
  for (const k of all) check(Object.hasOwn(o, k), '缺少字段 ' + k);
}
export function guessTargets(s) {
  if (eliminated(s.calls, s.p)) return [];
  const known = publicNames(s.calls);
  return s.ls.filter((p) => p !== s.p && !known[p]);
}
export function validate(g, s, o) {
  exact(
    o,
    'turnId player public guesses lock note' +
      (g.office ? ' vote' : '') +
      (g.challenge && Object.hasOwn(o, 'expose') ? ' expose' : ''),
  );
  if (g.office) {
    check(['1', '2', '3'].includes(o.vote), '投票 vote 只能填字符串 1、2 或 3');
    check(
      !ambitions.some(([label, text]) => o.public.includes(label) || o.public.includes(text)) &&
        !/我的职位是|你的秘密目的|本轮争取方案|私卡内容/u.test(o.public),
      '公开发言疑似含私卡，请先校对',
    );
  }
  const eligible = guessTargets(s);
  if (g.challenge && Object.hasOwn(o, 'expose') && o.expose !== null) {
    check(eligible.includes(o.expose), '只能揭露尚未明牌的对手，出局后不能揭露');
    check(o.lock === null, '主动揭露和秘密锁定只能选一个');
  }
  check(o.player === s.p, '选手不符，请切回正确窗口');
  check(o.turnId === turnId(g, s), '编号过期或不符，请重新复制');
  check(validText(o.public, 200), '公开发言应为 1～200 字，不可含隐藏控制符');
  check(
    !/秘密判断|私下判断|秘密猜测|私有判断|(?:guesses|note|lock|expose|vote|turnId|confidence|私密|锁定|置信度|理由)\s*[：:]|["“](?:guesses|note|lock|expose|vote|turnId|confidence|public)["”]\s*[:：]|\{[\s\S]*[：:][\s\S]*\}/iu.test(
      o.public,
    ),
    '疑似含私密段或 JSON，请校正公开字段',
  );
  check(validText(o.note, 120, true), '理由最多 120 字，不可含隐藏控制符');
  check(Array.isArray(o.guesses), 'guesses 须为数组');
  const targets = new Set(),
    used = new Set();
  const guesses = o.guesses.map((x) => {
    exact(x, 'target model confidence');
    const { target, confidence } = x;
    check(eligible.includes(target), '目标无效、自猜、已明牌或已出局');
    check(!targets.has(target), target + ' 目标重复');
    targets.add(target);
    const model = typeof x.model === 'string' && g.pool.find((y) => clean(y) === clean(x.model));
    check(
      model && model !== person(g, s.p).name,
      target + (g.office ? ' 职位未知或选择了自己' : ' 型号未知或选择了自己'),
    );
    check(!used.has(model), target + (g.office ? ' 职位重复' : ' 型号重复'));
    used.add(model);
    check(integer(confidence, 0, 100), target + ' 置信度须为 0～100 整数');
    check(!s.locks[s.p][target] || s.locks[s.p][target].model === model, target + ' 已锁定，不可更改');
    return { target, model, confidence };
  });
  for (const p of eligible) check(targets.has(p), '漏猜选手 ' + p);
  if (o.lock !== null) {
    check(canLock(g, s), '本轮 lock 必须为 null');
    check(targets.has(o.lock) && !s.locks[s.p][o.lock], '锁定目标错误或已经锁定');
  }
  return { ...o, guesses };
}
// Only the event log is persisted. All progress, read offsets and locks derive from it.
export function apply(g, s, e) {
  check(!s.done, '比赛已结束');
  const { p, round, ls } = s;
  if (e.type === 'host') {
    exact(e, 'type text');
    check(validText(e.text, 200), '公告应为 1～200 字');
    s.chat.push({ round, by: '主持人', text: e.text });
    return;
  }
  check(e.type === 'reply' || e.type === 'absent');
  const absent = e.type === 'absent';
  exact(e, absent ? 'type player' : 'type player reply');
  check(e.player === p, '出场顺序有误');
  if (!absent) e.reply = validate(g, s, e.reply);
  const o = absent ? s.last[p] : e.reply;
  s.chat.push({ round, by: p, text: absent ? '本次缺席' : o.public, absent });
  if (!absent) {
    s.last[p] = o;
    s.read[p] = s.chat.length;
  }
  if (!absent && o.expose) s.calls.push(makeCall(g, s.calls, o, s.chat.length, round));
  for (const target of guessTargets(s)) {
    if (s.locks[p][target] || (!absent && o.expose === target)) continue;
    if (round === g.rounds || (!absent && o.lock === target)) {
      const guess = o?.guesses.find((x) => x.target === target);
      s.locks[p][target] = {
        target,
        model: guess?.model ?? null,
        confidence: guess?.confidence ?? null,
        round,
        source: absent ? (guess ? '代交' : '未答') : round === g.rounds ? '定稿' : '主动',
      };
    }
  }
  s.turn++;
  if (
    s.turn % ls.length === 0 &&
    (round === g.rounds || (g.duel && ls.some((x) => Object.keys(s.locks[x]).length)))
  ) {
    s.done = true;
    s.p = null;
    return;
  }
  s.round = Math.floor(s.turn / ls.length) + 1;
  s.position = (s.turn % ls.length) + 1;
  s.p = g.orders[s.round - 1][s.position - 1];
}
export function add(g, s, e) {
  check(!g.paused && !g.aborted, '当前不可提交');
  check(g.events.length < 5000, '事件过多');
  apply(g, s, e);
  g.events.push(e);
  g.revision++;
}
export function replay(g) {
  const s = state(g);
  let previous = -1;
  for (const e of g.events) {
    const rev = e.type === 'reply' ? Number(e.reply.turnId.split('-').at(-1)) : previous + 1;
    check(integer(rev, previous + 1, g.revision - 1), '事件编号冲突');
    apply({ ...g, revision: rev }, s, e);
    previous = rev;
  }
  return s;
}
export function undo(g) {
  check(g.events.length && !g.aborted, '没有可撤销的记录');
  g.events.pop();
  g.revision++;
  g.stage = 0;
  return replay(g);
}
export function restore(g) {
  exact(
    g,
    'version kind rules id code title duel demo rounds players pool colors orders events revision paused aborted stage' +
      (Object.hasOwn(g, 'orderSeed') ? ' orderSeed' : '') +
      (Object.hasOwn(g, 'hideRecaps') ? ' hideRecaps' : '') +
      (Object.hasOwn(g, 'challenge') ? ' challenge' : '') +
      (Object.hasOwn(g, 'office') ? ' office' : '') +
      (Object.hasOwn(g, 'topics') ? ' topics' : ''),
  );
  check(g.version === 1 && g.kind === 'host' && g.rules === 'v1', '不兼容的存档版本');
  check(
    typeof g.id === 'string' &&
      /^[a-f0-9-]{36}$/.test(g.id) &&
      typeof g.code === 'string' &&
      /^[A-F0-9]{8}$/.test(g.code),
  );
  if (Object.hasOwn(g, 'challenge')) check((g.challenge === true || g.challenge === 2) && !g.duel);
  check([g.duel, g.demo, g.paused, g.aborted].every((b) => typeof b === 'boolean'));
  check(line(g.title, 60) && integer(g.rounds, 3, 30) && integer(g.revision, 0, 10000000));
  check(
    Array.isArray(g.players) &&
      Array.isArray(g.pool) &&
      Array.isArray(g.orders) &&
      Array.isArray(g.events) &&
      g.events.length <= 5000,
  );
  const ls = letters(g),
    n = g.players.length;
  check(g.duel ? n === 2 && integer(g.pool.length, 6, 100) : integer(n, 3, 26) && g.pool.length === n);
  names(g.pool);
  if (Object.hasOwn(g, 'topics'))
    check(!g.office && !g.duel && g.challenge === 2 && validTopics(g.topics, g.rounds), '同题排表无效');
  if (Object.hasOwn(g, 'office')) {
    exact(g.office, 'models goals');
    const { models, goals } = g.office;
    check(
      !g.duel &&
        g.challenge === 2 &&
        n === 6 &&
        g.rounds === 8 &&
        jobNames.every((j, i) => g.pool[i] === j),
    );
    check(Array.isArray(models) && names(models).length === 6);
    check(
      Array.isArray(goals) &&
        goals.length === 6 &&
        new Set(goals).size === 6 &&
        goals.every((x) => integer(x, 0, 5)),
    );
  }
  names(
    g.players.map((x) => {
      exact(x, 'name memo');
      check(g.pool.includes(x.name) && (x.memo === '' || line(x.memo, 160)));
      return x.name;
    }),
  );
  check(
    validColors(g.colors, n) &&
      g.orders.length === g.rounds &&
      g.orders.every(
        (a) =>
          Array.isArray(a) && a.length === n && new Set(a).size === n && a.every((p) => ls.includes(p)),
      ),
    '排表或头像无效',
  );
  if (Object.hasOwn(g, 'hideRecaps')) check(typeof g.hideRecaps === 'boolean');
  if (Object.hasOwn(g, 'orderSeed')) {
    const expected = makeOrders(ls, g.rounds, g.orderSeed);
    check(
      expected.every((row, i) => row.join('') === g.orders[i].join('')),
      '排表与种子不符',
    );
  }
  const s = replay(g);
  check(integer(g.stage, 0, s.done ? endStage(g) : 0) && !(s.done && (g.paused || g.aborted)));
  return s;
}
export const validColors = (a, n) =>
  Array.isArray(a) && a.length === n && new Set(a).size === n && a.every((x) => integer(x, 0, 25));
