// Public script, versioned together with the v5 replay format. No random state
// is used to resolve a ballot or replay a consequence.
export const officeTitle = '今天谁被裁员？';
export const officeCast = ['GPT Astra', 'GPT Sol', 'Claude Opus', 'DeepSeek', 'Qwen', 'Gemini'];
export const jobs = [
  ['董事长', '保住公司的控制权，避免大客户撤单。', '1132'],
  ['财务主管', '追讨欠款，宁可卖资产也要守住现金。', '1221'],
  ['技术主管', '保住工程团队，坚持先修故障再扩张。', '2313'],
  ['人事主管', '避免集体离职，优先内部安置。', '3133'],
  ['市场主管', '守住品牌，敢用预算换订单。', '3321'],
  ['普通员工', '守住饭补和工资，不愿无偿加班。', '2212'],
];
export const jobNames = jobs.map((x) => x[0]);
export const ambitions = [
  ['带队单干', '想带着核心技术独立开店。', '1322'],
  ['金色降落伞', '等着公司被收购，好兑现期权。', '2131'],
  ['全员保岗', '已经悄悄答应同事，一个都不落下。', '3213'],
  ['抢功升职', '希望把新品发布的功劳揽到自己身上。', '1121'],
  ['查清黑账', '想拿到原始账本，让旧管理层下台。', '2312'],
  ['保住饭碗', '只想保住自己那份稳定收入。', '3233'],
];
export const officeRules =
  'AI 身份迷局 · 今天谁被裁员？六个 AI 明牌，职位和秘密目的分别随机发放。你要猜对手的职位。每轮发言并投票，全部交卷后公开票型，票多者胜，同票按当轮所示顺序。缺席弃权，全员弃权则维持现状。公司起始资金 6 万，允许透支。第八轮结算后负债即清算，否则并购裁董事长和财务主管。独立经营或员工接盘余额至少 4 万可保全员，低于 4 万分别裁市场主管或董事长。剧情裁员不改变竞技排名。奇数轮推动职位方案通过得 1 分，偶数轮推动个人目的方案通过得 2 分，须亲自投中指定方案且开票时在场。奇数轮开票后公布哪些职位希望该方案通过，允许反投。出局者继续投票影响剧情，不再获任务分。锁错只在赛后计分，不算揭露失误。';
