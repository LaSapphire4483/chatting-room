import { alphabet, check, clean, integer } from './rules.js';
import { exact } from './state.js';

// Only recognized, stand-alone observations can become a public sentence. Never
// forward an arbitrary note, a guessed model or the host-side reply object.
const EMPTY_IDEA = '没有填写简短依据。';
export const OMITTED_IDEA = '判断已提交，依据未展示。';
const PRIVATE_IDEA = '本轮判断保密。';
const CHAT_IDEA = '本轮只参与聊天。';
const ABSENT_IDEA = '本轮缺席，未提交判断。';
// A closed vocabulary, matched as a whole clause. No arbitrary suffixes,
// quoted names or free-form objects may cross the audience boundary.
const observation = new RegExp(
  [
    /^(?:我(?:觉得|感觉|发现|注意到|看到))?/.source,
    /(?:(?:选手\s*)?([A-Z])\s*的?|(?:对方|他|她|这位选手)的?)?/.source,
    /(?:刚才|本轮|这轮|这次|一直|总是|还是|经常|连续(?:[一二两三四五六七八九十\d]+(?:次|轮))?|主动|反复|又|在|很会|喜欢|常用|习惯|用|用了|只用|多次|偏爱|擅长|善于|很多|不少){0,3}/
      .source,
    '(?:接梗|接话|玩梗|追问|反问|提问|反驳|打趣|换话题|转移话题|回应|模仿|回避问题|举例|调侃|抛梗|开玩笑|点名|押韵|复述|附和|自嘲|解释|补充|总结|开场|收尾|' +
      '短句|表情|表情包|问句|反问句|语气词|排比|分点|列举|比喻|语气|语速|句子|措辞|用词|表达|回答|回复|行文|文风|发言|风格|句式|节奏|标点|逻辑|话|' +
      '接话节奏|说话风格|回复速度|聊天节奏|接梗速度|说话方式|语言风格|推理风格)',
    /(?:的节奏|速度|方式|习惯|得|了|变化|显得|看起来)?/.source,
    /(?:都|也|比较|特别|非常|更|很|挺|太|偏|好|有点|不太|相当|依旧|很有|常常|总是|明显|一直很|十分)?/
      .source,
    '(?:快|慢|短|长|多|少|自然|简短|简洁|简练|直接|轻松|克制|活泼|冷静|温和|犀利|幽默|谨慎|严谨|严肃|认真|随意|稳定|明显|一致|相似|独特|俏皮|流畅|正式|口语化|' +
      '清晰|清楚|有条理|巧妙|准确|积极|细腻|生动|简洁明了|灵活|详细|干脆|熟悉|频繁|密集|有趣|礼貌|可爱|冷淡|很快|很稳|没变|和上轮一样|没有变化|了我|我|来回应|来接话|结尾|开头|收尾)?$',
  ].join(''),
  'u',
);
export function safeClue(note, blocked, n) {
  if (!note?.trim()) return EMPTY_IDEA;
  const part = note
    .normalize('NFKC')
    .trim()
    .split(/[，,。！？!?；;\n]/u, 1)[0]
    .trim()
    .replace(/\s+/gu, ' ');
  if (part.length > 34) return OMITTED_IDEA;
  const m = part.match(observation);
  if (!m || (m[1] && alphabet.indexOf(m[1]) >= n)) return OMITTED_IDEA;
  const folded = clean(part).replaceAll(' ', '');
  if (blocked.some((x) => x && folded.includes(x))) return OMITTED_IDEA;
  return part + '。';
}

