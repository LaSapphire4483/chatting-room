import { readFileSync, writeFileSync } from 'node:fs';
const read = (f) => readFileSync('src/' + f, 'utf8');
const metadata = JSON.parse(readFileSync('art/sources.json', 'utf8'));
const art = Object.fromEntries(
  metadata.images.map(({ id }) => [id, readFileSync('art/avatars/' + id + '.webp').toString('base64')]),
);
const license = readFileSync('art/LICENSE', 'utf8');
const inline = (value) => JSON.stringify(value).replaceAll('<', '\\u003c');
const script = [
  'office',
  'topics',
  'rules',
  'state',
  'protocol',
  'public',
  'recaps',
  'portraits',
  'views',
  'storage',
  'market-wire',
  'market',
  'market-view',
  'market-ui',
  'app',
]
  .map((f) =>
    read(f + '.js')
      .replace(/^import [^;]+;/gm, '')
      .replace(/^export /gm, ''),
  )
  .join('\n');
writeFileSync(
  'AI-Masquerade.html',
  `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>AI 假面聊天室</title><style>${read('style.css')}${read('market.css')}</style></head>
<body><main id="app"></main><script>'use strict';(function(){
document.currentScript.remove();
const artSource=${inline(metadata)},artLicense=${inline(license)},embeddedArt=${inline(art)};
${script}
})()</script></body></html>`,
);
