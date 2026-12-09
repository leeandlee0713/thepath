import {copyFile, mkdir, rm, writeFile} from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
await rm(dist, {recursive: true, force: true});
await mkdir(dist, {recursive: true});
await copyFile(new URL('index.html', root), new URL('index.html', dist));
await writeFile(new URL('.nojekyll', dist), '');
console.log('Built dist/index.html for GitHub Pages.');
