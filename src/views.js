import {
  officePlayer,
  officeScene,
  officeTimeline,
  meetings,
  priorities,
  signedCash,
} from './office.js';
import { topicAt } from './topics.js';
import { OMITTED_IDEA } from './recaps.js';
import { alphabet, callText, publicNames } from './rules.js';
export const esc = (x) =>
  String(x ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
export const $ = (id) => document.getElementById(id);
export const btn = (id, text, cls = '', extra = '') =>
  '<button type="button" id="' + id + '" class="' + cls + '" ' + extra + '>' + text + '</button>';
export const palette = [
  '#9b88ff',
  '#54dbba',
  '#ff9a74',
  '#77bbff',
  '#ffcb53',
  '#f38cb8',
  '#6ed9eb',
  '#b8e46c',
  '#ff8989',
  '#6aa1ff',
  '#e690ef',
  '#6ce3d1',
  '#eeb17b',
];
export function bot(index = 0, p = '') {
  const color = palette[index % 13];
  return `<svg class="bot" viewBox="0 0 64 64" aria-hidden="true" fill="${color}" stroke="#211f40" stroke-width="2.7" stroke-linejoin="round">
 <path d="M32 15V7"/><circle cx="32" cy="6" r="4"/><rect x="2" y="27" width="60" height="16" rx="5"/>
 <rect x="7" y="14" width="50" height="41" rx="14"/><path d="M14 25Q15 20 22 20" stroke="white" fill="none" stroke-linecap="round"/>
 <rect x="13" y="24" width="38" height="21" rx="10" fill="#242143"/><path d="M24 31v6m16-6v6" stroke="white" stroke-width="4.5" stroke-linecap="round"/>
 ${index >= 13 ? '<path d="M25 50h14" stroke-dasharray="3 2"/>' : ''}
 ${p ? `<circle cx="51" cy="51" r="11" fill="white"/><text x="51" y="56" text-anchor="middle" font-size="15" font-family="Arial" font-weight="900" fill="#211f40" stroke="none">${p}</text>` : ''}</svg>`;
}
export const avatar = (g, p) =>
  g.office ? portrait(officePlayer(g, p)) : bot(g.colors[alphabet.indexOf(p)], p);
function officeBar(d) {
  if (!d.office || d.stage) return '';
  const polls = d.office.polls;
  const { title, text, cash, options } = officeScene(polls);
  return `<section class="agenda"><div><span>${options.length ? '议案 ' + String(polls.length + 1).padStart(2, '0') : '终局'}</span><strong>${title}</strong><b>资金 ${cash} 万</b></div>
 <p>${text}</p>${options.length ? `<div class="proposals">${options.map(([label, amount]) => '<span><b>' + label + '</b> ' + amount + '</span>').join('')}</div><small>轮末公开票型 · 平票顺序 ${priorities(polls.length + 1).join(' → ')}</small>` : ''}</section>`;
}
function ballotHTML(t) {
  const { round, winner, result, groups, delta, cash, impact } = t;
  return `<section class="ballot"><strong>第 ${round} 轮开票 · ${result}</strong><b> ${signedCash(delta)}　余额 ${cash} 万</b>
 <div class="proposals">${groups.map((a, i) => `<span class="${i + 1 === Number(winner) ? 'passed' : ''}">${meetings[round - 1][2][i]} · ${a.length} 票<b>${a.join(' ') || '—'}</b></span>`).join('')}</div>${impact}${t.clue ? '<div class="clue">' + t.clue + '</div>' : ''}</section>`;
}

export const logo = `<div class="logo"><svg width="38" height="38" viewBox="0 0 40 40"><rect width="40" height="40" rx="12" fill="#5941e8"/><path fill="white" d="M5 13Q13 9 20 14Q27 9 35 13L32 24Q27 32 20 25Q13 32 8 24Z"/><path d="M11 18l5 2m13-2-5 2" stroke="#39259a" stroke-width="3.5" stroke-linecap="round"/></svg>AI 假面聊天室</div>`;
export const tag = (g) => (g.demo ? '<span class="tag coral">演示局</span>' : '');
export const options = (arr, v) =>
  arr.map((x) => '<option ' + (x === v ? 'selected' : '') + '>' + esc(x) + '</option>').join('');
export function recapHTML({ round, rows }, d, host = false) {
  const lines = rows
    .map(({ by, idea, focus, pct, delta, status, locks }) => {
      const change =
        status === 'changed'
          ? '改猜'
          : status === 'same'
            ? '本轮未变'
            : delta === null
              ? ''
              : delta === 0
                ? '持平'
                : (delta > 0 ? '+' : '') + delta + ' 点';
      // Unrecognized prose stays private. Summarize the submitted numbers instead.
      if (idea === OMITTED_IDEA) {
        if (status === 'changed') idea = '我对 ' + focus + ' 的猜测变了。';
        else if (status === 'same') idea = '这轮我保留了上次的判断。';
        else if (delta)
          idea = '我对 ' + focus + ' 的把握从 ' + (pct - delta) + '% 变成了 ' + pct + '%。';
        else idea = '对 ' + focus + ' 的猜测，我有 ' + pct + '% 的把握。';
      }
      const label = focus
        ? '对 ' + focus + ' · ' + pct + '%'
        : status === 'chat'
          ? '陪聊'
          : status === 'private'
            ? '保密'
            : '缺席';
      const mark = !locks
        ? ''
        : !focus
          ? '代交 ' + locks + ' 项'
          : round === d.rounds
            ? '定稿 ' + locks + ' 项'
            : '新锁 ' + focus;
      return `<li>${avatar(d, by)}<b>选手 ${by}</b><bdi>${esc(idea)}</bdi><span class="metrics"><span>${label}</span>${change ? '<small>' + change + '</small>' : ''}${mark ? '<em>' + mark + '</em>' : ''}</span></li>`;
    })
    .join('');
  const heading = `<span class="recap-icon" aria-hidden="true">✦</span><strong>第 ${round} 轮 · 选手判断小结</strong><small>个人判断</small>`;
  const list = '<ul>' + lines + '</ul>';
  if (host)
    return `<details open class="recap"><summary class="recap-heading">${heading}</summary>${list}</details>`;
  return `<section class="recap" aria-label="第 ${round} 轮选手判断小结"><div class="recap-heading">${heading}</div>${list}</section>`;
}
export function topicHTML(d, r, current = false) {
  const card = topicAt(d, r);
  if (!card) return '';
  return `<section class="topic-card ${current ? 'topic-live' : 'topic-history'}"><div><b>第 ${r} 轮 · 全员同题</b><span>${card[0]}</span><strong>${card[1]}</strong></div><p>${card[2]}</p></section>`;
}
export function exposedBar(d) {
  const banner = d.stage ? '' : officeBar(d) + topicHTML(d, d.round, true);
  if (!d.calls?.length || d.stage) return banner;
  const known = new Map(d.calls.map((c) => [c.shown, c]));
  return (
    banner +
    '<div class="exposed" aria-label="明牌选手">' +
    [...known.values()]
      .map(
        (c) =>
          '<span>' +
          (d.office ? avatar(d, c.shown) : portrait(c.name)) +
          '<span><b>' +
          c.shown +
          ' · ' +
          esc(c.name) +
          '</b><small>' +
          (c.rank ? '第 ' + c.rank + ' 名 · 陪聊' : '明牌 · 错 1 次') +
          '</small></span></span>',
      )
      .join('') +
    '</div>'
  );
}
export function chatHTML(d, host = false) {
  const polls = new Map(officeTimeline(d.office?.polls || []).map((t) => [t.after, t]));
  const calls = d.calls || [];
  const warnings = new Map();
  for (const w of d.warnings || []) {
    const group = warnings.get(w.after) || [];
    group.push(w.by);
    warnings.set(w.after, group);
  }
  const shown = new Map();
  let cursor = 0;
  const recaps = new Map((d.recaps || []).map((card) => [card.after - 1, card]));
  let last = 0;
  return d.messages
    .map((x, i) => {
      const sep =
        x.round !== last
          ? '<div class="sep">第 ' +
            x.round +
            ' 轮</div>' +
            (x.round !== d.round ? topicHTML(d, x.round) : '')
          : '';
      last = x.round;
      if (x.by === '主持人')
        return (
          sep +
          (i === 0 && d.office
            ? '<div class="office-cast">' +
              d.office.models
                .map(
                  (name, j) =>
                    '<div>' + portrait(name) + '<b>' + alphabet[j] + ' · ' + esc(name) + '</b></div>',
                )
                .join('') +
              '</div>'
            : '') +
          '<div class="notice"><b>主持人</b> ' +
          esc(x.text) +
          '</div>'
        );
      const number = x.number ?? i + 1;
      while (calls[cursor]?.after < number) {
        const c = calls[cursor++];
        shown.set(c.shown, c);
      }
      const known = shown.get(x.by),
        call = calls[cursor]?.after === number ? calls[cursor] : null;
      return (
        sep +
        `<div class="msg">${known && !d.office ? portrait(known.name) : avatar(d, x.by)}<div><strong>${d.office ? esc(officePlayer(d, x.by)) + ' · ' : '选手 '}${x.by}${known ? ' · ' + esc(known.name) + (known.rank ? ' · 陪聊' : ' · 明牌') : ''}</strong> <small>#${String(number).padStart(2, '0')}</small><div class="bubble ${x.absent ? 'miss' : ''}">${esc(x.text).replace(/@(?:选手\s*)?[A-Z]/g, (m) => '<mark>' + m + '</mark>')}</div></div></div>` +
        (call
          ? '<div class="verdict ' +
            (call.hit ? 'hit' : 'missed') +
            '"><b>主动揭露</b> ' +
            esc(callText(call)) +
            (d.version >= 4
              ? '<span class="call-score">' +
                (call.hit ? '' : '扣 ' + -call.cost + ' 分 · ') +
                call.shown +
                ' 第 ' +
                call.rank +
                ' 名</span>'
              : '') +
            '</div>'
          : '') +
        (recaps.has(i) ? recapHTML(recaps.get(i), d, host) : '') +
        (polls.has(number) ? ballotHTML(polls.get(number)) : '') +
        (warnings.has(number)
          ? '<div class="round-warning" role="status"><b>第 ' +
            x.round +
            ' 轮</b><span>' +
            warnings
              .get(number)
              .map((by) => '选手 ' + by + ' 猜错了一次。')
              .join('　') +
            '</span></div>'
          : '')
      );
    })
    .join('');
}
export function analysisHTML(list, p = '') {
  return list
    .filter((x) => !p || x.player === p)
    .map(
      (x) =>
        `<article><b>第 ${x.round} 轮 · 选手 ${x.player}</b><p>${x.items.map((i) => esc(i.target + ' → ' + i.model + ' ' + i.confidence + '%' + (i.change ? ' (' + (i.change > 0 ? '+' : '') + i.change + ')' : '') + (i.lock ? ' 已锁定' : ''))).join('　') || '缺席'}</p>${esc(x.note)}</article>`,
    )
    .join('');
}
export function revealHTML(d) {
  const ls = [...alphabet.slice(0, d.colors.length)];
  if (d.spotlight) return recapHTML(d.spotlight, d);
  if (d.result)
    return (
      '<section class="winner"><small>双人对决</small><h1>' +
      esc(d.result) +
      '</h1>' +
      ls
        .map((p, i) => portrait(d.cards[i]) + '<b>选手 ' + p + '</b>' + modelLabel(d.cards[i]))
        .join('　') +
      '</section>'
    );
  if (d.rows)
    return `${d.office ? officeBar({ ...d, stage: 0 }) : ''}<h2>最终排行榜</h2><div class="podium">${d.rows
      .filter((x) => x.rank <= 3)
      .map(
        (x) =>
          `<div>${d.office ? avatar(d, x.p) : portrait(d.cards[alphabet.indexOf(x.p)])}<b>第 ${x.rank} 名 · ${x.p}</b>${d.office ? esc(officePlayer(d, x.p)) + ' · ' + esc(d.cards[alphabet.indexOf(x.p)]) : modelLabel(d.cards[alphabet.indexOf(x.p)])}<strong>${x.total} 分</strong></div>`,
      )
      .join('')}</div>
 <div class="titles">${d.titles.map(([title, who]) => '<div><small>' + title + '</small><b>' + esc(who.join('、') || '空缺') + '</b></div>').join('')}</div>
 <h3>积分明细</h3>${d.rows
   .map(
     (
       x,
     ) => `<details><summary>#${x.rank}　${d.office ? esc(officePlayer(d, x.p)) + ' · ' : '选手 '}${x.p} · ${esc(d.cards[alphabet.indexOf(x.p)])}${d.office ? ' · ' + esc(d.motives[alphabet.indexOf(x.p)]) : ''}　<b>${x.total} 分</b>${x.fixed ? ' · 出局定名次' : ''}</summary>
 识别 ${x.detect} + 隐藏 ${x.hide} + 奖励 ${x.bonus}${x.reward ? ' + 揭露 ' + x.reward : ''}${x.penalty ? ' − 揭露扣分 ' + -x.penalty : ''} = ${x.total}　命中 ${x.count} 项，平均轮次 ${x.count ? x.avg.toFixed(2) : '—'}
 <p>${d.cells
   .filter((c) => c.from === x.p)
   .map((c) =>
     esc(
       c.target +
         ' → ' +
         (d.matrix[alphabet.indexOf(x.p)][alphabet.indexOf(c.target)] || '未答') +
         ' · 第 ' +
         c.round +
         ' 轮 ' +
         c.source +
         ' ' +
         (c.points > 0 ? '+' : '') +
         c.points,
     ),
   )
   .join('<br>')}</p>
 隐藏 ${x.hides} × 3　${d.cells
   .filter((c) => c.target === x.p)
   .map((c) =>
     esc(c.from + ' 猜 ' + (d.matrix[alphabet.indexOf(c.from)][alphabet.indexOf(x.p)] || '未答')),
   )
   .join('，')}
 <p>${x.awards.map((a) => a.join(' ')).join('，') || '无奖励'}</p></details>`,
   )
   .join('')}`;
  const known = publicNames(d.calls || []);
  const faces = ls.map((p, i) => d.cards[i] || known[p]);
  return `<h2>${d.cells ? '命中与锁定轮次' : d.stage === 1 ? '最终猜测矩阵' : '身份揭晓 · ' + d.cards.length + ' / ' + ls.length}</h2>
 <div class="cards">${ls.map((p, i) => `<div class="${faces[i] ? 'flipped' : ''}">${faces[i] && !d.office ? portrait(faces[i]) : avatar(d, p)}<b>${d.office ? esc(officePlayer(d, p)) + ' · ' : '选手 '}${p}</b>${faces[i] ? (d.office ? esc(faces[i]) : modelLabel(faces[i])) : '<span class="model-label">？</span>'}${d.points?.length ? '<b>' + d.points.find((row) => row.p === p).total + ' 分</b>' : ''}</div>`).join('')}</div>
 <p>行是猜测者，列是被猜的选手。</p>
 <div class="table"><table><thead><tr><th>猜 ↓</th>${ls.map((x) => '<th>' + x + '</th>').join('')}</tr></thead><tbody>${ls
   .map(
     (p, i) =>
       '<tr><th>' +
       p +
       '</th>' +
       ls
         .map((q, j) => {
           const cell = d.cells?.find((x) => x.from === p && x.target === q);
           return (
             '<td>' +
             (i === j ? '—' : esc(d.matrix[i][j] || '未提交')) +
             (cell
               ? '<br><b class="' +
                 (cell.hit ? 'ok' : 'bad') +
                 '">' +
                 (cell.hit ? '✓' : '×') +
                 ' 第 ' +
                 cell.round +
                 ' 轮 · ' +
                 cell.source +
                 (cell.points !== null ? ' ' + cell.points + '分' : '') +
                 '</b>'
               : '') +
             '</td>'
           );
         })
         .join('') +
       '</tr>',
   )
   .join('')}</tbody></table></div>`;
}
export function paintScreen(d) {
  if (d.market) return mkAudience(d);
  const old = $('feed'),
    keep =
      old &&
      old.scrollHeight - old.scrollTop - old.clientHeight > 60 &&
      old.dataset.stage === String(d.stage),
    y = old?.scrollTop;
  $('app').innerHTML =
    `<div class="screen${d.office ? ' office-screen' : ''}"><header>${logo}<div class="grow">${tag(d)} ${esc(d.title)}</div><b>第 ${d.round} / ${d.rounds} 轮</b>${d.current ? '<b class="next">' + avatar(d, d.current) + (d.office ? ' ' + esc(officePlayer(d, d.current)) + ' · ' : ' 选手 ') + d.current + ' 发言中</b>' : ''}</header>
 ${exposedBar(d)}<div id="feed" data-stage="${d.stage}" class="${d.stage ? 'reveal' : 'flow'}">${d.stage ? revealHTML(d) : chatHTML(d)}</div></div>`;
  $('feed').scrollTop = keep ? y : d.stage ? 0 : $('feed').scrollHeight;
}
