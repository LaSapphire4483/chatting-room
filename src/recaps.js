// A recap belongs to the visible transcript, never to the event log.
// Quotes retain the original message number and do not make claims about intent.
const quoteSegments = new Intl.Segmenter('zh', { granularity: 'grapheme' });
function excerpt(text) {
  let result = '',
    length = 0;
  for (const { segment } of quoteSegments.segment(text.trim().replace(/\s+/gu, ' '))) {
    if (length++ === 32) return result + '…';
    result += segment;
  }
  return result;
}

function selectQuotes(lines) {
  const picks = new Map();
  const take = (line) => {
    if (line && picks.size < 3 && !picks.has(line.quote)) picks.set(line.quote, line);
  };
  // Keep the two ends of an explicit @ reference together where possible.
  for (const line of lines) {
    const mention = line.quote.match(/[@＠]\s*(?:选手\s*)?([A-Z])(?![A-Za-z0-9_])/u);
    if (!mention || mention[1] === line.by) continue;
    take(lines.find((x) => x.by === mention[1] && x.number < line.number));
    take(line);
    break;
  }
  take(lines.find((line) => /[?？]/u.test(line.quote)));
  take(lines[0]);
  take(lines.at(-1));
  return [...picks.values()].sort((a, b) => a.number - b.number);
}

// A partial round (including a replay paused before the last turn) stays silent.
// Absences close a turn, but only player-authored public text can be quoted.
export function roundRecaps(messages, count) {
  const cards = new Map();
  let round = 0,
    seen = new Set(),
    lines = [];
  messages.forEach(({ round: r, by, text, absent }, index) => {
    if (r !== round) {
      round = r;
      seen = new Set();
      lines = [];
    }
    if (!/^[A-Z]$/.test(by) || by.charCodeAt(0) - 65 >= count || seen.has(by)) return;
    seen.add(by);
    if (!absent && text.trim()) lines.push({ by, number: index + 1, quote: excerpt(text) });
    if (seen.size === count) {
      cards.set(index, {
        round,
        spoken: lines.length,
        absent: count - lines.length,
        quotes: selectQuotes(lines),
      });
    }
  });
  return cards;
}
