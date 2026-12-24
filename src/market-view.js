// Views accept bounded public frames only, including in the pop-out window.
const mkColors = ['#d07037', '#059979', '#4277ed', '#bf57ae', '#b7820b', '#765ad7'];
const mkShapes = [
  'M3 19L10 5l4 8 3-5 5 11ZM8 10l3 2 2-1',
  'M6 7h12v14H6zM10 4h4M13 9l-3 5h4l-2 4',
  'M3 15V10l3-5h12l3 5v5H3Zm0-5h18M6 13h2m8 0h2M6 16v3m12-3v3',
  'M3 6h11v10H3m11-7h4l3 4v3h-7M5 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0m11 0a2 2 0 1 0 4 0 2 2 0 1 0-4 0M2 10h7',
  'M4 10l2-6h12l2 6M5 12v8h14v-8M10 20v-5h4v5M3 10q2 5 6 0 3 5 6 0 4 5 6 0',
  'M6 18a5 5 0 0 1 0-10 7 7 0 0 1 13 2 4 4 0 0 1-1 8ZM10 14l2-3 2 3M12 12v6',
  'M3 4v16h18M6 15l5-6 3 3 7-8m-6 0h6v6',
  'M4 5h13v14H4zM17 9h4v10h-4M7 9h7m-7 4h7m-7 3h4',
  'M3 20h18M6 16V9m6 7V4m6 12v-5',
  'M3 4h18v13H9l-5 4V4m4 5h8m-8 4h4',
  'M6 10V7a6 6 0 0 1 12 0v3M4 10h16v11H4zM12 14v3',
];
function mkIcon(i) {
  return (
    '<svg aria-hidden="true" class="mk-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    mkShapes[i] +
    '"/></svg>'
  );
}
function mkCurve(series, color, tag) {
  const hi = Math.max(...series),
    lo = Math.min(...series),
    range = hi - lo || 1;
  const points = series.map((v, i) => [
    3 + (114 * i) / Math.max(1, series.length - 1),
    hi === lo ? 20 : 35 - (30 * (v - lo)) / range,
  ]);
  if (points.length === 1) points.push([117, 20]);
  const d = 'M' + points.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' L');
  return `<svg viewBox="0 0 120 42" class="mk-spark" aria-hidden="true"><defs><linearGradient id="mk${tag}" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".30"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs><path d="${d} V42 H3 Z" fill="url(#mk${tag})"/><path d="${d}" stroke="${color}" stroke-width="2.4" stroke-linejoin="round" fill="none"/><circle cx="117" cy="${points.at(-1)[1]}" r="2.8" fill="${color}"/></svg>`;
}
const mkFmt = (n) =>
  (n / 100).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const mkCompact = (n) => (n / 1e6).toFixed(2) + ' 万';
const mkPct = (v, base) => (base ? mkSign(Number(((v / base - 1) * 100).toFixed(2))) + '%' : '—');
const mkTone = (n) => (n > 0 ? 'gain' : n < 0 ? 'loss' : 'flat');
const mkLast = (d) => d.history.at(-1);
const mkCurrent = (d) => d.open?.quotes || mkLast(d).moves.map((m) => m.next);
const mkPriceHistory = (d, i) => [mkFirms[i].start, ...d.history.map((t) => t.moves[i].next.price)];
const mkPhase = (d) =>
  ({ trade: '密封下单', talk: '盘前讨论', end: '收官', review: d.open ? '开盘回看' : '收盘回看' })[
    d.phase
  ];
