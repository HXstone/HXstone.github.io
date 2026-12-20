// Run from the repository root. Requires only Node.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { posix } from 'node:path';
import assert from 'node:assert/strict';

const singleFileGames = ['dino-run', 'minesweeper', 'tank-battle'].map(name => 'projects/' + name + '.html');
const pages = [
  'index.html', 'about.html', 'projects.html', 'notes.html', '404.html',
  ...readdirSync('notes').filter(name => name.endsWith('.html')).map(name => 'notes/' + name),
  'games/2359/index.html', 'phantom/dist/index.html', ...singleFileGames
];

function inlineHash(html, tag) {
  const blocks = html.split('<' + tag + '>');
  assert.equal(blocks.length, 2, 'Expected one inline ' + tag);
  const code = blocks[1].split('</' + tag + '>')[0].replaceAll('\r\n', '\n');
  return "'sha256-" + createHash('sha256').update(code).digest('base64') + "'";
}

for (const file of pages) {
  let html = readFileSync(file, 'utf8');
  if (singleFileGames.includes(file)) {
    const policy = "default-src 'none'; base-uri 'none'; form-action 'none'; script-src " +
      inlineHash(html, 'script') + "; style-src " + inlineHash(html, 'style');
    const tag = '<meta http-equiv="Content-Security-Policy" content="' + policy + '">';
    if (process.argv.includes('--update-hashes')) {
      html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, tag);
      writeFileSync(file, html);
    }
    assert.ok(html.includes(tag), file + ' needs updated CSP hashes');
  }
  assert.match(html, /<meta http-equiv="Content-Security-Policy" content="default-src 'none';/);
  assert.doesNotMatch(html, /unsafe-inline|unsafe-eval/);
  for (const [tag] of html.matchAll(/<a\s+[^>]+target="_blank"[^>]*>/gi)) {
    assert.match(tag, /rel="[^"]*noopener/);
  }
  for (const [, ref] of html.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
    if (/^(https:|mailto:|data:image\/)/.test(ref)) continue;
    const url = new URL(ref, 'https://local.invalid/' + file);
    assert.equal(url.origin, 'https://local.invalid');
    const path = posix.normalize(decodeURIComponent(url.pathname)).slice(1);
    assert.ok(existsSync(path), file + ' missing ' + path);
    if (url.hash) {
      const target = readFileSync(path, 'utf8');
      assert.ok(target.includes('id="' + url.hash.slice(1) + '"'), file + ' missing ' + ref);
    }
  }
}
console.log('Checked local links, anchors and policies on ' + pages.length + ' pages.');
