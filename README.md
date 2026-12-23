# The Brvenik Brief

A static rebuild of brvenikbrief.com for Vercel.

- `node scripts/build.mjs` reads every published post, category, tag and comment from the WordPress site's public API, copies the images it uses, and writes the whole site to `dist/` with the same web addresses (`/post-slug/`, `/category/…/`, `/tag/…/`, `/YYYY/MM/DD/`).
- `site/config.json` holds the navigation, social links, the homepage layout (which posts sit in each section, matching the live site as of Dec 22, 2026), author names and small text fixes.
- Pages carry `noindex` until the site goes live; set `BRIEF_INDEXABLE=1` in Vercel to allow search engines.
- `BRIEF_CONTENT_DIR=/path` builds from saved JSON instead of the live API.
