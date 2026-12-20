import { readFileSync, writeFileSync } from 'node:fs';
const read = (f) => readFileSync('src/' + f, 'utf8');
const script = ['rules', 'state', 'protocol', 'public', 'views', 'storage', 'app']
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
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>AI 假面聊天室</title><style>${read('style.css')}</style></head>
<body><main id="app"></main><script>'use strict';(function(){
document.currentScript.remove()
${script}
})()</script></body></html>`,
);
