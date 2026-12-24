// Builds the public site from the newsroom's data: every published post,
// imported or written in the newsroom, goes through the same page templates.
import { buildSite } from '../site/render.mjs';
import cfg from '../site/config.json' with { type: 'json' };
import ICONS from '../site/icons.json' with { type: 'json' };
import { withDefaults } from './defaults.mjs';

export { cfg };
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export const slugify = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'story';

export function compose(snap) {
  const S = withDefaults(snap.settings);
  const cats = [...(S.wp.cats || [])];
  const catBySlug = new Map(cats.map((c) => [c.slug, c]));
  let nid = 900000;
  const addCat = (slug, name) => {
    if (!slug || catBySlug.has(slug)) return catBySlug.get(slug);
    const c = { id: nid++, slug, name: name || slug, count: 0 };
    cats.push(c); catBySlug.set(slug, c); return c;
  };
  for (const d of S.desks) addCat(d.category, d.categoryName);
  const tags = [...(S.wp.tags || [])];
  const tagByName = new Map(tags.map((t) => [String(t.name).replace(/^#/, '').toLowerCase(), t]));
  let tid = 950000;
  const tagId = (name) => {
    const k = String(name).replace(/^#/, '').trim().toLowerCase();
    if (!k) return null;
    if (!tagByName.has(k)) { const t = { id: tid++, slug: slugify(k), name: String(name).replace(/^#/, '').trim() }; tags.push(t); tagByName.set(k, t); }
    return tagByName.get(k).id;
  };
  const deskBySlug = new Map(S.desks.map((d) => [d.slug, d]));
  const published = (snap.posts || []).filter((p) => p.status === 'published');
  const rawPosts = published.map((p) => {
    const cat = addCat(p.category, p.category);
    const desk = deskBySlug.get(p.desk);
    const img = p.image?.url ? [{ source_url: p.image.url, alt_text: p.image.alt || '', media_details: { sizes: p.image.sizes || {} } }] : [];
    return {
      id: p.raw?.wp_id ?? p.id, slug: p.slug, status: 'publish', date: p.published_at || p.created_at,
      title: { rendered: esc(p.title) },
      excerpt: { rendered: p.dek ? `<p>${esc(p.dek)}</p>` : '' },
      content: { rendered: p.body_html || '' },
      categories: [cat?.id].concat((p.raw?.extraCats || []).map((s) => catBySlug.get(s)?.id)).filter(Boolean),
      tags: (p.tags || []).map(tagId).filter(Boolean),
      _embedded: { author: [{ slug: p.author?.slug || 'andrea-brvenik', name: p.author?.name || 'Andrea Brvenik' }], 'wp:featuredmedia': img },
      bb: {
        id: p.id, kind: p.kind, origin: p.author?.kind || (p.kind === 'imported' ? 'human' : 'agent'),
        agentName: p.author?.outside ? String(p.author.name || '').replace(/ \(AI agent\)$/, '') : '',
        approved: (p.ledger || []).some((l) => /approved and published/.test(l.what || '')),
        desk: desk ? { name: desk.name, color: desk.color } : null,
        keyPoints: p.key_points || [], why: p.why || '', sources: p.sources || [], video: p.video || null,
        ledger: p.ledger || [], quality: p.quality || null, featured: !!p.featured, promoId: p.promo_id || null, imageCredit: p.image?.credit || '',
      },
    };
  });
  const authors = { ...cfg.authors };
  return { cfg: { ...cfg, authors }, ICONS, rawPosts, rawPages: S.wp.pages || [], cats, tags, rawComments: S.wp.comments || [], settings: S };
}

export function renderAll(snap, { NOINDEX = true } = {}) {
  const c = compose(snap);
  return buildSite({
    cfg: c.cfg, ICONS: c.ICONS, rawPosts: c.rawPosts, rawPages: c.rawPages, cats: c.cats, tags: c.tags, rawComments: c.rawComments,
    homeHtml: c.settings.wp.homeHtml || '', NOINDEX, localImages: false, scriptTag: true,
    extra: { promos: c.settings.promos, site: { ...c.settings.site, askEnabled: c.settings.site.askEnabled && c.settings.aiStatus?.ok !== false }, desks: c.settings.desks },
  });
}
