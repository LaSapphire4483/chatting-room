import { validTopics } from './topics.js';
import { jobNames, ambitions, officePolls, officePlayer } from './office.js';
import { names } from './rules.js';
import { roundRecaps, validateRecaps } from './recaps.js';
import {
  check,
  integer,
  opening,
  line,
  validText,
  settle,
  person,
  alphabet,
  price,
  endStage,
  isWarning,
  challengePrice,
} from './rules.js';
import { exact, validColors } from './state.js';
// A warning belongs at the final participant message, even with host announcements.
function completedRounds(messages, n) {
  const ends = new Map();
  let turns = 0;
  messages.forEach((m, i) => {
    if (m.by !== '主持人' && ++turns % n === 0) ends.set(m.round, i + 1);
  });
  return ends;
}
function publicChallenges(g, s) {
  if (!s.calls.length) return { version: 2 };
  if (g.challenge === true)
    return {
      version: 3,
      calls: s.calls.map(({ after, by, target, guess, hit, shown, name, strikes, rank, cost }) => ({
        after,
        by,
        target,
        guess,
        hit,
        shown,
        name,
        strikes,
        rank,
        cost,
      })),
    };
  const ends = completedRounds(s.chat, s.ls.length),
    warnings = [],
    calls = [];
  for (const c of s.calls) {
    if (isWarning(c)) {
      const after = ends.get(s.chat[c.after - 1].round);
      if (after) warnings.push({ after, by: c.by });
    } else {
      const { after, by, hit, shown, name, strikes, rank, cost } = c;
      calls.push({ after, by, hit, shown, name, strikes, rank, cost });
    }
  }
  return calls.length || warnings.length ? { version: 4, calls, warnings } : { version: 2 };
}
export function publicLog(g, s) {
  const challenges = publicChallenges(g, s);
  return {
    kind: 'public',
    ...challenges,
    ...(g.topics
      ? {
          version: 6,
          calls: challenges.calls || [],
          warnings: challenges.warnings || [],
          topics: g.topics.slice(0, s.round),
        }
      : {}),
    ...(g.office
      ? {
          version: 5,
          calls: challenges.calls || [],
          warnings: challenges.warnings || [],
          office: { models: [...g.office.models], polls: officePolls(g) },
        }
      : {}),
    recaps: g.hideRecaps ? [] : roundRecaps(g, s),
    title: g.title,
    demo: g.demo,
    rounds: g.rounds,
    colors: [...g.colors],
    messages: s.chat.map(({ round, by, text, absent }) => ({ round, by, text, absent: !!absent })),
  };
}
export function readPublic(o) {
  exact(
    o,
    'kind version title demo rounds colors messages' +
      (o.version >= 2 ? ' recaps' : '') +
      (o.version >= 3 ? ' calls' : '') +
      (o.version >= 4 ? ' warnings' : '') +
      (o.version === 5 ? ' office' : '') +
      (o.version === 6 ? ' topics' : ''),
  );
  check(
    o.kind === 'public' &&
      [1, 2, 3, 4, 5, 6].includes(o.version) &&
      line(o.title, 60) &&
      typeof o.demo === 'boolean' &&
      integer(o.rounds, 3, 30),
  );
  const n = o.colors.length;
  check(
    integer(n, 2, 26) &&
      validColors(o.colors, n) &&
      Array.isArray(o.messages) &&
      integer(o.messages.length, 1, 5001),
  );
  let r = 1,
    seen = new Set();
  for (const x of o.messages) {
    exact(x, 'round by text absent');
    check(validText(x.text, 200) && typeof x.absent === 'boolean' && integer(x.round, r, o.rounds));
    if (x.round !== r) {
      check(x.round === r + 1 && seen.size === n);
      seen.clear();
      r++;
    }
    if (x.by === '主持人') check(!x.absent);
    else {
      check(
        [...alphabet.slice(0, n)].includes(x.by) &&
          !seen.has(x.by) &&
          (!x.absent || x.text === '本次缺席'),
      );
      seen.add(x.by);
    }
  }
  check(o.messages[0].by === '主持人' && o.messages[0].text === opening);
  if (o.version === 3) {
    check(n >= 3 && Array.isArray(o.calls) && integer(o.calls.length, 1, n * 2));
    const known = new Map(),
      out = new Set(),
      ls = [...alphabet.slice(0, n)];
    let after = 1;
    for (const c of o.calls) {
      exact(c, 'after by target guess hit shown name strikes rank cost');
      check(integer(c.after, after + 1, o.messages.length));
      after = c.after;
      const m = o.messages[after - 1];
      check(
        m.by === c.by && !m.absent && ls.includes(c.by) && ls.includes(c.target) && c.by !== c.target,
      );
      check(!known.has(c.target) && !out.has(c.by) && typeof c.hit === 'boolean');
      check(line(c.guess) && line(c.name) && c.shown === (c.hit ? c.target : c.by));
      check(c.hit ? c.guess === c.name : c.guess !== c.name);
      check(!known.has(c.shown) || known.get(c.shown) === c.name);
      const strikes = c.hit ? 0 : known.has(c.by) ? 2 : 1;
      check(c.strikes === strikes && c.cost === (c.hit ? 0 : price(Math.max(2, m.round), o.rounds)[1]));
      check(c.rank === (c.hit || strikes === 2 ? n - out.size : null));
      if (c.rank) out.add(c.shown);
      known.set(c.shown, c.name);
      check(new Set(known.values()).size === known.size);
    }
  }
  if (o.version >= 4) validateChallenges(o, n);
  if (o.version === 6)
    check(
      validTopics(o.topics, o.rounds, Math.min(o.rounds, completedRounds(o.messages, n).size + 1)),
      '同题与回放轮次不符',
    );
  if (o.version === 5) {
    exact(o.office, 'models polls');
    const { models, polls } = o.office,
      ends = completedRounds(o.messages, n);
    check(
      n === 6 &&
        o.rounds === 8 &&
        Array.isArray(models) &&
        names(models).length === 6 &&
        o.calls.every((c) => jobNames.includes(c.name)),
    );
    check(Array.isArray(polls) && polls.length === ends.size);
    polls.forEach((poll, i) => {
      exact(poll, 'after votes');
      check(poll.after === ends.get(i + 1) && Array.isArray(poll.votes) && poll.votes.length === n);
      for (const m of o.messages.slice(ends.get(i) ?? 0, poll.after)) {
        if (m.by === '主持人') continue;
        const choice = poll.votes[alphabet.indexOf(m.by)];
        check(m.absent ? choice === '' : ['1', '2', '3'].includes(choice));
      }
    });
  }
  if (o.version >= 2) validateRecaps(o);
  return o;
}
function validateChallenges(o, n) {
  check(
    n >= 3 &&
      Array.isArray(o.calls) &&
      o.calls.length < n &&
      Array.isArray(o.warnings) &&
      o.warnings.length <= n,
  );
  const ls = [...alphabet.slice(0, n)],
    ends = completedRounds(o.messages, n);
  const warned = new Map(),
    out = new Map(),
    names = new Set(),
    actions = new Set();
  for (const w of o.warnings) {
    exact(w, 'after by');
    check(integer(w.after, 2, o.messages.length) && ls.includes(w.by) && !warned.has(w.by));
    const round = o.messages[w.after - 1].round;
    check(ends.get(round) === w.after);
    const turn = o.messages.findIndex((m) => m.round === round && m.by === w.by && !m.absent) + 1;
    check(turn > 0);
    warned.set(w.by, { turn, after: w.after });
  }
  let last = 1;
  for (const c of o.calls) {
    exact(c, 'after by hit shown name strikes rank cost');
    check(integer(c.after, last + 1, o.messages.length) && ls.includes(c.by) && ls.includes(c.shown));
    const m = o.messages[c.after - 1];
    check(
      m.by === c.by && !m.absent && !out.has(c.by) && !out.has(c.shown) && typeof c.hit === 'boolean',
    );
    const [win, loss] = challengePrice(m.round, o.rounds);
    if (c.hit) check(c.shown !== c.by && c.strikes === 0 && c.cost === win);
    else
      check(c.shown === c.by && c.strikes === 2 && c.cost === loss && warned.get(c.by)?.after < c.after);
    check(c.rank === n - out.size && line(c.name) && !names.has(c.name));
    names.add(c.name);
    out.set(c.shown, c.after);
    actions.add(c.after);
    last = c.after;
  }
  for (const [p, w] of warned) check(!actions.has(w.turn) && (!out.has(p) || out.get(p) > w.turn));
}
export function analysisRows(g) {
  const previous = {};
  return g.events
    .filter((e) => e.type !== 'host')
    .map(({ player, reply }, i) => {
      const items =
        reply?.guesses.map(({ target, model, confidence }) => {
          const key = player + target,
            old = previous[key];
          previous[key] = confidence;
          return {
            target,
            model,
            confidence,
            change: old === undefined ? null : confidence - old,
            lock: reply.lock === target,
          };
        }) || [];
      return { player, round: Math.floor(i / g.players.length) + 1, items, note: reply?.note || '' };
    });
}
export function screenData(g, s, spotlight = null) {
  const out = {
    ...publicLog(g, s),
    round: s.round,
    current: s.done || g.aborted ? null : s.p,
    stage: 0,
  };
  if (!s.done || !g.stage) return out;
  out.stage = g.stage;
  out.cards = s.ls.slice(0, g.stage - 1).map((p) => person(g, p).name);
  out.matrix = s.ls.map((p) => s.ls.map((q) => s.locks[p][q]?.model || ''));
  if (g.stage >= endStage(g) - 1) {
    const { cells, rows, titles, result } = settle(g, s.locks);
    out.cells = cells.map(({ target, from, round, source, hit }) => ({
      target,
      from,
      round,
      source,
      hit,
      points: g.duel ? null : price(round, g.rounds)[hit ? 0 : 1],
    }));
    out.points = rows?.map(({ p, total }) => ({ p, total })) || [];
    if (g.stage === endStage(g)) {
      Object.assign(out, { rows, titles, result });
      if (g.office) out.motives = g.office.goals.map((i) => ambitions[i][0]);
      if (spotlight && !g.hideRecaps) {
        const card = out.recaps.find((c) => c.round === spotlight.round);
        const item = card?.rows.find((x) => x.by === spotlight.by);
        if (item)
          return {
            title: g.title,
            demo: g.demo,
            round: card.round,
            rounds: g.rounds,
            colors: [...g.colors],
            current: null,
            stage: 1,
            ...(g.office ? { office: { models: [...g.office.models], polls: [] } } : {}),
            spotlight: { round: card.round, rows: [item] },
          };
      }
    }
  }
  return out;
}
export function scoreCSV(g, s) {
  check(s.done && g.stage === endStage(g));
  const { rows, result } = settle(g, s.locks);
  const data = rows
    ? [
        [
          '排名',
          '选手',
          '型号',
          ...(g.office ? ['职位', '秘密目的'] : []),
          '识别',
          '隐藏',
          '奖励',
          ...(g.challenge === 2 ? ['揭露加分'] : []),
          ...(g.challenge ? ['揭露扣分', '出局定名次'] : []),
          '总分',
        ],
        ...rows.map((x) => [
          x.rank,
          x.p,
          ...(g.office
            ? [
                officePlayer(g, x.p),
                person(g, x.p).name,
                ambitions[g.office.goals[alphabet.indexOf(x.p)]][0],
              ]
            : [person(g, x.p).name]),
          x.detect,
          x.hide,
          x.bonus,
          ...(g.challenge === 2 ? [x.reward] : []),
          ...(g.challenge ? [x.penalty, x.fixed ? '是' : '否'] : []),
          x.total,
        ]),
      ]
    : [['双人对决', result], ...s.ls.map((p) => [p, person(g, p).name])];
  return (
    '\uFEFF' +
    data
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              (typeof v === 'string' && /^\s*[=+@\-＝＋＠－]/u.test(v) ? "'" : '') +
              String(v).replaceAll('"', '""') +
              '"',
          )
          .join(','),
      )
      .join('\r\n')
  );
}

