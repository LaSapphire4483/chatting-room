import { shuffledDeck, planTopics, validTopics } from './topics.js';
import { officeRules, officeAwards, jobNames } from './office.js';
export const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
export const opening = '欢迎各位来到聊天室，比赛正式开始，祝各位好运。';
export const examples = ['GPT Astra', 'Claude Opus', 'Gemini', 'DeepSeek', 'Qwen', 'GLM'];
export const check = (ok, msg = '存档结构错误') => {
  if (!ok) throw new Error(msg);
};
export const integer = (x, min, max) => Number.isInteger(x) && x >= min && x <= max;
export const clean = (s) => s.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
export const hidden = /[\p{Cc}\p{Cf}]/u;
export const line = (s, max = 100) =>
  typeof s === 'string' &&
  s.trim() !== '' &&
  s.length <= max &&
  !hidden.test(s) &&
  !/[\u2028\u2029]/u.test(s);
const segmenter = new Intl.Segmenter('zh', { granularity: 'grapheme' });
export function validText(s, max, empty = false) {
  if (
    typeof s !== 'string' ||
    (!empty && !s.trim()) ||
    s.length > max * 50 ||
    hidden.test(s.replace(/[\n\r\u200d]/g, ''))
  )
    return false;
  return [...segmenter.segment(s)].length <= max;
}
export function names(list) {
  const seen = new Set();
  return list.map((s, i) => {
    check(line(s), '第 ' + (i + 1) + ' 项名称无效，限 100 字且不可换行');
    check(!seen.has(clean(s)), '名称重复 · ' + s);
    seen.add(clean(s));
    return s.trim();
  });
}
export function random(n) {
  const buf = new Uint32Array(1),
    limit = 2 ** 32 - (2 ** 32 % n);
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return buf[0] % n;
}
export function shuffle(list, rng = random) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = rng(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// Private draw seed, separate from the identity, palette, pool and public game code.
// The seed is for reproducible scheduling only. A duel consumes one random bit per round.
export function makeOrders(ls, rounds, seed) {
  const n = ls.length;
  check(integer(seed, 0, 0xffffffff) && integer(rounds, 3, 30) && integer(n, 2, 26), '排表参数无效');
  if (n === 2)
    return Array.from({ length: rounds }, (_, i) => ((seed >>> i) & 1 ? [ls[1], ls[0]] : ls.slice()));
  // Mulberry32: bounded draws ensure that even an unlucky seed cannot hang a game.
  let value = seed;
  function draw(limit) {
    let t = (value = (value + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return Math.floor((((t ^ (t >>> 14)) >>> 0) / 4294967296) * limit);
  }
  const history = [],
    bias = {},
    starts = {},
    ends = {};
  for (const p of ls) bias[p] = starts[p] = ends[p] = 0;
  const position = (i) => (2 * i) / (n - 1) - 1;
  function remember(row) {
    history.push(row);
    starts[row[0]]++;
    ends[row.at(-1)]++;
    row.forEach((p, i) => (bias[p] += position(i)));
  }
  remember(shuffle(ls, draw));
  while (history.length < rounds) {
    const prev = history.at(-1),
      prevKey = prev.join(''),
      older = history.at(-2)?.join('');
    const options = new Map();
    // Swapping the first two seats always satisfies both constraints for n >= 3.
    // In particular, excluding the previous last speaker also excludes exact reversal.
    const fallback = prev.slice();
    [fallback[0], fallback[1]] = [fallback[1], fallback[0]];
    for (let k = 0; k < 20; k++) {
      const row = shuffle(ls, draw),
        key = row.join('');
      if (row[0] !== prev.at(-1) && key !== prevKey) options.set(key, row);
    }
    let best = fallback,
      min = Infinity;
    for (const [key, row] of options) {
      // The dot product favors compensating for cumulative early/late positions.
      // Random variation and a small repeat penalty keep that preference soft.
      const cost =
        row.reduce((v, p, i) => v + bias[p] * position(i), 0) +
        1.5 * starts[row[0]] +
        ends[row.at(-1)] +
        (key === older ? 3 : 0) +
        draw(8000) / 1000;
      if (cost < min) {
        best = row;
        min = cost;
      }
    }
    remember(best);
  }
  return history;
}
export const uid = () => crypto.randomUUID();
export const code = () => uid().slice(0, 8).toUpperCase();
export const letters = (g) => alphabet.slice(0, g.players.length).split('');
export const person = (g, p) => g.players[alphabet.indexOf(p)];
export function create(
  {
    slots,
    title,
    company = false,
    pace = 0,
    topicDeck,
    duel = false,
    rounds = company ? 8 : duel ? 6 : 10,
    extras = [],
    draw = false,
    demo = false,
    orderSeed,
  },
  rng = random,
) {
  check(line(title, 60), '请填写公开局名，限 60 字');
  const active = [],
    seen = new Map();
  slots.forEach(({ enabled, name, memo = '' }, i) => {
    if (!enabled) return;
    check(line(name), '席位 ' + (i + 1) + ' 缺少名称、含换行或超过 100 字');
    check(!seen.has(clean(name)), '席位 ' + (i + 1) + ' 与席位 ' + seen.get(clean(name)) + ' 名称重复');
    check(memo === '' || line(memo, 160), '席位 ' + (i + 1) + ' 备注无效');
    seen.set(clean(name), i + 1);
    active.push({ name: name.trim(), memo });
  });
  check(
    integer(active.length, duel ? 2 : 3, duel && !draw ? 2 : 26),
    duel ? '请指定两位选手，或选择随机抽取' : '标准群聊需要 3～26 人',
  );
  check(integer(rounds, 3, 30), '轮数应为 3～30 的整数');
  if (company) check(!duel && active.length === 6 && rounds === 8, '公司局需要恰好 6 位选手，固定 8 轮');
  const options = names([...active.map((x) => x.name), ...(duel ? extras : [])]);
  check(!duel || integer(options.length, 6, 100), '双人候选池需要 6～100 个不同型号');
  const players = shuffle(active, rng).slice(0, duel ? 2 : 26),
    ls = letters({ players });
  // Avoid a coincidental exact match with letter order or the input order.
  let pool = shuffle(options, rng);
  const clashes = () =>
    pool.every((s, i) => s === options[i]) || pool.every((s, i) => s === players[i]?.name);
  for (let attempt = 0; clashes() && attempt < 24; attempt++) pool = shuffle(options, rng);
  while (clashes()) pool.push(pool.shift());
  let office;
  if (company) {
    office = { models: players.map((x) => x.name), goals: shuffle([0, 1, 2, 3, 4, 5], rng) };
    pool = [...jobNames];
    shuffle(pool, rng).forEach((job, i) => {
      players[i] = { ...players[i], name: job };
    });
  }
  orderSeed ??= rng(2 ** 32);
  let topics;
  if (!duel && !company && pace) {
    check([2, 3].includes(pace), '未知话题节奏');
    topics = planTopics(rounds, pace, topicDeck ?? shuffledDeck((cards) => shuffle(cards, rng)));
    check(validTopics(topics, rounds), '话题排表错误');
  }
  return {
    version: 1,
    kind: 'host',
    ...(office ? { office } : {}),
    ...(topics ? { topics } : {}),
    ...(!duel ? { challenge: 2 } : {}),
    rules: 'v1',
    id: uid(),
    code: code(),
    title: title.trim(),
    duel,
    demo,
    rounds,
    players,
    pool,
    colors: [
      ...shuffle(
        Array.from({ length: 13 }, (_, i) => i),
        rng,
      ),
      ...shuffle(
        Array.from({ length: 13 }, (_, i) => i + 13),
        rng,
      ),
    ].slice(0, ls.length),
    orderSeed,
    orders: makeOrders(ls, rounds, orderSeed),
    events: [],
    revision: 0,
    paused: false,
    aborted: false,
    stage: 0,
  };
}
export function price(r, R) {
  const k = Math.floor((6 * (r - 2)) / (R - 2));
  return [
    [10, -5],
    [9, -4],
    [8, -3],
    [7, -3],
    [6, -2],
    [5, -2],
    [4, -1],
  ][k];
}
// challenge=true identifies the original rules in existing host backups.
// Version 2 keeps the first miss private until the whole round is complete.
export const challengePrice = (round, rounds) => price(Math.max(2, round), rounds);
export const isWarning = (c) => c.strikes === 1 && !c.shown;
export const hasWarning = (calls, p) => calls.some((c) => c.by === p && isWarning(c));
export function challengeHint(g, s) {
  const [win, loss] = challengePrice(s.round, g.rounds);
  if (g.challenge !== 2) return '猜错扣 ' + -loss + ' 分并明牌，累计两次出局。';
  return (
    '猜中 +' +
    win +
    ' 分，猜错扣 ' +
    -loss +
    ' 分。' +
    (hasWarning(s.calls, s.p)
      ? '已错 1 次，再错立即明牌出局。'
      : '首次猜错仅在轮末提示一次失误，身份保密。第二次猜错立即明牌出局。')
  );
}
export function makeCall(g, calls, reply, after, round) {
  const by = reply.player,
    target = reply.expose;
  const guess = reply.guesses.find((x) => x.target === target).model;
  const hit = guess === person(g, target).name;
  const shown = hit ? target : by;
  const strikes = hit ? 0 : calls.filter((c) => !c.hit && c.by === by).length + 1;
  const rank = hit || strikes === 2 ? g.players.length - calls.filter((c) => c.rank).length : null;
  const [win, loss] = challengePrice(round, g.rounds);
  const cost = hit ? (g.challenge === 2 ? win : 0) : loss;
  const result = { after, by, hit, strikes, rank, cost };
  if (g.challenge === 2 && strikes === 1) return result;
  const exposed = { ...result, shown, name: person(g, shown).name };
  if (g.challenge === 2 && !hit) return exposed;
  return { ...exposed, target, guess };
}
export function callHistory(g) {
  const calls = [];
  let turn = 0;
  for (const [i, e] of g.events.entries()) {
    if (e.type === 'host') continue;
    if (e.reply?.expose)
      calls.push(makeCall(g, calls, e.reply, i + 2, 1 + Math.floor(turn / g.players.length)));
    turn++;
  }
  return calls;
}
export const eliminated = (calls, p) => calls.some((c) => c.shown === p && c.rank !== null);
export const publicNames = (calls) =>
  Object.fromEntries(calls.filter((c) => c.shown).map((c) => [c.shown, c.name]));
export function callText(c) {
  if (isWarning(c)) return '选手 ' + c.by + ' 猜错了一次。';
  if (c.hit && c.cost > 0)
    return `选手 ${c.by} 成功揭露了选手 ${c.shown} 的身份，他是 ${c.name}。选手 ${c.by} 加 ${c.cost} 分。`;
  if (!c.target) return '选手 ' + c.by + ' 第二次猜错，立即出局。他是 ' + c.name + '。';
  return (
    '选手 ' +
    c.by +
    ' 揭露 ' +
    c.target +
    ' 为 ' +
    c.guess +
    ' · ' +
    (c.hit ? '猜中！' : '猜错，扣 ' + -c.cost + ' 分，累计 ' + c.strikes + ' 次。') +
    '选手 ' +
    c.shown +
    ' 明牌 · ' +
    c.name +
    (c.rank ? ' · 第 ' + c.rank + ' 名，出局后继续发言' : ' · 继续参赛')
  );
}
export function rules(g) {
  if (g.office || g.company) return officeRules + baseRules(g).replaceAll('型号', '职位');
  if (!g.duel && g.challenge === 2)
    return (
      (g.topics || g.pace ? '同题轮每人用正常发言作答，题目不单独计分，其余轮自由聊天。' : '') +
      '主持人话题中的型号名不代表系统确认。秘密锁定只在赛后公布正误，锁错不算揭露失误。出局后保留已有锁定，不再定稿未锁项。' +
      baseRules(g)
    );
  return baseRules(g);
}
function baseRules(g) {
  if (g.duel)
    return '候选池含两位真身，其余为干扰。第 1 轮起可正式锁定对手。本轮双方都发言后才判定。单方锁定猜对则胜，猜错则负。双方锁定一对一错则正确者胜，同对或同错平局。都未锁定则继续，末轮自动定稿。';
  const m = g.players.length - 1;
  return (
    (g.challenge === 2
      ? '每次发言可选择主动揭露一名未明牌对手，与秘密锁定二选一。猜中按当轮正确档加分，对手立即明牌出局。猜错按当轮错误档扣分。首轮按第 2 轮计分。首次猜错只在轮末提示一次失误，身份保密，仍可被揭露。第二次猜错立即明牌出局。出局按先后从末位倒排，继续聊天，无需再猜。明牌前已锁定的判断保留，之后不再给明牌目标计新分。'
      : g.challenge
        ? '每次发言可主动揭露一名未明牌的对手，或不揭露。猜中使对手明牌出局，出局顺序从最后一名倒排。猜错按当轮错误分扣分（首轮扣5），自己明牌，累计两次猜错出局。明牌不可再被揭露。出局继续公开聊天，无需再猜。主动揭露和秘密锁定二选一，揭露本身不额外加分。明牌前已锁定的分数保留，之后不再给明牌目标计新分。仍在场的选手按积分排名。'
        : '') +
    '每个型号对应一人。首轮不可锁，第 2 轮起每轮可锁一项，锁后不可改，最后一轮自动锁定剩余项。识别分（轮次 正确/错误）' +
    Array.from(
      { length: g.rounds - 1 },
      (_, i) => '第' + (i + 2) + '轮 +' + price(i + 2, g.rounds).join('/'),
    ).join('，') +
    '。每位对手猜错你 +3，未答按末轮错误计且不算隐藏。无人识破且都有答案 +5，全员识破 −3。全局最早正确轮（含末轮）答对者均得火眼金睛 +2。全猜对得全知者 +5，至少 ' +
    Math.max(2, Math.ceil(m / 2)) +
    ' 人把你猜成同一错误型号得千面者 +3，同时全知且无人识破得完美犯罪 +5。各奖励一次，可叠加。' +
    (g.challenge ? '未出局选手中，' : '') +
    '总分高者胜，同分比正确数、正确平均锁定轮更早、隐藏成功数，再同则并列。置信度不计分。'
  );
}
export const endStage = (g) => g.players.length + 3;
export function settle(g, locks) {
  const ls = letters(g),
    m = ls.length - 1;
  const cells = ls.flatMap((p) =>
    Object.values(locks[p]).map((x) => ({ ...x, from: p, hit: x.model === person(g, x.target).name })),
  );
  if (g.duel) {
    const winners = cells.map((x) => (x.hit ? x.from : x.target));
    return {
      cells,
      result:
        winners.length === 2 && winners[0] !== winners[1] ? '平局' : '选手 ' + winners[0] + ' 获胜',
    };
  }
  const calls = g.challenge ? callHistory(g) : [];
  const earliest = Math.min(...cells.filter((x) => x.hit).map((x) => x.round));
  const rows = ls.map((p) => {
    const mine = cells.filter((x) => x.from === p),
      correct = mine.filter((x) => x.hit);
    const incoming = cells.filter((x) => x.target === p),
      fooled = incoming.filter((x) => x.model && !x.hit);
    const count = correct.length,
      hides = fooled.length,
      awards = [];
    const detect = mine.reduce((s, x) => s + price(x.round, g.rounds)[x.hit ? 0 : 1], 0);
    const avg = count ? correct.reduce((s, x) => s + x.round, 0) / count : Infinity;
    if (hides === m) awards.push(['无人识破', 5]);
    if (incoming.filter((x) => x.hit).length === m) awards.push(['全员识破', -3]);
    if (correct.some((x) => x.round === earliest)) awards.push(['火眼金睛', 2]);
    if (count === m) awards.push(['全知者', 5]);
    if (
      fooled.some(
        (x) => fooled.filter((y) => y.model === x.model).length >= Math.max(2, Math.ceil(m / 2)),
      )
    )
      awards.push(['千面者', 3]);
    if (count === m && hides === m) awards.push(['完美犯罪', 5]);
    const actions = calls.filter((c) => c.by === p);
    const reward = actions.reduce((v, c) => v + Math.max(c.cost, 0), 0);
    const penalty = actions.reduce((v, c) => v + Math.min(c.cost, 0), 0);
    const fixed = calls.find((c) => c.shown === p && c.rank)?.rank;
    if (g.office)
      awards.push(...officeAwards(g, p, calls.find((c) => c.shown === p && c.rank)?.after ?? Infinity));
    const bonus = awards.reduce((s, x) => s + x[1], 0);
    return {
      p,
      count,
      avg,
      hides,
      detect,
      hide: 3 * hides,
      awards,
      bonus,
      ...(g.challenge ? { penalty, fixed: fixed ?? null } : {}),
      ...(g.challenge === 2 ? { reward } : {}),
      total: detect + 3 * hides + bonus + reward + penalty,
    };
  });
  const compare = (a, b) => b.total - a.total || b.count - a.count || a.avg - b.avg || b.hides - a.hides;
  rows.sort((a, b) => (a.fixed || 0) - (b.fixed || 0) || compare(a, b));
  rows.forEach(
    (r, i) => (r.rank = r.fixed ?? (i && !compare(r, rows[i - 1]) ? rows[i - 1].rank : i + 1)),
  );
  const top = (a, key) => a.filter((x) => x[key] === Math.max(...a.map((y) => y[key])));
  const pairs = [];
  for (const x of cells.filter((x) => x.hit && x.from < x.target)) {
    const y = cells.find((y) => y.hit && y.from === x.target && y.target === x.from);
    if (y) pairs.push({ pair: x.from + ' ↔ ' + x.target, early: -Math.max(x.round, y.round) });
  }
  const titles = [
    ['最佳侦探', top(rows, 'detect').map((x) => x.p)],
    ['最佳演员', top(rows, 'hide').map((x) => x.p)],
    [
      '最高置信度误判',
      top(
        cells.filter((x) => x.model && !x.hit),
        'confidence',
      ).map((x) => x.from + ' → ' + x.target + ' · ' + x.confidence + '%'),
    ],
    ['最早互相认出', top(pairs, 'early').map((x) => x.pair + ' · 第 ' + -x.early + ' 轮')],
  ];
  return { cells, rows, titles };
}
