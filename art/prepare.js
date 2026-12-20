// Optional asset maintenance command. Supply a checkout of the pinned upstream revision.
import { readFileSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
const source = process.argv[2];
if (!source) throw Error('需要上游仓库的本地路径');
const manifest = JSON.parse(readFileSync('art/sources.json', 'utf8'));
mkdirSync('art/avatars', { recursive: true });
for (const {
  id,
  path,
  sha,
  crop: [x, y, w],
} of manifest.images) {
  const input = join(source, path);
  const data = readFileSync(input);
  const blob = createHash('sha1')
    .update('blob ' + data.length + '\0')
    .update(data)
    .digest('hex');
  if (blob !== sha) throw Error('原图与上游版本不符 ' + path);
  execFileSync('convert', [
    input,
    '-crop',
    w + 'x' + w + '+' + x + '+' + y,
    '+repage',
    '-resize',
    '192x192',
    '-strip',
    '-quality',
    '86',
    '-define',
    'webp:method=6',
    'art/avatars/' + id + '.webp',
  ]);
}