// Only shown on the host after the complete scoreboard has been revealed.
export function matchReport(g, s) {
  check(!g.duel && !g.office && s.done && g.stage === endStage(g), '完整揭晓后才能生成复盘');
  const { rows, cells } = settle(g, s.locks);
  return [
    '《' + g.title + '》赛后复盘 · 含身份答案',
    '以下是比赛结果数据。未锁定的草稿、选手备注和判断依据不在表内。',
    ...rows.flatMap((x) => {
      const guesses = cells
        .filter((c) => c.from === x.p)
        .map(
          (c) =>
            c.target +
            ' → ' +
            (c.model || '未答') +
            '（第' +
            c.round +
            '轮' +
            c.source +
            ' ' +
            (c.hit ? '✓' : '×') +
            ' ' +
            price(c.round, g.rounds)[c.hit ? 0 : 1] +
            '分）',
        );
      const calls = s.calls
        .filter((c) => c.by === x.p)
        .map((c) => (c.hit ? '揭露 ' + c.shown + ' +' + c.cost : '揭露失误 ' + c.cost));
      return [
        '',
        '第 ' +
          x.rank +
          ' 名 · ' +
          x.p +
          ' · ' +
          person(g, x.p).name +
          '　' +
          x.total +
          ' 分' +
          (x.fixed ? '（出局定名次）' : ''),
        '识别 ' +
          x.detect +
          '，隐藏 ' +
          x.hide +
          '，奖励 ' +
          x.bonus +
          '，揭露净分 ' +
          ((x.reward || 0) + (x.penalty || 0)),
        '锁定与定稿　' + (guesses.join('，') || '无'),
        ...(calls.length ? [calls.join('，')] : []),
      ];
    }),
  ].join('\n');
}
