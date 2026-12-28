#!/usr/bin/env node
// Scaffold a GROUNDED 3000-word+ press-release blog entry for an album, so every
// new release auto-gets its long-form press piece (per the agent-skills rule
// `album-release-press-and-promo`). It reads the REAL album + track data (vibe,
// wisdom, first lyric line) and emits paste-ready blocks — never fabricated:
//   node scripts/gen-album-press-release.mjs <album-id>
// Output: the content-pages.ts CONTENT_PAGES entry, the track-meta.ts
// CONTENT_PAGES_SEO entry, the BLOG_RELEASE_DATES line, and a promo checklist.
import { ALBUMS, TRACKS } from '../src/data.ts';
import { STATIC_LYRICS } from '../src/lyrics-static.ts';

const id = process.argv[2];
if (!id) {
  console.error('usage: node scripts/gen-album-press-release.mjs <album-id>');
  console.error('albums:', ALBUMS.map(a => a.id).join(', '));
  process.exit(1);
}
const album = ALBUMS.find(a => a.id === id);
if (!album) {
  console.error(`no album "${id}". albums: ${ALBUMS.map(a => a.id).join(', ')}`);
  process.exit(1);
}

const firstLyric = tid => {
  const e = STATIC_LYRICS[tid];
  if (!e) return '';
  const [, ...lines] = e;
  return (lines.find(l => l && l.trim().length > 12) || '').trim();
};
const esc = s => String(s).replace(/`/g, '‘').replace(/\$\{/g, '{');

const tracks = album.trackIds.map((tid, i) => {
  const t = TRACKS.find(x => x.id === tid) || { title: tid };
  return { n: i + 1, id: tid, title: t.title || tid, vibe: t.vibe || '', wisdom: t.wisdom || '', lyric: firstLyric(tid) };
});

const slug = `blog/${id}-release`;
const wordTarget = Math.max(3000, tracks.length * 110 + 1400);

console.log(`\n// ========== ${album.name} — press-release scaffold ==========`);
console.log(`// Target: ${wordTarget}+ words. GROUND every track line in its REAL vibe/wisdom/lyric below.`);
console.log(`// Allowed quotes: the artist's own words + real cited sources/lyrics ONLY. No invented testimonials.\n`);

console.log('// --- 1) src/content-pages.ts → CONTENT_PAGES (newest first) ---');
console.log(`{
  slug: '${slug}',
  title: '${esc(album.name)} — ${esc(album.tagline)}',
  eyebrow: 'press release · ${Math.round(wordTarget / 260)} min read',
  description: 'bZ releases ${esc(album.name)} — ${esc(album.tagline).toLowerCase()}. ${esc(album.description).slice(0, 150)}',
  ogImage: '${album.cover}',
  metaTitle: 'New Release — bZ: ${esc(album.name)}',
  metaDescription: '${esc(album.description).slice(0, 155)}',
  jsonLdType: 'Article',
  render: () => \`
    <article class="contentpage__article journal-article">
      \${figure('${album.cover}', '${esc(album.name)} album artwork', '${esc(album.tagline)}.')}
      <p class="contentpage__lead"><strong>FOR IMMEDIATE RELEASE — Newark, New Jersey.</strong> bZ releases <em>${esc(album.name)}</em> — ${esc(album.tagline).toLowerCase()}. Streaming now at <a href="/${id}">bz.rocks/${id}</a>.</p>
      \${divider('The one-line pitch')}
      <p>TODO: the album's single sustained argument (2 paragraphs).</p>
      \${divider('The sound')}
      <p>TODO: genres + arc, drawn from the vibes below (2 paragraphs).</p>
      \${divider('Track by track')}`);
for (const t of tracks) {
  const ground = [t.vibe && `vibe: ${t.vibe}`, t.wisdom && `wisdom: ${t.wisdom}`, t.lyric && `lyric: "${t.lyric}"`].filter(Boolean).join(' | ');
  console.log(`      <p><strong>${t.n}. “${esc(t.title)}.”</strong> TODO 2-4 sentences GROUNDED IN → ${esc(ground)}</p>`);
}
console.log(`      \${divider('The argument')}
      <p>TODO.</p>
      \${highlight('The wisdom spine', 'TODO: name every source cited above.')}
      \${divider('How it is made')}
      <p>Lyrics handwritten + refined in conversation, staged with Suno, word-aligned with Whisper, visualizer on the Web Audio API. Taste stays human.</p>
      \${divider('From the artist')}
      <p>“TODO: a real quote from Brian Zalewski.”</p>
      \${divider('About bZ')}
      <p>bZ is Brian Zalewski, a Newark-based solo artist building hustle-gospel — now \${ALBUMS.length} albums and \${TRACKS.length} tracks, shipped from one studio.</p>
      \${divider('Listen, press & booking')}
      <ul class="contentpage__stack">
        <li><strong>Listen</strong><a href="/${id}">${esc(album.name)} →</a></li>
        <li><strong>Press kit</strong><a href="/press" data-content-page="press">bz.rocks/press →</a></li>
        <li><strong>Syndication</strong><a href="/feed.xml">RSS feed →</a></li>
      </ul>
    </article>\`
},`);

console.log('\n// --- 2) src/track-meta.ts → CONTENT_PAGES_SEO (dual-register or the worker soft-404s it) ---');
console.log(`{
  slug: '${slug}',
  title: 'New Release — bZ: ${esc(album.name)}',
  description: '${esc(album.description).slice(0, 155)}',
  og: '${album.cover}'
},`);

console.log('\n// --- 3) src/track-meta.ts → BLOG_RELEASE_DATES (adds crawlable NewsArticle JSON-LD) ---');
console.log(`  '${slug}': '${album.releasedAt || 'YYYY-MM-DD'}',`);

console.log('\n// --- 4) also: add a blog-index card + /press hub cross-link; sitemap/llms/feed auto-include it ---');
console.log('// --- 5) promo: docs/press/' + id + '/{social.md,newsletter.md}; verify album-page MusicAlbum JSON-LD ---');
