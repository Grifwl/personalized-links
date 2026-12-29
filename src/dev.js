import { watch } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildAndBackup } from './build.js';
import { CONTENT_DIR, runCli } from './config.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const DIST = path.join(ROOT, 'dist');
const PORT = Number(process.env.PORT) || 8080;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

/**
 * Rebuilds after each change. Editors often fire several events per save, so
 * they are merged by waiting for a short quiet period; builds are chained so
 * that two of them never write to dist/ at the same time.
 */
let timer;
let queue = Promise.resolve();
function scheduleBuild() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    queue = queue.then(() => runCli(buildAndBackup));
  }, 200);
}

await runCli(buildAndBackup);
watch(path.join(ROOT, CONTENT_DIR), { recursive: true }, scheduleBuild);
watch(path.join(ROOT, 'src/style.css'), scheduleBuild);

// Only listens on this computer: it is a preview, not a public server.
createServer(async (request, response) => {
  const { pathname } = new URL(request.url, 'http://localhost');
  const file = path.join(DIST, pathname === '/' ? 'index.html' : path.normalize(pathname));
  try {
    if (!file.startsWith(DIST + path.sep)) throw new Error('Outside dist/');
    const data = await readFile(file);
    response.setHeader('Content-Type', MIME_TYPES[path.extname(file)] ?? 'application/octet-stream');
    response.end(data);
  } catch {
    response.writeHead(404).end('Not found');
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`Preview at http://localhost:${PORT} (reload the page after each change)`);
});
