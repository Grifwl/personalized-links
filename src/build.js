import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { runBackup } from './backup.js';
import { CONTENT_DIR, ConfigError, loadConfig, runCli } from './config.js';
import { renderPage, renderTheme } from './render.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const TABLER_ICONS = path.join(ROOT, 'node_modules/@tabler/icons/icons/outline');

/**
 * Response headers for Cloudflare. The policy only allows files from the site
 * itself, so no third party can be contacted while the page loads. Everything
 * in /assets/ has a content hash in its name and can be cached forever.
 */
const HEADERS = `/*
  Content-Security-Policy: default-src 'none'; img-src 'self'; style-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'
  Referrer-Policy: strict-origin-when-cross-origin
  X-Content-Type-Options: nosniff

/assets/*
  Cache-Control: public, max-age=31536000, immutable
`;

/**
 * Loads the SVG markup of a social icon from the Tabler set.
 *
 * Brands are tried first ("github"), then general icons ("mail", "rss").
 *
 * @param {string} type Icon name.
 * @returns {Promise<string>} Inline SVG that inherits the text color.
 * @throws {ConfigError} If there is no such icon.
 */
async function loadSocialIcon(type) {
  for (const name of [`brand-${type}`, type]) {
    try {
      const svg = await readFile(path.join(TABLER_ICONS, `${name}.svg`), 'utf8');
      return svg.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' ')
        .replace('<svg', '<svg aria-hidden="true"').trim();
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  throw new ConfigError(`Unknown social icon "${type}". See https://tabler.io/icons for the available names.`);
}

/**
 * Builds the static site.
 *
 * The whole site is prepared in memory and only written at the end, so a
 * mistake in links.json never leaves a broken or half-written output folder.
 *
 * @param {{contentDir: string, outDir: string}} options Source folder with
 *   links.json, and output folder, which is emptied first.
 * @returns {Promise<{files: number, bytes: number}>} Size of the output.
 */
export async function build({ contentDir, outDir }) {
  const config = await loadConfig(contentDir);
  const output = new Map();

  /** Registers a file under a content-hashed name; returns its public path. */
  const emit = (name, extension, data) => {
    const hash = createHash('sha256').update(data).digest('hex').slice(0, 10);
    const file = `assets/${name}.${hash}${extension}`;
    output.set(file, data);
    return `/${file}`;
  };

  /** Reads a file named in links.json, explaining which one if missing. */
  const read = async (file) => {
    try {
      return await readFile(path.join(contentDir, file));
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      throw new ConfigError(`File not found: ${path.join(contentDir, file)}`);
    }
  };

  /**
   * Publishes an image scaled down to the size it is displayed at. The size
   * should be three times the CSS one, to look sharp on phone screens.
   *
   * ICO files are published untouched because sharp cannot read them, and so
   * are SVG ones, unless a specific bitmap format is requested.
   */
  const image = async (file, size, format = 'webp') => {
    if (!file) return null;
    const { name } = path.parse(file);
    const extension = path.extname(file).toLowerCase();
    const source = await read(file);
    if (extension === '.ico' || (extension === '.svg' && format === 'webp')) {
      return emit(name, extension, source);
    }
    try {
      const picture = sharp(source, { animated: format === 'webp' })
        .resize(size, size, { fit: 'inside', withoutEnlargement: true });
      // JPEG has no transparency; without this it would turn black.
      if (format === 'jpeg') picture.flatten({ background: config.theme.background });
      return emit(name, `.${format}`, await picture.toFormat(format).toBuffer());
    } catch (error) {
      throw new ConfigError(`Cannot read image ${path.join(contentDir, file)}: ${error.message}`);
    }
  };

  const publishLink = async (link) => ({ ...link, icon: await image(link.icon, 144) });

  const { avatar } = config.profile;
  const { fontFile } = config.theme;
  const page = {
    ...config,
    profile: { ...config.profile, avatar: await image(avatar, 288) },
    social: await Promise.all(config.social.map(
      async (entry) => ({ ...entry, svg: await loadSocialIcon(entry.type) }))),
    items: await Promise.all(config.items.map(async (item) => (item.links
      ? { ...item, links: await Promise.all(item.links.map(publishLink)) }
      : publishLink(item)))),
  };
  const fontUrl = fontFile
    ? emit(path.parse(fontFile).name, path.extname(fontFile), await read(fontFile)) : null;
  const css = renderTheme(config.theme, fontUrl)
    + await readFile(path.join(ROOT, 'src/style.css'), 'utf8');

  output.set('index.html', renderPage(page, {
    stylesheet: emit('style', '.css', css),
    // Not every browser or link previewer accepts WebP or SVG here.
    favicon: await image(avatar, 64, 'png'),
    preview: await image(avatar, 600, 'jpeg'),
  }));
  output.set('_headers', HEADERS);

  await rm(outDir, { recursive: true, force: true });
  let bytes = 0;
  for (const [file, data] of output) {
    const target = path.join(outDir, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, data);
    bytes += Buffer.byteLength(data);
  }
  return { files: output.size, bytes };
}

/**
 * Builds the site from the owner's content and then backs that content up.
 *
 * Going in this order means that only content known to be valid can replace
 * the previous backup.
 */
export async function buildAndBackup() {
  const { files, bytes } = await build({
    contentDir: path.join(ROOT, CONTENT_DIR),
    outDir: path.join(ROOT, 'dist'),
  });
  console.log(`Built dist/: ${files} files, ${Math.round(bytes / 1024)} KB`);
  await runBackup();
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await runCli(buildAndBackup);