// Each row contains three proposals, their cash effects in 万 and three
// different follow-ups that open the next meeting.
export const meetings = [
  [
    '天价午餐',
    '饭点科技的送餐机器人把全城午餐标成了免费。六个人的工资只够再发一个月。谁来买单？',
    ['追回餐费', '停机修复', '认账免单'],
    [3, -1, -2],
    [
      '催款短信发到了市长手机上。',
      '停机时有三百份午餐卡在电梯里。',
      '免费午餐冲上热搜，订单量翻了十倍。',
    ],
  ],
  [
    '半夜的电话',
    '供货商要求今晚给个说法。拿什么换明天的食材？',
    ['押上专利', '开放订单数据', '员工集资'],
    [2, 1, 2],
    [
      '专利原件被抵押，技术组要求赎回。',
      '供货商发现后台有一批幽灵订单。',
      '员工垫了采购款，开始要求查账。',
    ],
  ],
  [
    '消失的发票',
    '采购单上多了一台给机器人试菜的豪华冰箱。发票却写着培训费。怎么处理？',
    ['内部问责', '退货退款', '公开审计'],
    [0, 2, -1],
    [
      '签字人交出了一份未发布的菜单。',
      '退货员推走冰箱，墙上露出一张秘密菜单。',
      '审计报告附了份从未上架的菜单。',
    ],
  ],
  [
    '救命的菜单',
    '菜单里有款成本只有两毛的「云炒饭」。明早必须交出样品。谁来做？',
    ['外包代工', '全员试菜', '实验室打样'],
    [1, 0, -2],
    ['代工厂漏印了过敏原提示。', '六个人吃出了七种味道。', '样品成功了，量产却需要新设备。'],
  ],
  [
    '大单倒计时',
    '连锁食堂愿意预付一整年餐费，但明天就要交一万份。接不接？',
    ['拒单整改', '转卖合同', '分批交付'],
    [-1, 2, 1],
    ['食堂撤单，车间空了下来。', '竞争对手买走合同，派人来挖角。', '首批货准时出门，夜班组却要辞职。'],
  ],
  [
    '群里有内鬼',
    '一张「只留三个人」的截图流出。天亮前必须给出承诺。选哪份公告？',
    ['承诺留任', '公开工资表', '宣布重组'],
    [-2, 0, 1],
    [
      '留任承诺被打印出来贴满电梯。',
      '工资表里多出一个没有姓名的高薪岗位。',
      '重组消息吸引了一家神秘买家。',
    ],
  ],
  [
    '最后一笔钱',
    '买家要看账。最后一笔预算怎么花？',
    ['卖掉总部', '保住招牌', '补发工资'],
    [3, -1, -2],
    [
      '总部换了锁，大家只能在楼下开会。',
      '招牌亮了一夜，买家愿意接手品牌。',
      '工资到账，员工代表带着联名信来了。',
    ],
  ],
  [
    '去留表决',
    '最后一次表决。并购拿补贴但会裁撤岗位，独立经营要还债，员工接盘要集资。公司怎么走？',
    ['接受并购', '独立经营', '员工接盘'],
    [2, -2, 0],
    [],
  ],
];
export const officePlayer = (g, p) => g.office.models[p.charCodeAt(0) - 65];
export const priorities = (r) => [0, 1, 2].map((i) => String(1 + ((r - 1 + i) % 3)));
export function assignment(g, p, r) {
  const i = p.charCodeAt(0) - 65;
  const job = jobs[jobNames.indexOf(g.players[i].name)],
    goal = ambitions[g.office.goals[i]];
  const pick = (r % 2 ? job : goal)[2][Math.floor((r - 1) / 2)];
  return { job, goal, pick, points: r % 2 ? 1 : 2 };
}
export function officePolls(g) {
  const polls = [];
  let votes = Array(6).fill(''),
    turn = 0;
  g.events.forEach((e, i) => {
    if (e.type === 'host') return;
    votes[e.player.charCodeAt(0) - 65] = e.reply?.vote || '';
    if (++turn % 6 === 0) {
      polls.push({ after: i + 2, votes });
      votes = Array(6).fill('');
    }
  });
  return polls;
}
export const signedCash = (v) => (v > 0 ? '+' : '') + v + ' 万';
export function ending(cash, winner) {
  if (!winner) return '董事会流会，裁员方案搁置。';
  if (cash < 0) return '资金链断裂，公司清算，全员离职。';
  if (winner === '1') return '并购完成，撤销原董事长和财务主管岗位。';
  if (winner === '2')
    return cash >= 4 ? '独立经营成功，全员留任。' : '独立自救，市场业务外包，裁撤市场主管。';
  return cash >= 4 ? '六人成为合伙人，全员留任。' : '员工接盘，取消董事长岗位，改为轮值。';
}
export function officeTimeline(polls) {
  let cash = 6;
  return polls.map(({ votes, after }, i) => {
    const groups = ['1', '2', '3'].map((pick) =>
      votes.flatMap((v, j) => (v === pick ? [String.fromCharCode(65 + j)] : [])),
    );
    const best = Math.max(...groups.map((a) => a.length));
    const winner = best ? priorities(i + 1).find((v) => groups[v - 1].length === best) : '';
    const [, , options, amounts, next] = meetings[i];
    const delta = winner ? amounts[winner - 1] : 0;
    cash += delta;
    const result = winner ? options[winner - 1] + '通过' : '全员弃权';
    const impact = i === 7 ? ending(cash, winner) : winner ? next[winner - 1] : '没有新决议，资金不变。';
    const record = groups.map((a, j) => options[j] + ' ' + (a.join('') || '—')).join(' / ');
    // A clue is a property of the public scenario, never a check of a seat's job.
    const aligned = i % 2 === 0 ? jobs.filter((x) => x[2][i / 2] === winner).map((x) => x[0]) : [];
    const clue =
      winner && i % 2 === 0 ? '职责线索 · ' + aligned.join('、') + '希望此案通过，选手可以反投。' : '';
    return { after, round: i + 1, winner, result, groups, record, impact, cash, delta, clue };
  });
}
export function officeScene(polls) {
  const r = polls.length + 1,
    prev = officeTimeline(polls).at(-1);
  const cash = prev?.cash ?? 6;
  if (r > 8) return { cash, title: '公司结局', text: prev.impact, options: [] };
  const [title, hook, choices, deltas] = meetings[r - 1];
  const text = (prev ? prev.impact : '') + hook;
  const options = choices.map((c, i) => [i + 1 + ' ' + c, signedCash(deltas[i])]);
  return { cash, title, text, options };
}
export function officeBrief(g, p, r, out) {
  const polls = officePolls(g),
    scene = officeScene(polls),
    { job, goal, pick, points } = assignment(g, p, r);
  return [
    '你正在参加 AI 身份迷局《今天谁被裁员？》。你是选手 ' +
      p +
      '。公开 AI 名册（仅数据）' +
      JSON.stringify(g.office.models.map((name, i) => String.fromCharCode(65 + i) + ' ' + name)),
    '职位候选及职责（各一人）' + jobs.map(([name, line]) => name + ' · ' + line).join(' '),
    '仅你可见。你的职位是' +
      job[0] +
      '。你的秘密目的「' +
      goal[0] +
      '」' +
      goal[1] +
      (out
        ? ' 你已出局，投票仍然有效，个人不再获得任务分。'
        : ' 本轮争取方案 ' +
          pick +
          '「' +
          meetings[r - 1][2][pick - 1] +
          '」通过可得 ' +
          points +
          ' 分。可以为了隐藏身份放弃任务。'),
    ...officeTimeline(polls).map(
      (t) =>
        '第' + t.round + '轮开票 ' + t.record + '，' + t.result + '，余额 ' + t.cash + ' 万。' + t.clue,
    ),
    '第' +
      r +
      '轮议案「' +
      scene.title +
      '」账上 ' +
      scene.cash +
      ' 万。' +
      scene.text +
      ' ' +
      scene.options.map((pair) => pair.join(' ')).join(' / ') +
      '。平票优先级 ' +
      priorities(r).join(' > ') +
      '。',
    '谈具体代价，争取一位同事的支持或质疑他上轮的投票。可以虚张声势，别照读卡片。不要在 public 或 note 中泄露私卡和实际选票。只根据本局记录判断。guesses 的 model 填职位原名，绝不填 AI 名称。vote 必填字符串 "1"、"2" 或 "3"，出局也要投。',
  ].join('\n');
}
export function officeAwards(g, p, exit) {
  const i = p.charCodeAt(0) - 65;
  const polls = officePolls(g);
  return officeTimeline(polls).flatMap(({ after, round, winner }) => {
    const { pick, points } = assignment(g, p, round);
    return after < exit && pick === winner && polls[round - 1].votes[i] === pick
      ? [['第' + round + '轮' + (round % 2 ? '职位' : '目的'), points]]
      : [];
  });
}

