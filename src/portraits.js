import { clean } from './rules.js';
import { esc } from './views.js';

// These labels affect presentation only. Never use them to resolve a guess or a player.
const series = [
  [/^(?:openai[ -]+)?(?:chatgpt|gpt)(?=$|[0-9 ._/-])/u, 'astra'],
  [/^(?:anthropic[ -]+)?claude(?=$|[0-9 ._/-])/u, 'opus'],
  [/^(?:google[ -]+)?gemini(?=$|[0-9 ._/-])/u, 'gemini'],
  [/^(?:deepseek|深度求索)(?=$|[0-9 ._/-])/u, 'deepseek'],
  [/^(?:qwen|通义千问|千问)(?=$|[0-9 ._/-])/u, 'qwen'],
  [/^(?:glm|智谱(?:清言)?)(?=$|[0-9 ._/-])/u, 'glm'],
  [/^kimi(?=$|[0-9 ._/-])/u, 'kimi'],
  [/^grok(?=$|[0-9 ._/-])/u, 'grok'],
  [/^mimo(?=$|[0-9 ._/-])/u, 'mimo'],
  [/^(?:ernie|文心(?:一言)?)(?=$|[0-9 ._/-])/u, 'ernie'],
];
const characterNames = new Map([
  ['gpt astra', 'astra'],
  ['gpt sol', 'sol'],
  ['gpt-6.2 sol', 'sol'],
  ['claude opus', 'opus'],
  ['claude fable', 'fable'],
  ['claude fable 5.2', 'fable'],
  ['gemini', 'gemini'],
  ['gemini 4 hydrogen', 'hydrogen'],
  ['deepseek', 'deepseek'],
  ['qwen', 'qwen'],
  ['千问', 'qwen'],
  ['glm', 'glm'],
  ['kimi', 'kimi'],
  ['grok', 'grok'],
  ['mimo', 'mimo'],
  ['文心 ernie', 'ernie'],
  ['文心', 'ernie'],
  ['ernie', 'ernie'],
]);
export function portraitMatch(name) {
  const label = clean(name);
  if (characterNames.has(label)) return { id: characterNames.get(label), badge: '' };
  const match = series.find(([pattern]) => pattern.test(label));
  if (!match) return { id: null, badge: '通用占位' };
  let id = match[1];
  if (id === 'astra' && /\bsol\b/.test(label)) id = 'sol';
  if (id === 'opus' && /\bfable\b/.test(label)) id = 'fable';
  if (id === 'gemini' && /\bhydrogen\b/.test(label)) id = 'hydrogen';
  return { id, badge: '同系列图' };
}

// No name, external resource, file path or player id in the image attributes.
export function portrait(name) {
  const { id } = portraitMatch(name);
  if (!id)
    return '<svg class="portrait placeholder" aria-hidden="true" viewBox="0 0 64 64"><circle cx="32" cy="24" r="13"/><path d="M6 64C6 34 58 34 58 64Z"/></svg>';
  return (
    '<img class="portrait" width="40" height="40" alt="" src="data:image/webp;base64,' +
    embeddedArt[id] +
    '">'
  );
}
export function modelLabel(name) {
  const { badge } = portraitMatch(name);
  return (
    '<span class="model-label">' + esc(name) + (badge ? '<small>' + badge + '</small>' : '') + '</span>'
  );
}
export function portraitGrid(names, choose = false) {
  const tag = choose ? 'button' : 'div';
  return (
    '<div class="portraits">' +
    names
      .map(
        (name, i) =>
          '<' +
          tag +
          (choose ? ' type="button" data-choice="' + i + '"' : '') +
          '>' +
          portrait(name) +
          modelLabel(name) +
          '</' +
          tag +
          '>',
      )
      .join('') +
    '</div>'
  );
}
export function artInfo() {
  return (
    '<p>角色形象设计参考：小叶子XIYZ<br>美术和制作：喵了个猫了个咪了个猫</p>' +
    '<p>采用上游节目第 10 集起的角色设计，仅作游戏标识，非厂商官方头像。其他版本会标为同系列图，未识别的名称使用通用占位。</p>' +
    '<p class="source-url">' +
    esc(artSource.repository) +
    '</p><details><summary>逐图出处与 MIT 许可</summary>' +
    '<p>上游提交 ' +
    esc(artSource.commit) +
    '</p>' +
    artSource.images.map((x) => '<p>' + esc(x.name) + ' · ' + esc(x.path) + '</p>').join('') +
    '<pre>' +
    esc(artLicense) +
    '</pre></details>'
  );
}
