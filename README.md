# Personalized Links

A generator for your own links page: one page that gathers your social
networks and projects, like Linktree, but hosted by you. It has no ads, no
cookies, no trackers and no JavaScript, and it loads nothing from other sites.

This is not a service where people sign up. You clone the repository, write
your links in a JSON file and publish the resulting static page. You can see
it running at [links.grifwl.blue](https://links.grifwl.blue).

## Getting started

You need [Node.js](https://nodejs.org) 22 or later.

```sh
npm install
cp -r content.example content
npm run dev
```

Open <http://localhost:8080>, edit `content/links.json` and reload the page:
it is rebuilt every time you save.

`content/` is git-ignored, so your links and images never end up in the
repository. That also means that Git does not keep a copy of them; see
[Backups](#backups).

## links.json

| Key | Description |
| --- | --- |
| `lang` | Language code of your texts. Default: `en`. |
| `url` | Public address of the page. Needed to show the image and address when the page is shared. |
| `profile.name` | Page title. The only required value. |
| `profile.description` | Short text under the name. |
| `profile.avatar` | Path of your picture. |
| `theme` | `background`, `text`, `buttonBackground`, `buttonText` and `socialIcons`, as hex colors; `font`, a font name; and `fontFile`, the path of a WOFF2 file if the font is not a system one. |
| `social` | Row of icons at the bottom: a list of `type` and `url`. |
| `items` | Links and groups, in display order. |
| `footer` | Copyright line at the bottom: `year` and `owner`; optionally `url`, where the owner's name links to; and `links`, a list of `title` and `url`, for example to the source code. |

- **Link:** `title`, `url` and, optionally, `icon`, the path of an image.
- **Group:** `title` and `links`, a list of links.
- **Paths** are relative to `content/`. Use images of any size: the build
  scales them down and converts them to WebP.
- **Social `type`** is the name of a [Tabler icon](https://tabler.io/icons):
  a brand without its `brand-` prefix (`github`, `bluesky`, `mastodon`) or a
  general icon (`mail`, `rss`).

If something is wrong, the build lists every problem and leaves the previous
output untouched.

## Backups

Copy `.env.example` to `.env` and set `BACKUP_DIR` to a folder that Google
Drive, Dropbox or a similar desktop client keeps in sync. Every successful
build then copies the new and modified files of `content/` there. This
includes each save while `npm run dev` is running, and each deploy.

Files that you delete from `content/` are kept in the backup. To restore,
copy the folder back to `content/`.

If the folder is not available, the build shows a warning and carries on.

## Publishing on Cloudflare

1. Copy `wrangler.example.jsonc` to `wrangler.jsonc` and set your domain,
   which must be in your Cloudflare account.
2. Run `npx wrangler login` once.
3. Run `npm run deploy`.

If that address is already in use, for example by a redirect, first delete
its DNS record and its redirect rule in the Cloudflare dashboard; otherwise
the deploy fails. Deploy right afterwards and wait a minute before opening
the page: DNS servers that are asked for the address while it does not exist
can remember that answer for up to 30 minutes.

The page is plain static files, so any other hosting also works: run
`npm run build` and upload `dist/`. The `_headers` file is specific to
Cloudflare.

## Commands

| Command | Description |
| --- | --- |
| `npm run dev` | Local preview that rebuilds on every change. |
| `npm run build` | Builds `dist/` and backs up `content/`. |
| `npm run backup` | Only backs up `content/`. |
| `npm run deploy` | Builds, backs up and publishes. |
| `npm test` | Runs the tests. |

## License

[MIT](LICENSE). The social icons are from
[Tabler Icons](https://github.com/tabler/tabler-icons), also MIT.
