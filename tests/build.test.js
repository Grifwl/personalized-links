import assert from 'node:assert/strict';
import { cp, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { build } from '../src/build.js';
import { renderPage } from '../src/render.js';
import { normalizeConfig } from '../src/config.js';

/** Creates a temporary folder that is removed when the test ends. */
async function temporaryFolder(t) {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'personalized-links-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  return folder;
}

test('builds the example content with no missing or external files', async (t) => {
  const outDir = path.join(await temporaryFolder(t), 'dist');
  await build({ contentDir: 'content.example', outDir });
  const html = await readFile(path.join(outDir, 'index.html'), 'utf8');
  assert.match(html, /<h2>Projects<\/h2>/);
  const sources = [...html.matchAll(/(?:src|<link rel="(?:stylesheet|icon)"[^>]*href)="([^"]+)"/g)];
  assert.ok(sources.length >= 3);
  for (const [, source] of sources) {
    assert.ok(source.startsWith('/assets/'), source);
    await readFile(path.join(outDir, source));
  }
});

test('keeps the previous output when the content is broken', async (t) => {
  const folder = await temporaryFolder(t);
  const contentDir = path.join(folder, 'content');
  const outDir = path.join(folder, 'dist');
  await cp('content.example', contentDir, { recursive: true });
  await build({ contentDir, outDir });
  const before = await readdir(outDir, { recursive: true });
  await writeFile(path.join(contentDir, 'links.json'), '{ broken');
  await assert.rejects(build({ contentDir, outDir }), /not valid JSON/);
  assert.deepEqual(await readdir(outDir, { recursive: true }), before);
});

test('renders the small print only when it is configured', () => {
  const assets = { stylesheet: '/s.css', favicon: null, preview: null };
  const render = (footer) =>
    renderPage(normalizeConfig({ profile: { name: 'Ada' }, footer }), assets);
  assert.ok(!render(undefined).includes('<footer>'));
  const html = render({
    year: 2026,
    owner: 'Ada',
    links: [{ title: 'Source code', url: 'https://example.com/code' }],
  });
  assert.ok(html.includes('© 2026 Ada · <a href="https://example.com/code">Source code</a>'));
});

test('escapes text and keeps loose links and groups in order', () => {
  const link = (title) => ({ title, url: 'https://example.com/?a=1&b="2"' });
  const config = normalizeConfig({
    profile: { name: '<b>Ada</b>' },
    items: [link('one'), link('two'), { title: 'Group', links: [link('three')] }, link('four')],
  });
  const html = renderPage(config, { stylesheet: '/s.css', favicon: null, preview: null });
  assert.ok(!html.includes('<b>'));
  assert.ok(html.includes('?a=1&amp;b=&quot;2&quot;'));
  assert.equal(html.match(/<section>/g).length, 3);
  assert.deepEqual(html.match(/one|two|three|four/g), ['one', 'two', 'three', 'four']);
});
