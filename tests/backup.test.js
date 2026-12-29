import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { backup } from '../src/backup.js';

test('copies only changes and never deletes from the backup', async (t) => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'personalized-links-'));
  t.after(() => rm(folder, { recursive: true, force: true }));
  const source = path.join(folder, 'content');
  const target = path.join(folder, 'drive');
  await mkdir(path.join(source, 'images'), { recursive: true });
  await writeFile(path.join(source, 'links.json'), 'v1');
  await writeFile(path.join(source, 'images/a.png'), 'a');

  assert.equal((await backup(source, target)).length, 2);
  assert.deepEqual(await backup(source, target), []);

  await writeFile(path.join(source, 'links.json'), 'v2');
  await rm(path.join(source, 'images/a.png'));
  assert.deepEqual(await backup(source, target), ['links.json']);
  assert.equal(await readFile(path.join(target, 'links.json'), 'utf8'), 'v2');
  assert.equal(await readFile(path.join(target, 'images/a.png'), 'utf8'), 'a');
});

test('fails when the synced drive is not available', async () => {
  await assert.rejects(backup('content.example', path.join(os.tmpdir(), 'missing-drive', 'links')));
});
