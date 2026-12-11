import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createAssetCache } from '../lib/asset-cache.mjs';

test('release asset URLs stay together through HTML, stylesheets and module imports', async t => {
  const root = await mkdtemp(join(tmpdir(), 'congress-assets-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'brand'));
  await writeFile(join(root, 'index.html'), '<html>Congress</html>');
  await writeFile(join(root, 'app.js'), 'import { receipt } from "./receipt.mjs";');
  await writeFile(join(root, 'brand', 'logo.png'), Buffer.from([1, 2, 3]));
  const assets = createAssetCache(root);
  const suffix = '?v=' + assets.version;
  const rewrite = (source, extension) => assets.rewrite(Buffer.from(source), extension).toString();
  assert.match(assets.version, /^[a-f0-9]{16}$/);
  assert.equal(createAssetCache(root).version, assets.version);
  assert.equal(rewrite('<link href="./app.css"><script src="./app.js"></script><img src="./brand/logo.png">', '.html'),
    `<link href="./app.css${suffix}"><script src="./app.js${suffix}"></script><img src="./brand/logo.png${suffix}">`);
  assert.equal(rewrite('import { receipt } from "./receipt.mjs";\nimport "../app.js";\nexport { app } from "./app.js";\nimport("./app.js");', '.js'),
    `import { receipt } from "./receipt.mjs${suffix}";\nimport "../app.js${suffix}";\nexport { app } from "./app.js${suffix}";\nimport("./app.js${suffix}");`);
  assert.equal(rewrite('@font-face { src: url("./font.woff2"); } a { background: url(./image.webp); }', '.css'),
    `@font-face { src: url("./font.woff2${suffix}"); } a { background: url(./image.webp${suffix}); }`);
  assert.equal(rewrite('<img src="./brand/logo.png?size=2&amp;v=old#mark">', '.html'),
    `<img src="./brand/logo.png?size=2&amp;v=${assets.version}#mark">`);
  for (const value of ['https://example.test/app.js', '//example.test/app.css', '#mark', './api/register', './event.json']) {
    assert.equal(rewrite(`<a href="${value}">link</a>`, '.html'), `<a href="${value}">link</a>`);
  }
  assert.equal(rewrite('a { background: url(data:image/png;base64,abcd); }', '.css'), 'a { background: url(data:image/png;base64,abcd); }');
  const binary = Buffer.from([1, 2, 3]);
  assert.equal(assets.rewrite(binary, '.png'), binary);

  const current = new URL('https://aarea.am/congress/app.css' + suffix);
  assert.equal(assets.cacheControl(current, '.css'), 'public, max-age=31536000, immutable');
  for (const [path, extension] of [
    ['/congress/app.css', '.css'], ['/congress/app.css?v=old', '.css'],
    ['/congress/event.json' + suffix, '.json'], ['/congress/' + suffix, '.html'],
  ]) {
    assert.equal(assets.cacheControl(new URL(path, current), extension), 'no-store');
  }
  await writeFile(join(root, 'brand', 'logo.png'), Buffer.from([4, 5, 6]));
  assert.notEqual(createAssetCache(root).version, assets.version, 'updated images must get new URLs too');
});