// Results contain only the audience projection. "after" is the count of real
// public messages through the last turn, including the opening announcement.
export function roundRecaps(g, s, preview = false) {
  const n = s.ls.length;
  const blocked = [...g.pool, ...g.players.map((x) => x.memo)].map((x) => clean(x).replaceAll(' ', ''));
  const misses = new Set(g.challenge === 2 ? s.calls.filter((c) => !c.hit).map((c) => c.after) : []);
  const cards = [],
    prior = new Map();
  let rows = [],
    round = 1;
  for (const [index, event] of g.events.entries()) {
    if (event.type === 'host') continue;
    const { player: by, reply } = event;
    const added = Object.values(s.locks[by]).filter((x) => x.round === round && x.source !== '未答');
    const old = prior.get(by);
    const idea = !reply
      ? ABSENT_IDEA
      : reply.guesses.length
        ? safeClue(reply.note, blocked, n)
        : CHAT_IDEA;
    const mentioned = idea.slice(0, -1).match(observation)?.[1];
    const pick =
      reply?.guesses.length &&
      (reply.guesses.find((x) => x.target === (reply.lock || mentioned)) ||
        reply.guesses.reduce((a, b) => (b.confidence > a.confidence ? b : a)));
    const previous = pick && old?.guesses.find((x) => x.target === pick.target);
    const changed = !!previous && previous.model !== pick.model;
    const delta = !previous || changed ? null : pick.confidence - previous.confidence;
    const same =
      !!reply &&
      !!old &&
      !added.length &&
      reply.guesses.every((x) =>
        old.guesses.some(
          (y) => y.target === x.target && y.model === x.model && y.confidence === x.confidence,
        ),
      );
    const withheld = misses.has(index + 2);
    rows.push(
      withheld
        ? { by, idea: PRIVATE_IDEA, focus: null, pct: null, delta: null, status: 'private', locks: 0 }
        : {
            by,
            idea,
            focus: pick?.target ?? null,
            pct: pick?.confidence ?? null,
            delta,
            status: !reply ? 'absent' : !pick ? 'chat' : changed ? 'changed' : same ? 'same' : 'normal',
            locks: added.length,
          },
    );
    if (withheld) prior.delete(by);
    else if (reply) prior.set(by, reply);
    if (rows.length === n) {
      rows.sort((a, b) => a.by.charCodeAt(0) - b.by.charCodeAt(0));
      cards.push({ round, after: index + 2, rows });
      rows = [];
      round++;
    }
  }
  if (preview && rows.length) {
    rows.sort((a, b) => a.by.charCodeAt(0) - b.by.charCodeAt(0));
    cards.push({ round, after: g.events.length + 1, rows });
  }
  return cards;
}

export function validateRecaps(log) {
  const n = log.colors.length;
  check(Array.isArray(log.recaps) && log.recaps.length <= log.rounds);
  const ends = [];
  let count = 0;
  log.messages.forEach((m, i) => {
    if (m.by !== '主持人' && ++count % n === 0) ends.push(i + 1);
  });
  check(log.recaps.length === 0 || log.recaps.length === ends.length, '小结与轮次不符');
  log.recaps.forEach((card, index) => {
    exact(card, 'round after rows');
    check(
      card.round === index + 1 &&
        card.after === ends[index] &&
        Array.isArray(card.rows) &&
        card.rows.length === n,
    );
    card.rows.forEach((x, i) => {
      exact(x, 'by idea focus pct delta status locks');
      check(x.by === alphabet[i] && integer(x.locks, 0, n - 1));
      const absent = log.messages
        .slice(ends[index - 1] ?? 0, card.after)
        .find((y) => y.by === x.by).absent;
      const withheld =
        log.version === 4 &&
        (log.warnings.some((w) => w.by === x.by && w.after === card.after) ||
          log.calls.some(
            (c) => !c.hit && c.by === x.by && log.messages[c.after - 1].round === card.round,
          ));
      if (withheld) {
        check(
          x.status === 'private' &&
            x.idea === PRIVATE_IDEA &&
            x.focus === null &&
            x.pct === null &&
            x.delta === null &&
            !x.locks,
        );
      } else if (absent) {
        check(
          x.idea === ABSENT_IDEA &&
            x.status === 'absent' &&
            x.focus === null &&
            x.pct === null &&
            x.delta === null,
        );
      } else if (x.status === 'chat') {
        check(
          log.version >= 3 &&
            x.idea === CHAT_IDEA &&
            x.focus === null &&
            x.pct === null &&
            x.delta === null &&
            !x.locks,
        );
      } else {
        check(
          typeof x.idea === 'string' &&
            x.idea.length <= 35 &&
            ([EMPTY_IDEA, OMITTED_IDEA].includes(x.idea) || safeClue(x.idea, [], n) === x.idea),
        );
        check([...alphabet.slice(0, n)].includes(x.focus) && x.by !== x.focus && integer(x.pct, 0, 100));
        check(
          ['normal', 'changed', 'same'].includes(x.status) &&
            (x.delta === null || (integer(x.pct - x.delta, 0, 100) && integer(x.delta, -100, 100))),
        );
      }
    });
  });
}
