import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ConfigError, normalizeConfig } from '../src/config.js';

/** Builds a minimal valid document with some parts replaced. */
const document = (overrides) => ({ profile: { name: 'Ada' }, ...overrides });

test('fills in the defaults of a minimal document', () => {
  const config = normalizeConfig(document());
  assert.equal(config.lang, 'en');
  assert.equal(config.url, null);
  assert.deepEqual(config.items, []);
  assert.match(config.theme.background, /^#/);
});

test('rejects link targets that could run code', () => {
  const items = [{ title: 'x', url: 'javascript:alert(1)' }];
  assert.throws(() => normalizeConfig(document({ items })), /items\[0\]\.url/);
});

test('rejects theme values that could break out of the stylesheet', () => {
  for (const theme of [{ background: 'red;}' }, { font: 'x"; }' }]) {
    assert.throws(() => normalizeConfig(document({ theme })), ConfigError);
  }
});

test('rejects files outside the content folder', () => {
  for (const icon of ['../.env', 'images/../../.env', '/etc/passwd']) {
    const items = [{ title: 'x', url: 'https://example.com', icon }];
    assert.throws(() => normalizeConfig(document({ items })), /items\[0\]\.icon/, icon);
  }
});

test('reports every problem at once', () => {
  const items = [{ title: '', url: 'nope' }, { title: 'g', links: [{ title: 'y' }] }];
  assert.throws(() => normalizeConfig(document({ items })), (error) => {
    assert.match(error.message, /3 problem/);
    assert.match(error.message, /items\[1\]\.links\[0\]\.url/);
    return true;
  });
});
