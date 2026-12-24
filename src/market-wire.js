// AMX3 newsroom. It reads the economic inputs but has no way to change them.
// The public story object never carries the selected truth bit or registry.
const mkOutlets = [
  '港湾财经',
  '晨桥商报',
  '风帆通讯',
  '远岸观察',
  '南星周刊',
  '灯塔市场报',
  '石榴快讯',
  '方格商业',
];
const mkDesks = ['驻站记者称', '援引渠道商称', '根据走访记录称', '从行业简报获悉', '援引内部通报称'];
const mkEvidence = {
  home: ['经销商补货提速', '门店提货单减少', '内销签收总账'],
  away: ['出口订舱升温', '口岸报关量走低', '海关放行清单'],
  delivery: ['加班班次增加', '返工工单增多', '验收中心交付台账'],
  metal: ['提货排队延长', '港区空仓减少', '交割库盘点表'],
  credit: ['短拆报价下调', '拆借需求升温', '清算中心资金日报'],
  audit: ['担保登记增加', '授信备案平稳', '审计组函证回执'],
};
// Independent cross-checks use industry-specific observations, never a verdict.
const mkField = [
  ['冶炼厂补库加快', '矿区提货车减少', '散货船订舱增加', '外港矿砂装运放缓'],
  ['电芯排产加班', '车厂提货变慢', '海外电池包排柜增加', '电池出口舱位空置'],
  ['新车上险增加', '展厅退订增多', '滚装船班次加密', '海外经销商压库'],
  ['中转夜班增开', '分拨中心空闲', '跨境包裹积压待运', '国际航线减班'],
  ['门店补货提速', '商圈客流下滑', '海外仓周转加快', '跨境退货率抬头'],
  ['本地机房加装机柜', '园区用电负荷下降', '海外节点扩容', '境外机房退租增加'],
];
function mkMetric(topic, firm, label, value, alternative, unit, baseline, note) {
  return { topic, firm, label, value, alternative, unit, baseline, note };
}
function mkRegistry(firms, quotes, inputs, watch, bytes) {
  const { credit, metal } = inputs[0];
  const rows = [];
  // These two indices are observations of the same credit and supply shocks
  // used in pricing. The magnitude is descriptive; only the side of 100 matters.
  const indexed = (topic, i, label, direction, k, note) => {
    const amount = 2 + (bytes[k] % 15);
    const other = 2 + (bytes[k + 1] % 15);
    rows.push(
      mkMetric(topic, i, label, 100 + direction * amount, 100 - direction * other, '', 100, note),
    );
  };
  indexed('credit', null, '同业资金投放指数', credit, 0, '高于 100 对应宽松，低于 100 对应收紧');
  indexed(
    'metal',
    null,
    '港口可交割库存指数',
    -metal,
    2,
    '低于 100 对应金属紧缺，高于 100 对应供应宽松',
  );
  for (const [i, f] of firms.entries()) {
    if (!quotes[i].price) continue;
    const { demand, operation, uncovered } = inputs[i];
    indexed('home', i, f.name + '内销新单指数', demand[0], 4 + i * 4, '相对 100 的方向计入内需景气');
    indexed('away', i, f.name + '出口新单指数', demand[1], 6 + i * 4, '相对 100 的方向计入出口景气');
    const sample = bytes[4 + i * 4] ^ bytes[6 + i * 4];
    rows.push(
      mkMetric(
        'delivery',
        i,
        f.name + '交付效率指数',
        100 + operation,
        operation >= 0 ? 94 + (sample % 6) : 100 + (sample % 7),
        '',
        100,
        '偏离 100 的点数计入利润增速',
      ),
    );
    if (watch.includes(f.name))
      rows.push(
        mkMetric(
          'audit',
          i,
          f.name + '新增表外债务占资产比',
          uncovered,
          uncovered ? 0 : 6 + (sample % 16),
          '%',
          0,
          '补记债务影响审计扣分和现金流',
        ),
      );
  }
  return rows;
}
function mkCounterfactual(input, topic) {
  if (topic === 'home' || topic === 'away') {
    const demand = input.demand.slice();
    demand[topic === 'home' ? 0 : 1] = 0;
    return { ...input, demand };
  }
  const field = { credit: 'credit', metal: 'metal', delivery: 'operation', audit: 'uncovered' }[topic];
  return { ...input, [field]: 0 };
}
function mkImpact(row, firms, moves, inputs, recalc) {
  return firms.flatMap((f, j) => {
    if (!moves[j].factors || (row.firm !== null && j !== row.firm)) return [];
    const neutral = recalc(j, mkCounterfactual(inputs[j], row.topic));
    return [[f.code, moves[j].next.price - neutral.next.price]];
  });
}
export function mkImpactText(impact) {
  return (
    impact
      .map(([code, cents]) => code + ' ' + (cents > 0 ? '+' : '') + (cents / 100).toFixed(2))
      .join(' · ') || '无在市标的'
  );
}
export async function mkDispatch({ round, firms, quotes, inputs, watch, moves, draw, shuffle, recalc }) {
  const [plan, bytes, errors, leads, words, bylines] = await Promise.all(
    ['layout', 'registry', 'accuracy', 'checks', 'wording', 'bylines'].map(draw),
  );
  const count = 4 + (plan[0] % 3);
  const rows = mkRegistry(firms, quotes, inputs, watch, bytes);
  const shuffled = await shuffle('topics', rows);
  // Prefer a mix of primary orders and other facts; no seat or roster input.
  const demand = shuffled.filter((x) => x.topic === 'home' || x.topic === 'away');
  const others = shuffled.filter((x) => !demand.includes(x));
  const chosen = [...demand.slice(0, 2), ...others.slice(0, 1)];
  for (const x of shuffled) if (chosen.length < count && !chosen.includes(x)) chosen.push(x);
  while (chosen.length < count) chosen.push(shuffled[chosen.length % shuffled.length]);
  // Sometimes two independent desks publish contradictory numbers on one topic.
  if (plan[1] % 4 === 0 && rows.length >= count) chosen[count - 1] = chosen[plan[2] % (count - 1)];
  const flags = chosen.map((x, i) => errors[i] % 8 < 5);
  for (const [i, x] of chosen.entries()) {
    const first = chosen.indexOf(x);
    if (first !== i) flags[i] = !flags[first];
  }
  if (flags.every((x) => x === flags[0])) flags[plan[3] % count] = !flags[0];
  const order = await shuffle(
    'order',
    chosen.map((_, i) => i),
  );
  const sources = await shuffle('press', mkOutlets);
  const news = [],
    checks = [];
  for (const [position, i] of order.entries()) {
    const row = chosen[i],
      id = 'R' + round + '-' + (position + 1);
    let [up, down, record] = mkEvidence[row.topic];
    if (row.topic === 'home' || row.topic === 'away') {
      const idx = row.topic === 'home' ? 0 : 2;
      [up, down] = mkField[row.firm].slice(idx, idx + 2);
    }
    const positive =
      row.topic === 'metal'
        ? row.value < 100
        : row.topic === 'delivery'
          ? row.value >= 100
          : row.value > row.baseline;
    const corroborates = leads[i] % 8 < 5;
    const reported = flags[i] ? row.value : row.alternative;
    const source = sources[position];
    const phrase = mkDesks[bylines[i] % mkDesks.length];
    const figure = reported + row.unit;
    const claim = [
      phrase + '，' + row.label + '报 ' + figure + '。',
      '消息：' + row.label + '录得 ' + figure + '。',
      '追踪：' + row.label + '最新读数为 ' + figure + '。',
      phrase + '，' + row.label + '定在 ' + figure + '。',
    ][words[i] % 4];
    news.push({ id, source, claim, clue: positive === corroborates ? up : down });
    checks.push({
      id,
      topic: row.topic,
      firm: row.firm,
      reported,
      actual: row.value,
      confirmed: reported === row.value,
      evidence: record + '：' + row.label + '为' + row.value + row.unit + '。' + row.note + '。',
      impact: mkImpact(row, firms, moves, inputs, recalc),
    });
  }
  return { news, checks };
}
