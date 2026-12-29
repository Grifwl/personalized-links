/**
 * Escapes text for use in HTML content and in quoted attributes.
 *
 * @param {string} value Raw text.
 * @returns {string} Escaped text.
 */
export function escapeHtml(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return value.replace(/[&<>"']/g, (char) => entities[char]);
}

/**
 * Renders one link button.
 *
 * The icon has an empty alt text because the title next to it already says
 * the same; screen readers would otherwise read it twice.
 *
 * @param {{title: string, url: string, icon: ?string}} link Link to render;
 *   its icon is already a public path.
 * @returns {string} HTML list item.
 */
function renderLink({ title, url, icon }) {
  const image = icon
    ? `<img src="${escapeHtml(icon)}" alt="" width="48" height="48">` : '';
  return `<li><a class="button" href="${escapeHtml(url)}" target="_blank" rel="noopener">${image}<span>${escapeHtml(title)}</span></a></li>`;
}

/**
 * Renders the items, wrapping each run of consecutive loose links in a single
 * list so that the HTML structure matches what is seen on screen.
 *
 * @param {object[]} items Links and groups, in display order.
 * @returns {string} HTML sections.
 */
function renderItems(items) {
  const sections = [];
  for (const item of items) {
    if (item.links) {
      sections.push({ title: item.title, links: item.links });
    } else {
      const last = sections.at(-1);
      if (last && last.title === null) last.links.push(item);
      else sections.push({ title: null, links: [item] });
    }
  }
  return sections.map(({ title, links }) => `
      <section>${title === null ? '' : `
        <h2>${escapeHtml(title)}</h2>`}
        <ul>
          ${links.map(renderLink).join('\n          ')}
        </ul>
      </section>`).join('');
}

/**
 * Renders the bottom of the page: social icons and small print.
 *
 * @param {object[]} social Social entries with their SVG markup.
 * @param {?{year: string, owner: string, url: ?string, links: object[]}} footer Small
 *   print, if there is any.
 * @returns {string} HTML footer, or an empty string if it has no content.
 */
function renderFooter(social, footer) {
  const parts = [];
  if (social.length) {
    parts.push(`<ul class="social">
        ${social.map(({ type, url, svg }) =>
    `<li><a href="${escapeHtml(url)}" target="_blank" rel="me noopener" aria-label="${escapeHtml(type)}">${svg}</a></li>`).join('\n        ')}
      </ul>`);
  }
  if (footer) {
    const anchor = (url, label) => `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`;
    const { year, owner, url, links } = footer;
    parts.push(`<p class="legal">${[
      `© ${escapeHtml(year)} ${url ? anchor(url, owner) : escapeHtml(owner)}`,
      ...links.map((link) => anchor(link.url, link.title)),
    ].join(' · ')}</p>`);
  }
  return parts.length ? `
    <footer>
      ${parts.join('\n      ')}
    </footer>` : '';
}

/**
 * Renders the whole page.
 *
 * @param {object} config Normalized configuration whose image paths have been
 *   replaced by public ones and whose social entries carry their SVG markup.
 * @param {{stylesheet: string, favicon: ?string, preview: ?string}} assets
 *   Public paths of the generated files.
 * @returns {string} Complete HTML document.
 */
export function renderPage(config, { stylesheet, favicon, preview }) {
  const { profile } = config;
  const name = escapeHtml(profile.name);
  const description = profile.description && escapeHtml(profile.description);
  // Link previews need absolute URLs, so these tags require config.url.
  const absolute = (file) => escapeHtml(new URL(file, config.url).href);
  const head = [
    `<title>${name}</title>`,
    description && `<meta name="description" content="${description}">`,
    `<meta name="theme-color" content="${config.theme.background}">`,
    `<meta property="og:type" content="profile">`,
    `<meta property="og:title" content="${name}">`,
    description && `<meta property="og:description" content="${description}">`,
    config.url && `<meta property="og:url" content="${absolute('/')}">`,
    config.url && `<link rel="canonical" href="${absolute('/')}">`,
    config.url && preview && `<meta property="og:image" content="${absolute(preview)}">`,
    favicon && `<link rel="icon" href="${favicon}">`,
    `<link rel="stylesheet" href="${stylesheet}">`,
  ].filter(Boolean);

  return `<!DOCTYPE html>
<html lang="${escapeHtml(config.lang)}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    ${head.join('\n    ')}
  </head>
  <body>
    <header>${profile.avatar ? `
      <img class="avatar" src="${profile.avatar}" alt="" width="96" height="96">` : ''}
      <h1>${name}</h1>${description ? `
      <p>${description}</p>` : ''}
    </header>
    <main>${renderItems(config.items)}
    </main>${renderFooter(config.social, config.footer)}
  </body>
</html>
`;
}

/**
 * Renders the part of the stylesheet that depends on the owner's theme.
 *
 * @param {object} theme Normalized theme.
 * @param {?string} fontUrl Public path of the font file, if there is one.
 * @returns {string} CSS to put before the common stylesheet.
 */
export function renderTheme(theme, fontUrl) {
  // The weight range covers variable fonts; browsers clamp it for others.
  const face = fontUrl ? `@font-face {
  font-family: "${theme.font}";
  src: url("${fontUrl}");
  font-weight: 100 900;
  font-display: swap;
}
` : '';
  // Generic families such as system-ui stop working when quoted.
  const generic = /^(system-ui|serif|sans-serif|monospace|ui-[a-z-]+)$/.test(theme.font);
  return `${face}:root {
  --background: ${theme.background};
  --text: ${theme.text};
  --button-background: ${theme.buttonBackground};
  --button-text: ${theme.buttonText};
  --social-icons: ${theme.socialIcons};
  --font: ${generic ? theme.font : `"${theme.font}"`}, system-ui, sans-serif;
}
`;
}