function mkCards(d) {
  return mkCurrent(d)
    .map((q, i) => {
      const f = mkFirms[i],
        data = mkPriceHistory(d, i),
        base = data.at(-2) ?? q.price,
        color = mkTone(q.price - base);
      return `<article class="mk-card"><div class="mk-row"><i style="--accent:${mkColors[i]}">${mkIcon(i)}</i><b>${f.name}</b><small>${f.code}</small><span class="grow"></span><em>${!q.price ? '退市' : q.stress ? '偿付告急' : f.sector}</em></div>
   <div class="mk-row quote"><div><strong>${mkMoney(q.price)}</strong><div class="${color}">${q.price ? mkPct(q.price, base) : '清算退市'}</div></div>${mkCurve(data, { gain: '#07826b', loss: '#d1583c', flat: '#7c8da6' }[color], 'c' + i)}</div>
   <div class="mk-stats">${[
     ['利润', mkSign(q.growth) + '%'],
     ['预期', mkSign(q.expect) + '%'],
     ['负债', q.debt + '%'],
     ['净流', mkSign(q.flow)],
     ...(d.version >= 2 ? [['景气', mkSign(q.trend || 0)]] : []),
   ]
     .map(([key, v]) => '<div><small>' + key + '</small><b>' + (!q.price ? '—' : v) + '</b></div>')
     .join('')}</div></article>`;
    })
    .join('');
}
function mkTable(d) {
  const quotes = mkCurrent(d);
  return mkRank(d.wallets)
    .map((w) => {
      const data = [mkCash, ...d.history.map((t) => t.trades[w.i].wallet.total)];
      const weights = w.shares.map((n, i) => n * quotes[i].price);
      const changes = mkLast(d)?.trades[w.i].profit || 0;
      return `<details class="mk-investor"><summary><span class="mk-place">${w.rank}</span>${portrait(d.names[w.i])}<div class="mk-player"><b>${esc(d.names[w.i])}</b><div class="mk-weight" title="持仓分布 · 灰色为现金">${weights.map((v, i) => '<i style="width:' + (100 * v) / (w.total || 1) + '%;background:' + mkColors[i] + '"></i>').join('')}</div></div>
   ${mkCurve(data, '#5266cc', 'i' + w.i)}
   <div class="mk-amt"><b>${mkCompact(w.total)}</b><small class="${mkTone(changes)}">${changes ? '本轮 ' + (changes > 0 ? '+' : '') + mkCompact(changes) : '本轮持平'}</small></div>
   <b class="mk-ret ${mkTone(w.total - mkCash)}">${mkPct(w.total, mkCash)}</b></summary>
   <div class="mk-detail">资产 ${mkFmt(w.total)} 元 · 现金 ${mkFmt(w.cash)} 元 · 最大回撤 ${(w.drawdown / 100).toFixed(2)}%
   <div>${w.shares.map((v, i) => (v ? '<span style="color:' + mkColors[i] + '">' + mkFirms[i].name + ' ' + v + ' 股</span>' : '')).join(' ') || '全部持币'}</div></div></details>`;
    })
    .join('');
}
const mkNews = (list) =>
  list
    .map(
      ([kind, text]) =>
        '<div class="mk-item"><b class="' +
        (kind === '未核实' || kind.includes('预警') ? 'rumor' : '') +
        '">' +
        esc(kind) +
        '</b>' +
        esc(text) +
        '</div>',
    )
    .join('');
function mkOpinions(d, rows) {
  return rows
    .map(
      (line, i) =>
        '<div class="mk-opinion">' +
        portrait(d.names[i]) +
        '<div><b>' +
        esc(d.names[i]) +
        '</b><div>' +
        esc(line) +
        '</div></div></div>',
    )
    .join('');
}
const mkFills = (trades) =>
  trades
    .map((t) => t.code + ' ' + mkSign(t.qty) + ' 股 × ' + mkMoney(t.price) + '，费用 ' + mkMoney(t.fee))
    .join(' / ') || '不交易';
