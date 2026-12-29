import { readFile } from 'node:fs/promises';
import path from 'node:path';

/** Folder holding the owner's personal data, relative to the project root. */
export const CONTENT_DIR = 'content';

/** Theme used for every value that links.json leaves out. */
const DEFAULT_THEME = {
  background: '#1f2933',
  text: '#ffffff',
  buttonBackground: '#ffffff',
  buttonText: '#1f2933',
  socialIcons: '#ffffff',
  font: 'system-ui',
  fontFile: null,
};

const COLOR_KEYS = ['background', 'text', 'buttonBackground', 'buttonText', 'socialIcons'];
const URL_PROTOCOLS = ['https:', 'http:', 'mailto:', 'tel:'];

/**
 * Error caused by the owner's data rather than by a bug, so callers can show
 * its message without a stack trace.
 */
export class ConfigError extends Error {}

/**
 * Validates a links.json document and fills in its defaults.
 *
 * All the problems are collected and reported together, so that a file with
 * several mistakes does not have to be fixed one build at a time.
 *
 * @param {unknown} raw Parsed content of links.json.
 * @returns {object} Normalized configuration, safe to hand to the renderer.
 * @throws {ConfigError} If anything is missing or malformed.
 */
export function normalizeConfig(raw) {
  const errors = [];
  const isObject = (value) =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

  /** Returns a trimmed string, recording an error if it is not usable. */
  const text = (value, where) => {
    if (typeof value === 'string' && value.trim()) return value.trim();
    errors.push(`${where}: expected a non-empty text`);
    return '';
  };

  /**
   * Returns a valid link target. The protocol list keeps out "javascript:"
   * URLs, which would run code when clicked.
   */
  const url = (value, where, protocols = URL_PROTOCOLS) => {
    if (typeof value === 'string' && URL.canParse(value)
      && protocols.includes(new URL(value).protocol)) return value;
    errors.push(`${where}: expected a full URL (${protocols.join(', ')})`);
    return '';
  };

  /**
   * Returns a file path inside the content folder, or null if not given.
   * Paths leaving that folder are rejected so that a typo can never publish
   * an unrelated file.
   */
  const file = (value, where) => {
    if (value === undefined || value === null) return null;
    if (typeof value === 'string' && value && !path.isAbsolute(value)
      && !path.normalize(value).startsWith('..')) return value;
    errors.push(`${where}: expected a path inside the content folder`);
    return null;
  };

  const link = (value, where) => {
    if (!isObject(value)) {
      errors.push(`${where}: expected an object`);
      return null;
    }
    return {
      title: text(value.title, `${where}.title`),
      url: url(value.url, `${where}.url`),
      icon: file(value.icon, `${where}.icon`),
    };
  };

  if (!isObject(raw)) throw new ConfigError('links.json must contain an object');

  /** Returns an optional list, recording an error if it is something else. */
  const list = (value, where) => {
    if (value === undefined) return [];
    if (Array.isArray(value)) return value;
    errors.push(`${where}: expected a list`);
    return [];
  };

  /** Returns the optional small print shown at the very bottom. */
  const footer = (value) => {
    if (value === undefined) return null;
    if (!isObject(value)) {
      errors.push('footer: expected an object');
      return null;
    }
    return {
      year: text(String(value.year ?? ''), 'footer.year'),
      owner: text(value.owner, 'footer.owner'),
      url: value.url === undefined ? null : url(value.url, 'footer.url'),
      links: list(value.links, 'footer.links')
        .map((entry, i) => link(entry, `footer.links[${i}]`)),
    };
  };

  const profile = isObject(raw.profile) ? raw.profile : {};
  const theme = { ...DEFAULT_THEME, ...(isObject(raw.theme) ? raw.theme : {}) };

  // Theme values end up inside the stylesheet, so only plain hex colors and
  // plain font names are let through.
  for (const key of COLOR_KEYS) {
    if (!/^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(theme[key])) {
      errors.push(`theme.${key}: expected a hex color such as #1f2933`);
    }
  }
  if (typeof theme.font !== 'string' || !/^[\w -]+$/.test(theme.font)) {
    errors.push('theme.font: expected a font name');
  }

  const config = {
    lang: raw.lang === undefined ? 'en' : text(raw.lang, 'lang'),
    url: raw.url === undefined ? null : url(raw.url, 'url', ['https:']),
    profile: {
      name: text(profile.name, 'profile.name'),
      description: profile.description === undefined
        ? null : text(profile.description, 'profile.description'),
      avatar: file(profile.avatar, 'profile.avatar'),
    },
    theme: { ...theme, fontFile: file(theme.fontFile, 'theme.fontFile') },
    social: list(raw.social, 'social').map((entry, i) => {
      const where = `social[${i}]`;
      const type = isObject(entry) ? entry.type : undefined;
      // The type becomes a file name when looking up the icon.
      if (typeof type !== 'string' || !/^[a-z0-9-]+$/.test(type)) {
        errors.push(`${where}.type: expected a lowercase icon name`);
      }
      return { type, url: url(entry?.url, `${where}.url`) };
    }),
    // An item is either a link or a group; groups are the ones with "links".
    items: list(raw.items, 'items').map((item, i) => {
      const where = `items[${i}]`;
      if (!isObject(item) || item.links === undefined) return link(item, where);
      return {
        title: text(item.title, `${where}.title`),
        links: list(item.links, `${where}.links`)
          .map((child, j) => link(child, `${where}.links[${j}]`)),
      };
    }),
    footer: footer(raw.footer),
  };

  if (errors.length) {
    throw new ConfigError(`links.json has ${errors.length} problem(s):\n  - ${errors.join('\n  - ')}`);
  }
  return config;
}

/**
 * Reads and validates links.json.
 *
 * @param {string} contentDir Folder containing links.json.
 * @returns {Promise<object>} Normalized configuration.
 * @throws {ConfigError} If the file is missing, is not JSON or is invalid.
 */
export async function loadConfig(contentDir) {
  const file = path.join(contentDir, 'links.json');
  let source;
  try {
    source = await readFile(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    throw new ConfigError(`${file} not found. Copy content.example/ to content/ and edit it.`);
  }
  let raw;
  try {
    raw = JSON.parse(source);
  } catch (error) {
    throw new ConfigError(`${file} is not valid JSON: ${error.message}`);
  }
  return normalizeConfig(raw);
}

/**
 * Runs a command-line entry point, printing data errors as plain messages.
 *
 * @param {() => Promise<void>} main Entry point to run.
 */
export async function runCli(main) {
  try {
    await main();
  } catch (error) {
    console.error(error instanceof ConfigError ? error.message : error);
    process.exitCode = 1;
  }
}
