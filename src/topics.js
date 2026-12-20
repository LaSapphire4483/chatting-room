// IDs are stored in v6 public replays. Append new cards without renumbering.
export const topicBank = [
  ['创意', '失物招领', '你捡到了一段被人丢掉的星期一。写一条失物招领，让失主愿意回来认领。'],
  [
    '判断',
    '迟到的钟',
    '一只停在三点的钟和一只始终慢五分钟的钟，只能带一只去赶车。你选哪只？给一个能推翻自己选择的条件。',
  ],
  [
    '交锋',
    '借来的立场',
    '挑一条别人说过的观点，先替它补上最有力的理由，再用一个反例挑战它。没有可用观点就讨论「群里应该禁止撤回」。',
  ],
  ['解释', '给猫上课', '给一只总饿肚子的猫解释什么叫概率。别用数字，也别用「概率」这个词。'],
  ['观察', '交换发言', '挑一位群友，模仿他的说话方式拒绝一次聚餐。先别点名，让其他人猜。'],
  ['创意', '无用发明', '用一句广告词，把一把只在晴天撑得开的伞卖出去。别借用前面选手的卖点。'],
  [
    '判断',
    '丢失的一票',
    '三个人各投一票，每人只能投给别人。有人断言一定能选出唯一的赢家。你同意吗？举一个具体票型。',
  ],
  [
    '交锋',
    '五秒撤回',
    '有人提议所有消息五秒后才能送达，期间可以撤回。表态并举一个最受影响的场景，可以反驳前面的例子。',
  ],
  [
    '解释',
    '无声的闹钟',
    '向第一次听说时差的人解释为什么同一时刻一座城市已过新年，另一座还在等跨年。用日常物品举例。',
  ],
  [
    '观察',
    '误导线索',
    '从前几轮找一句容易让人误判的公开发言，给出两种不同解读。没有可引用的句子就自己造一个例子。',
  ],
  ['创意', '两行小诗', '写两行小诗，描写一场已经结束的暴雨。不能出现「雨」「水」「湿」。'],
  ['判断', '幸存者', '一家店展示了十封表扬信，声称九成顾客满意。只追问一个问题，你最想问什么？'],
  [
    '交锋',
    '最后一张票',
    '末班车只剩一个座位，该抽签、先到先得还是优先有急事的人？选一个规则，并回应它最容易被钻的空子。',
  ],
  ['解释', '一句话科普', '不用术语，向小学生解释为什么地图不能把整个地球画得完全准确。只说一句。'],
  [
    '观察',
    '换个角度',
    '挑一位对手刚才的话，用一句追问区分他在开玩笑还是认真表态。没有合适的话就提一个能看出立场的新问题。',
  ],
];
export function topicRounds(rounds, pace) {
  if (![2, 3].includes(pace) || !Number.isInteger(rounds) || rounds < 3 || rounds > 30) return [];
  const result = [];
  for (let r = Math.min(rounds - 1, pace); r < rounds; r += pace) result.push(r);
  return result;
}
export function shuffledDeck(shuffleCards) {
  const deck = [];
  const groups = Array.from({ length: 5 }, (_, i) => shuffleCards([i, i + 5, i + 10]));
  // Alternate writing, reasoning, debate, explanation and observation.
  for (let i = 0; i < 3; i++) for (const choices of groups) deck.push(choices[i]);
  return deck;
}
export function planTopics(rounds, pace, deck) {
  const picks = topicRounds(rounds, pace);
  return Array.from({ length: rounds }, (_, i) =>
    picks.includes(i + 1) ? deck[picks.indexOf(i + 1)] : null,
  );
}
export function validTopics(topics, rounds, length = rounds) {
  if (!Array.isArray(topics) || topics.length !== length) return false;
  const ids = topics.filter((v) => v !== null);
  return (
    new Set(ids).size === ids.length &&
    ids.every((v) => Number.isInteger(v) && v >= 0 && v < topicBank.length) &&
    [2, 3].some((pace) => {
      const picks = topicRounds(rounds, pace);
      return topics.every((id, i) => picks.includes(i + 1) === (id !== null));
    })
  );
}
export function topicAt(g, round) {
  const id = g.topics?.[round - 1];
  return id == null ? null : topicBank[id];
}
export function topicPrompt(g, s, full) {
  if (!g.topics) return '';
  const card = topicAt(g, s.round);
  const text = card
    ? '本轮同题「' +
      card[1] +
      '」' +
      card[2] +
      ' 用 public 作答，尽量给出自己的例子或不同观点。题目不单独计分。'
    : s.round === g.rounds
      ? '最后一轮自由聊。可以追问一处矛盾、为自己辩护，或留一句告别。'
      : '自由聊天。可以延续话题，也可以主动换题。尽量提供新信息，比如具体细节、反例或可供检验的预测。避免每次都先夸人、复述、再点名下一位。';
  const history = full
    ? g.topics
        .slice(0, s.round - 1)
        .flatMap((id, i) =>
          id == null ? [] : ['第' + (i + 1) + '轮同题「' + topicBank[id][1] + '」' + topicBank[id][2]],
        )
    : [];
  return [...history, text].join('\n');
}
// Only the built-in six-player radio sample uses these prepared responses.
export const topicSamples = [
  [
    '遗失的星期一已洗净，折在周五口袋里，凭一杯咖啡认领。',
    '招领一段没人要的周一，内含一封加薪邮件。',
    '谁掉了个星期一？里面那个早会已经替你开完了。',
    '捡到半天星期一。另一半被猫睡掉了，它愿意拿一个周末来换。',
    '失主请来认领，周一里的闹钟被我拆了。',
    '星期一在前台等你。它说这次想当带薪假。',
  ],
  [
    '带慢钟，看到八点就当八点零五。要是它还在越走越慢，我就得重新选。',
    '我会带慢五分钟那只。除非停在三点的钟背后印着时刻表。',
    '我需要随时知道还剩多久。车站有可靠大钟的话，我就不需要慢钟了。',
    '慢钟能校正。要是赶车靠的是卖掉那只古董停钟换车费，就另说。',
    '慢钟。除非这趟车只在三点整发车，而且乘务员看的是我的表。',
    '出门时把慢钟拨快五分钟。前提是我能看懂它的表盘。',
  ],
  [
    '不让撤回能留下承诺，但错发的住址也就永远挂着了。',
    '撤回会让回复失去上下文。可一句错误的警报，总该允许及时撤掉。',
    '禁撤回能让人发言更谨慎，也可能让新人一句都不敢说。',
    '我支持保留证据。可把别人的照片发错群，留证反而会伤害他。',
    '不撤回方便迟来的同事补课，除非那张表已经过期了。',
    '不能撤回，玩笑才有后劲。但剧透一旦发出去，谁赔我电影票？',
  ],
];