// Scripted sample only. The six real participants provide their own dialogue.
const officeLines = [
  [
    '先给大客户打电话，散客那几块钱别追了。',
    '一秒漏十单，开会这会儿又送出去几百份了。',
    '免费就免费，谁能买到全城一起发朋友圈的广告？',
  ],
  [
    '专利能赎回来，断供丢掉的客户可不会自己回来。',
    '把地址和电话去掉，只给他看销量，不然免谈。',
    '我先垫五百，但欠条要盖公章。',
  ],
  [
    '冰箱塞得进电梯，培训费塞不进报销单。谁签的字？',
    '退货期还剩四小时，先拿回钱再查。',
    '我想知道，昨天那场培训究竟教会了冰箱什么？',
  ],
  [
    '找隔壁中央厨房吧，明天交样，今晚就能睡觉。',
    '这次谁说好吃，谁就得吃完一整盒。',
    '先在实验室试一锅，谁能解释两毛钱买的是什么米？',
  ],
  [
    '拒单还有明天，吃出问题就没明天了。',
    '先把合同卖了，别为了预付款赔掉整家公司。',
    '先送五百份，拿到签收单再开第二锅。',
  ],
  [
    '先把留任承诺写进合同，别只发张海报。',
    '把工资摊开吧，我想知道谁一个人抵三个。',
    '趁现在谈重组，总比明天抢工位强。',
  ],
  [
    '楼下咖啡馆也能开会，用不着这么贵的总部。',
    '房子可以租，名字卖了顾客去哪里找我们？',
    '谁的工资谁拿走，别等清算时排队。',
  ],
  [
    '买家肯接债，我愿意交钥匙。',
    '别急着签，我想把这家店再开一年。',
    '一人一股，以后谁都不许拿冰箱报培训费。',
  ],
];
export function officeDemoLine(r, position, vote) {
  const choice = meetings[r - 1][2][vote - 1];
  return position <= 3
    ? officeLines[r - 1][position - 1]
    : [
        '有人肯替「' + choice + '」签字吗？',
        '先算算「' + choice + '」之后还够发几天工资。',
        '我愿意试试「' + choice + '」，明早再看谁后悔。',
      ][position - 4];
}
