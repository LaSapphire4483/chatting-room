import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { portraitMatch } from '../src/portraits.js';
import { examples, create } from '../src/rules.js';
import { restore, state } from '../src/state.js';
import { screenData, publicLog } from '../src/public.js';
import { promptFor } from '../src/protocol.js';

const manifest = JSON.parse(readFileSync('art/sources.json'));
test('13 张授权常态图、默认名单及版本匹配边界', () => {
  assert.equal(manifest.images.length, 13);
  for (const item of manifest.images) {
    assert.match(
      item.path,
      /^art\/(?:v2\/expressions\/[^/]+\/01_常态|expressions\/GPT_[大小]_(?:Astra|Sol)\/常态)\.png$/u,
    );
    assert.deepEqual(portraitMatch(item.name), { id: item.id, badge: '' });
    const webp = readFileSync('art/avatars/' + item.id + '.webp');
    assert.equal(webp.toString('ascii', 8, 12), 'WEBP');
    assert.ok(item.crop.every((n) => n >= 0));
  }
  for (const name of examples) assert.equal(portraitMatch(name).badge, '');
  assert.deepEqual(portraitMatch(' Gemini Neon '), { id: 'gemini', badge: '同系列图' });
  assert.equal(portraitMatch('Claude Fable 7').id, 'fable');
  assert.equal(portraitMatch('GPT-6.2 Sol').id, 'sol');
  for (const name of ['豆包', 'MyGemini', 'Opus', '<img src=x>', '未知模型', 'GPTish'])
    assert.equal(portraitMatch(name).id, null);
});
test('头像只用于显示，旧存档、提示、观众和匿名回放不携带图像', () => {
  const legacy = JSON.parse(readFileSync('examples/demo.json'));
  const s = restore(legacy);
  assert.equal(s.turn, 60);
  assert(legacy.pool.includes('Gemini Neon'));
  for (let i = 0; i <= legacy.players.length + 3; i++) {
    legacy.stage = i;
    const view = screenData(legacy, s);
    assert.deepEqual(
      view.cards ?? [],
      legacy.players.slice(0, Math.max(0, i - 1)).map((x) => x.name),
    );
    assert.doesNotMatch(
      JSON.stringify([view, publicLog(legacy, s)]),
      /webp|portrait|github|art\/|base64/,
    );
  }
  const g = create({ title: '临时', slots: examples.map((name) => ({ name, enabled: true })) });
  const st = state(g);
  assert.doesNotMatch(promptFor(g, st, true), /webp|portrait|github|art\/|base64|头像/);
  const swapped = structuredClone(g);
  swapped.players.reverse();
  assert.deepEqual(screenData(g, st), screenData(swapped, state(swapped)));
});
