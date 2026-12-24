// Offline sensitivity check, not an AI match. Every scenario uses the SAME AMX2
// markets. Check the shadow fills against production for the selected parameters.
import assert from 'node:assert/strict';
import { mkCash, mkFirms, mkWallet, mkCreate, mkClear, mkTerms } from '../src/market.js';
const runs = 200;
function play(s, strategy, fee, cap, seat = 0) {
  let w = mkWallet(),
    costs = 0;
  for (const day of s.tape) {
    const { quotes, forecast, round } = day;
    const report = s.research[round - 1].reports[seat];
    const order = quotes
      .map((q, i) => {
        const f = mkFirms[i];
        let score =
          (forecast.rate * f.credit + forecast.ore * f.metal) / 2 +
          22 * (f.base - q.expect + 0.6 * (q.trend || 0));
        if (strategy === '风向加调查' && report?.firm === i) score += 77 * report.direction;
        return { i, score };
      })
      .filter((x) => quotes[x.i].price)
      .sort((a, b) => b.score - a.score);
    const target = quotes.map(() => 0);
    if (strategy === '六股持有' && round > 1) target.splice(0, 6, ...w.shares);
    else if (strategy !== '持币') {
      let budget = 0.99;
      for (const { i, score } of order) {
        if (score <= 0 && strategy !== '六股持有') break;
        const weight = Math.min(budget, strategy === '六股持有' ? 0.165 : cap / 100);
        target[i] = Math.floor((weight * w.total) / quotes[i].price);
        budget -= weight;
      }
    }
    let cash = w.cash,
      available = w.cash;
    const shares = w.shares.slice(),
      orders = [];
    for (const { i } of order) {
      const price = quotes[i].price;
      const qty = Math.min(
        target[i] - shares[i],
        Math.floor((available * 10000) / (price * (10000 + fee))),
      );
      if (!qty) continue;
      const cost = Math.ceil((Math.abs(qty) * price * fee) / 10000);
      if (qty > 0) available -= qty * price + cost;
      cash -= qty * price + cost;
      costs += cost;
      shares[i] += qty;
      orders.push({ code: mkFirms[i].code, qty });
    }
    day.moves.forEach(({ next }, i) => {
      if (!next.price) shares[i] = 0;
    });
    const total = shares.reduce((a, v, i) => a + v * day.moves[i].next.price, cash);
    const peak = Math.max(total, w.peak);
    const next = {
      cash,
      shares,
      total,
      peak,
      drawdown: Math.max(w.drawdown, Math.round((10000 * (peak - total)) / peak)),
    };
    if (fee === mkTerms[0] && cap === mkTerms[1])
      assert.deepEqual(next, mkClear(w, day, orders, 2).wallet);
    w = next;
  }
  return [(w.total / mkCash - 1) * 100, w.drawdown / 100, (costs / mkCash) * 100];
}
const rows = new Map();
const hits = [0, 0];
for (let k = 0; k < runs; k++) {
  const s = await mkCreate(['甲', '乙'], 12, false, false, k.toString(16).padStart(64, '0'), 2);
  for (const { facts, reports } of s.research)
    reports.forEach((h, i) => {
      if (h && facts[h.firm][h.channel] === h.direction) hits[i]++;
    });
  for (const [fee, cap] of [
    [10, 100],
    [30, 50],
    [40, 50],
    [50, 50],
    [40, 40],
    [40, 60],
  ]) {
    for (const strategy of ['公开风向', '风向加调查', '六股持有', '持币']) {
      const key = [fee, cap, strategy].join('/');
      if (!rows.has(key)) rows.set(key, []);
      rows.get(key).push(play(s, strategy, fee, cap));
    }
  }
}
console.log('调查命中次数 / ' + runs * 12, hits);
console.log('费率bp/单股%/策略   平均收益%   低10%分位收益%   平均最大回撤%   平均费用占初始资产%');
for (const [key, samples] of rows) {
  const mean = (i) => samples.reduce((a, x) => a + x[i], 0) / runs;
  samples.sort((a, b) => a[0] - b[0]);
  console.log(
    key,
    ...[mean(0), samples[Math.floor(runs * 0.1)][0], mean(1), mean(2)].map((x) => x.toFixed(2)),
  );
}
