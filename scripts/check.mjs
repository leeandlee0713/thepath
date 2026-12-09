import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {Script} from 'node:vm';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
assert.match(html, /<html lang="ko">/);
assert.match(html, /<title>THE PATH/);
const scripts = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
assert.ok(scripts.length, 'Application script must be present');
scripts.forEach(([, source], index) => new Script(source, {filename: `inline-${index}.js`}));
const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(([, id]) => id);
assert.equal(ids.length, new Set(ids).size, 'Static HTML IDs must be unique');
for (const [, url] of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
  assert.ok(!url.startsWith('/'), `Root asset path would break GitHub Pages: ${url}`);
}
assert.match(html, /localStorage\.getItem\(KEY\)/);
assert.match(html, /window\.addEventListener\('hashchange'/);
console.log('Passed: JavaScript syntax, HTML IDs, Korean metadata, browser storage and GitHub Pages path compatibility.');