function mkWire(day, closed) {
  return (
    `<h3>${mkIcon(7)} ${closed ? '盘前报道回看' : '真假快讯'}<small>${closed ? '已核对' : '收盘核实'} · ${day.news.length} 条</small></h3>
    <div class="mk-legend">编号报道真伪混合 · 旁证也可能有误</div>` +
    day.news
      .map(
        (n, i) => `<article class="mk-story">
      <div><b>${esc(n.id)}</b> <strong>${esc(n.source)}</strong>${esc(n.claim)}</div>
      <small>旁证　${esc(n.clue)}</small>
      ${closed ? mkVerdict(day.checks[i]) : ''}</article>`,
      )
      .join('')
  );
}
function mkVerdict(c) {
  return `<div class="mk-verdict"><b class="${c.confirmed ? 'mk-yes' : 'mk-no'}">${c.confirmed ? '属实' : '更正'}</b> ${esc(c.evidence)}
  <div>实际影响　${esc(mkImpactText(c.impact))} 元/股</div></div>`;
}
function mkFactSheet(t) {
  if (!t.checks) return '';
  return `<details class="mk-facts"><summary>第 ${t.round} 轮核查　${t.checks.map((c) => `<span class="${c.confirmed ? 'mk-yes' : 'mk-no'}">${c.id} ${c.confirmed ? '真' : '假'}</span>`).join('')}</summary>
  <p>影响按实际收盘价减去仅将该因素置为中性时的收盘价计算。传言本身不改价格，同一事件不重复计入，各项不可直接相加。</p>
  ${t.news.map((n, i) => `<article><b>${esc(n.id)}　${esc(n.source)}</b>${esc(n.claim)}　旁证：${esc(n.clue)}${mkVerdict(t.checks[i])}</article>`).join('')}</details>`;
}
function mkArchive(d) {
  return d.seed && d.version === 3
    ? `<details class="mk-panel mk-audit-panel mk-archive"><summary>全场报道核查 · 原文、旁证和价格影响</summary>${d.history.map(mkFactSheet).join('')}</details>`
    : '';
}
function mkSummary(d, last) {
  if (!last) return '<p>首轮尚未收盘。交齐全部订单后，这里会公布成交、收益与投资依据。</p>';
  const leaders = Math.max(...last.trades.map((t) => t.profit));
  const best = last.trades.flatMap((x, i) => (x.profit === leaders ? [d.names[i]] : []));
  const up = last.moves.filter((m, i) => m.next.price > last.quotes[i].price).length;
  const down = last.moves.filter((m, i) => m.next.price < last.quotes[i].price).length;
  return (
    `<div class="mk-summary"><b>第 ${last.round} 轮　${up} 涨 · ${down} 跌</b><div>本轮盈亏最高　${esc(best.join('、'))}　${mkFmt(leaders)} 元</div></div>` +
    mkNews(last.result)
  );
}
function mkHighlights(d, last) {
  if (!last) return '';
  return `<section class="mk-panel mk-highlights">
    <h3>${mkIcon(9)} 选手短评与成交 <small>第 ${last.round} 轮收盘 · 选手发言，非系统新闻</small></h3>
    ${mkFactSheet(last)}<div class="mk-reactions">${last.trades
      .map((t, i) => {
        const pnl = (t.profit > 0 ? '+' : '') + mkFmt(t.profit);
        return `<article>${portrait(d.names[i])}<div>
        <div class="mk-result-name"><b>${esc(d.names[i])}</b><strong class="${mkTone(t.profit)}">${pnl} 元</strong></div>
        <div class="mk-reason">${esc(t.reason)}</div>
        <div class="mk-deals">${t.fills.map((f) => `<span class="${f.qty > 0 ? 'gain' : 'loss'}">${f.qty > 0 ? '买' : '卖'} ${f.code} × ${Math.abs(f.qty)}</span>`).join('') || '未交易'}
          ${t.writeoffs.map(([code, n]) => `<span class="loss">${code} 注销 ${n} 股</span>`).join('')}
        </div>
        ${t.fills.length ? '<details><summary>成交价与手续费</summary>' + mkFills(t.fills) + '</details>' : ''}
      </div></article>`;
      })
      .join('')}</div></section>`;
}
function mkSurveys(d) {
  if (!d.research) return '';
  return `<details class="mk-panel mk-audit-panel mk-surveys"><summary>赛后调查核对 · 各席收到的线索与实际订单方向</summary>
    <p>方向指公司的内需或出口订单，不能直接预测股价。符号顺序为内需、出口。</p>
    ${d.research
      .map(
        ({ facts, reports }, r) => `<details><summary>第 ${r + 1} 轮</summary>
      <p>${facts
        .map(([a, b], j) =>
          d.history[r].quotes[j].price
            ? mkFirms[j].code +
              ' ' +
              (a > 0 ? '↑' : '↓') +
              (b > 0 ? '↑' : '↓') +
              ' · 景气 ' +
              mkSign(d.history[r].moves[j].next.trend)
            : '',
        )
        .filter(Boolean)
        .join('　')}</p>
      ${reports.map((h, i) => (h ? `<div><b>${esc(d.names[i])}</b>　${mkReportText(h)} · 实际${mkDirection(facts[h.firm][h.channel])}</div>` : '')).join('')}
    </details>`,
      )
      .join('')}</details>`;
}
function mkAudit(t) {
  return (
    '<h3>第 ' +
    t.round +
    ' 轮 · 收盘核算</h3>' +
    mkNews([...(t.bulletin || t.news), ...t.result]) +
    '<p>各项贡献单位为基点，合计封顶 ±2000，清算优先。价格四舍五入到分。</p><div class="mk-audit">' +
    t.moves
      .map(({ next, factors: f }, i) => {
        const q = t.quotes[i];
        return (
          '<article><b>' +
          mkFirms[i].name +
          '　' +
          mkMoney(q.price) +
          ' → ' +
          mkMoney(next.price) +
          '</b><div>' +
          (f
            ? '预期 ' +
              q.expect +
              '% · 实际 ' +
              next.growth +
              '% · 预期差 ' +
              mkSign(next.gap) +
              ' 个点' +
              (next.trend === undefined
                ? ''
                : ' · 景气 ' + mkSign(q.trend || 0) + ' → ' + mkSign(next.trend)) +
              '<br>政策 ' +
              f.policy +
              '　金属 ' +
              f.supply +
              '　业绩 ' +
              f.earnings +
              '　传导 ' +
              f.link +
              '　合同 ' +
              f.contract +
              '　审计 ' +
              f.audit +
              '　流动性 ' +
              f.liquidity +
              (f.bankrupt ? '　清算归零' : '')
            : '已退市') +
          '</div></article>'
        );
      })
      .join('') +
    '</div>'
  );
}
function mkBoard(d) {
  const last = mkLast(d),
    date = d.open?.round || last.round;
  const edition = d.open || last;
  const news = edition.news;
  const index = Math.round(
    (mkCurrent(d).reduce((a, x, i) => a + x.price / mkFirms[i].start, 0) * 1000) / 6,
  );
  return `<div class="mk-body">${mkHighlights(d, last)}<div class="mk-overview">
 <div class="mk-hero"><div><span>AMX${d.version}${d.version < 3 ? ' 旧规则' : ''}　/　虚构市场　${d.demo ? '· 合成演示' : ''}</span><h2>第 ${String(date).padStart(2, '0')} <small>/ ${d.rounds} 轮</small>　${mkPhase(d)}</h2>
 <details class="mk-proof"><summary>SHA-256　${d.commit.slice(0, 12)}…</summary><code>${d.commit}</code>${d.seed ? '<div>已公开种子</div><code>' + d.seed + '</code>' : ''}</details></div>
 <div class="mk-index"><span>等权指数 · 基准 1000</span><strong>${index}</strong>${mkCurve([1000, ...d.history.map((t) => (t.moves.reduce((a, m, i) => a + m.next.price / mkFirms[i].start, 0) * 1000) / 6)], '#92f7c3', 'all')}</div></div>
 <div class="mk-grid">${mkCards(d)}</div>
 ${edition.bulletin ? `<section class="mk-panel mk-bulletin"><h3>${mkIcon(8)} 公告与预期 <small>不参与辨伪</small></h3>${mkNews(edition.bulletin)}</section>` : ''}</div>
 <section class="mk-panel mk-wire">${edition.bulletin ? mkWire(edition, !d.open) : `<h3>${mkIcon(7)} 系统快讯 <small>${d.open ? '盘前' : '当轮盘前'}</small></h3>${mkNews(news)}`}</section>
 <section class="mk-panel mk-league"><h3>${mkIcon(8)} ${d.seed ? '最终排名' : '资产排行'}<small>净值走势　·　总资产　·　收益率</small></h3>${mkTable(d)}<p class="mk-foot">色条对应各公司，灰色为现金。展开选手可看持仓与最大回撤。</p></section>
 <section class="mk-panel mk-close"><h3>${mkIcon(9)} ${d.chat.length ? '本轮讨论 · 选手发言' : '收盘小结'}</h3>${d.chat.length ? mkOpinions(d, d.chat) + '<h4>上轮收盘</h4>' : ''}${mkSummary(d, last)}</section>
 ${mkArchive(d)}
 ${mkSurveys(d)}
 ${d.seed ? '<section class="mk-panel mk-final"><h3>已公开种子 · 可导出验证</h3><code>' + d.seed + '</code><p>开局承诺</p><code>' + d.commit + '</code></section>' : ''}
 ${d.history.length ? '<details class="mk-panel mk-audit-panel"><summary>逐项查账 · 收盘因子与已公开讨论</summary>' + mkAudit(last) + mkOpinions(d, last.chat) + '</details>' : ''}</div>`;
}
const mkLogo = '<div class="mk-logo">' + mkIcon(6) + ' AI 股神大赛</div>';
function mkAudience(d) {
  const old = document.querySelector('.mk');
  // Preserve expanded positions during collection, but repaint a different journal
  // even when imported with the same seed, round and phase.
  const key = JSON.stringify({ ...d, received: 0 });
  const badge = d.open && d.phase !== 'review' ? d.received + ' / ' + d.names.length + ' 已交' : '';
  if (old?.marketKey === key) {
    $('mkCount').textContent = badge;
    return;
  }
  $('app').innerHTML =
    '<div class="mk audience"><div class="mk-nav">' +
    mkLogo +
    '<b class="grow">虚拟资金 · 纸上交易</b><b id="mkCount">' +
    badge +
    '</b></div>' +
    mkBoard(d) +
    '</div>';
  document.querySelector('.mk').marketKey = key;
  window.scrollTo(0, 0);
}
