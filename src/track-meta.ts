import type { Album, Track } from './types';
import { ALBUMS, ALBUM_BY_ID, TRACKS, TRACK_BY_ID, SPOTIFY_ARTIST_URL } from './data';
// Lyrics moved out of data.ts (LCP split) — the Worker imports them eagerly here
// for per-route SEO/OG (server bundle size is irrelevant); the client lazy-loads.
import { STATIC_LYRICS } from './lyrics-static';
import { TRACK_DURATIONS } from './durations';
import merchSuite from '../public/merch/suite.json';

interface MerchItem {
  slug?: string;
  title?: string;
  blurb?: string;
  price?: number;
  mockup?: string;
  storefrontUrl?: string;
}

const MERCH_FALLBACK_IMAGE = '/merch/mockups/tee-1717-pepper.png';
const MERCH_FALLBACK_STORE = 'https://bz-music.printful.me';

function absMerchUrl(path: string): string {
  return path.startsWith('http') ? path : `${SITE_ORIGIN}${path}`;
}

// ItemList of Product entities for /merch so the storefront is eligible for
// Google product/shopping rich results. Built from the same suite.json the
// merch page renders, so price/title/image never drift from the live store.
// Defensive: not every suite item carries every field (some lack a mockup),
// so each is guarded — a missing field must never throw and 500 the page.
function merchItemListJsonLd(): object {
  const items = ((merchSuite.items as MerchItem[]) || []).filter(p => p && p.title);
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'bZ Merch',
    itemListElement: items.map((p, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      item: {
        '@type': 'Product',
        name: p.title,
        description: p.blurb || p.title,
        image: absMerchUrl(p.mockup || MERCH_FALLBACK_IMAGE),
        brand: { '@type': 'Brand', name: ARTIST },
        offers: {
          '@type': 'Offer',
          price: p.price ?? 0,
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
          itemCondition: 'https://schema.org/NewCondition',
          url: p.storefrontUrl || MERCH_FALLBACK_STORE
        }
      }
    }))
  };
}

const SITE_ORIGIN = 'https://bz.rocks';
const ARTIST = 'bZ';

/** Whole seconds → ISO-8601 duration (e.g. 180 → "PT3M0S") for schema.org. */
function iso8601Duration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `PT${m}M${s}S`;
}
// 48 KB branded 1200×630 card — not the 2.6 MB source PNG. Social scrapers
// (Twitter/Discord/Slack/iMessage) reject or truncate multi-MB OG images.
const FALLBACK_OG = '/og/album-desiiignare.jpg';

export interface RouteSeo {
  path: string;
  title: string;
  description: string;
  canonical: string;
  ogTitle: string;
  ogDescription: string;
  ogType: 'website' | 'music.song' | 'music.album';
  ogImage: string;
  ogImageAlt: string;
  twitterTitle: string;
  twitterDescription: string;
  twitterImage: string;
  jsonLd: object[];
  /** Static HTML body — 300-1000 words of narrative copy, headings,
   * internal links, lyrics extract, wisdom blockquote. Crawler-readable
   * but rendered behind a <details> in the static asset so the visible
   * player UI is unaffected. Generators below clamp at ~900 words to
   * stay under the 1000-word ceiling. */
  seoBody: string;
  audioUrl?: string;
  audioType?: string;
  embedUrl?: string;
  embedWidth?: number;
  embedHeight?: number;
  oembedUrl?: string;
}

function clampLen(value: string, min: number, max: number, padder: string): string {
  let out = value.trim();
  if (out.length > max) out = out.slice(0, max - 1).trimEnd() + '…';
  while (out.length < min) {
    out = `${out} ${padder}`.trim();
    if (out.length > max) {
      out = out.slice(0, max - 1).trimEnd() + '…';
      break;
    }
  }
  return out;
}

function pickTitle(candidates: string[]): string {
  const inRange = candidates.find(c => c.length >= 50 && c.length <= 60);
  if (inRange) return inRange;
  const closest = candidates.reduce((best, c) => {
    const bestDist = Math.min(Math.abs(best.length - 55), 100);
    const cDist = Math.min(Math.abs(c.length - 55), 100);
    return cDist < bestDist ? c : best;
  }, candidates[0]);
  return clampLen(closest, 50, 60, '·');
}

export function trackOgImage(trackId: string): string {
  return `${SITE_ORIGIN}/og/track-${trackId}.jpg`;
}

function albumOgImage(album: Album): string {
  return `${SITE_ORIGIN}${album.cover}`;
}

function buildTrackTitle(track: Track, album: Album): string {
  return pickTitle([
    `${track.title} · bZ · Hustle gospel from ${album.name}`,
    `${track.title} · bZ · ${album.name} · hustle gospel`,
    `${track.title} — bZ · ${album.name} · hard but holy`,
    `${track.title} — bZ on ${album.name} · cyan-flag gospel`,
    `${track.title} · bZ · ${album.name}`,
    `${track.title} — bZ · cyan-flag hustle gospel`
  ]);
}

function buildAlbumTitle(album: Album): string {
  return pickTitle([
    `${album.name} — bZ · ${album.tagline}`,
    `${album.name} by bZ · ${album.tagline}`,
    `${album.name} · bZ · ${album.tagline} · hustle gospel`,
    `${album.name} — bZ · ${album.tagline} · hard but holy`,
    `${album.name} · bZ · cyan-flag hustle gospel album`
  ]);
}

function cleanQuotes(s: string): string {
  return s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"');
}

/** Strip markdown heading/emphasis tokens from a lyric line so it reads as
 * plain prose inside a meta description, hook sentence, or SEO blockquote.
 * Lyrics in src/data.ts carry a leading "# Title" line and "**[Section]**"
 * markers; without this those leak raw markdown ("# Two Friends…") straight
 * into the rendered <meta description> + OG/Twitter cards. */
function cleanLyricLine(line: string): string {
  return cleanQuotes(line)
    .replace(/^#+\s*/, '')
    .replace(/\*\*/g, '')
    .replace(/[*_`]/g, '')
    .trim();
}

/** A lyric line that is structure, not a sung line: the markdown title heading
 * ("# …") or a section marker ("[Intro]", "**[Chorus]**"). Never quote one of
 * these as the song's hook in a description. */
function isStructuralLyric(line: string): boolean {
  const raw = line.trim();
  if (!raw) return true;
  if (raw.startsWith('#')) return true;
  return /^\[.*\]$/.test(cleanLyricLine(raw));
}

/** First n actually-sung lyric lines — markdown-stripped and de-punctuated,
 * skipping headings + section markers — i.e. the real opening/hook of the
 * song rather than "# Title" or "[Intro — Haunting Synths]". */
export function firstSungLines(track: Track, n: number): string[] {
  const out: string[] = [];
  for (const line of STATIC_LYRICS[track.id] ?? []) {
    if (isStructuralLyric(line)) continue;
    // Callers re-wrap the line in quotes ("…"), so strip the line's own quotes
    // (else "…" lyrics double up) and any trailing terminal punctuation.
    const cleaned = cleanLyricLine(line)
      .replace(/"/g, '')
      // Strip a leading dialogue/list dash or bullet ("- Brother…" → "Brother…")
      // so the quoted hook reads clean in meta descriptions + AI grounding.
      .replace(/^[-–—•*·]+\s*/, '')
      .replace(/[.,;:?!…]+$/, '')
      .trim();
    if (!cleaned) continue;
    out.push(cleaned);
    if (out.length >= n) break;
  }
  return out;
}

function pickDescription(candidates: string[], padder = 'Hard but holy.'): string {
  const inRange = candidates.find(c => c.length >= 120 && c.length <= 156);
  if (inRange) return inRange;
  const closest = candidates.reduce((best, c) => {
    const bestDist = Math.abs(best.length - 138);
    const cDist = Math.abs(c.length - 138);
    return cDist < bestDist ? c : best;
  }, candidates[0]);
  // Pad short candidates (one-word lyric openers like "God." / "Slim.") with a
  // meaningful phrase — the album tagline — never a comical "bZ. bZ. bZ." run.
  return clampLen(closest, 120, 156, padder);
}

function trackDescription(track: Track, album: Album): string {
  const [firstLine = track.title, secondLine = ''] = firstSungLines(track, 2);
  return pickDescription(
    [
      `${track.title} by bZ on ${album.name}: "${firstLine}." ${album.tagline}.`,
      `bZ — ${track.title} (${album.name}). "${firstLine}." Hustle gospel, hard but holy.`,
      `${track.title} (bZ · ${album.name}): "${firstLine}." "${secondLine}."`,
      `${track.title} on ${album.name} by bZ. "${firstLine}." Cyan-flag hustle gospel.`,
      `bZ presents ${track.title} from ${album.name}: ${album.tagline}. "${firstLine}."`
    ],
    // Padder for too-short candidates — the album DESCRIPTION only (not the
    // tagline): several candidates already lead with the tagline, so padding
    // with "tagline. description" duplicated it ("The flagship gospel of bZ."
    // twice) in the rendered <meta description>.
    album.description
  );
}

function albumDescription(album: Album): string {
  return pickDescription(
    [
      `${album.name} by bZ. ${album.tagline}. ${album.description}`,
      `bZ — ${album.name}: ${album.tagline}. ${album.description}`,
      `${album.name} (${album.tagline}) — bZ. ${album.description}`,
      `${album.name} by bZ: ${album.description}`
    ],
    `${album.tagline}. ${album.description}`
  );
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function wordCount(html: string): number {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean).length;
}

function siblingTrackLinks(album: Album, excludeId?: string, limit = 6): string {
  const items = album.trackIds
    .map(id => TRACK_BY_ID.get(id))
    .filter((t): t is Track => !!t && t.id !== excludeId)
    .slice(0, limit)
    .map(t => `<a href="/${album.id}/${t.id}">${escapeHtml(t.title)}</a>`);
  return items.join(', ');
}

function siblingAlbumLinks(excludeId?: string, limit = 5): string {
  return ALBUMS.filter(a => a.id !== excludeId)
    .slice(0, limit)
    .map(a => `<a href="/${a.id}">${escapeHtml(a.name)}</a>`)
    .join(', ');
}

function buildTrackBody(track: Track, album: Album): string {
  const wisdom = cleanQuotes(track.wisdom).trim();
  const lyrics = (STATIC_LYRICS[track.id] ?? []).map(cleanLyricLine).filter(Boolean);
  const hookLine = firstSungLines(track, 1)[0] || track.title;
  const stanza1 = lyrics.slice(0, 4).map(escapeHtml).join('<br/>');
  const stanza2 = lyrics.slice(4, 8).map(escapeHtml).join('<br/>');
  const stanza3 = lyrics.slice(8, 12).map(escapeHtml).join('<br/>');
  const albumTrackLinks = siblingTrackLinks(album, track.id, 6);
  const otherAlbumLinks = siblingAlbumLinks(album.id, 4);

  const parts: string[] = [];
  parts.push(`<h1>${escapeHtml(track.title)} — bZ</h1>`);
  parts.push(
    `<p>${escapeHtml(track.title)} is a ${escapeHtml(track.vibe)} cut from <a href="/${album.id}">${escapeHtml(album.name)}</a>, the ${escapeHtml(album.tagline.toLowerCase())} record by <a href="${SITE_ORIGIN}/">bZ</a>. The track lives in the album's ${escapeHtml(album.description)} Recorded as part of bZ's hustle-gospel catalog — hard but holy, Christian-gangster ethic, zero substance references.</p>`
  );
  parts.push(`<h2>What the song is about</h2>`);
  parts.push(
    `<p>The hook lands on the line "${escapeHtml(hookLine)}." It plays like a ${escapeHtml(track.vibe)} sermon set to a drum machine — bZ's signature where the bar is the prayer and the prayer is the bar. The wisdom behind the track is short and sharp: <em>${escapeHtml(wisdom)}</em></p>`
  );
  if (stanza1) {
    parts.push(`<h2>Opening verse</h2>`);
    parts.push(`<blockquote>${stanza1}</blockquote>`);
  }
  parts.push(`<h2>How it fits on ${escapeHtml(album.name)}</h2>`);
  parts.push(
    `<p>${escapeHtml(track.title)} sits inside the ${escapeHtml(album.name)} sequence alongside ${albumTrackLinks || 'the rest of the record'}. The full album is built around one premise — ${escapeHtml(album.description)} Every track on it follows the same rule: lyrics carry weight, faith is louder than flex, and the beat keeps walking. The album dropped on ${escapeHtml(album.releasedAt || '2026')} and was written, produced, and engineered entirely by bZ in a single relentless build cycle.</p>`
  );
  if (stanza2) {
    parts.push(`<h2>Second verse</h2>`);
    parts.push(`<blockquote>${stanza2}</blockquote>`);
  }
  parts.push(`<h2>Listen and embed</h2>`);
  parts.push(
    `<p>Stream <a href="/${album.id}/${track.id}">${escapeHtml(track.title)}</a> directly in the browser. Every region of the homepage maps to a different track — click anywhere to play. The track can also be embedded into any page, blog, or social post via the <code>/embed/${album.id}/${track.id}</code> player; the iframe is responsive, plays cleanly inside Discord, Reddit, Notion, and any oEmbed-aware tool, and includes prev/next navigation across the full album playlist. Web Audio FFT visuals + word-by-word karaoke render on every supported device.</p>`
  );
  if (stanza3) {
    parts.push(`<h2>Third verse</h2>`);
    parts.push(`<blockquote>${stanza3}</blockquote>`);
  }
  parts.push(`<h2>More from bZ</h2>`);
  parts.push(
    `<p>Other records from the same catalog: ${otherAlbumLinks || ''}. Every album is part of one long arc — hustle gospel, soup-kitchen liturgy, cyan-flag prophecy. The full discography lives at <a href="${SITE_ORIGIN}/">bz.rocks</a>. New drops are mirrored to Spotify, Apple Music, YouTube Music, and Tidal via DistroKid as soon as each cut is mastered.</p>`
  );
  parts.push(`<h2>Credits</h2>`);
  parts.push(
    `<p>Written and performed by bZ. Produced with Suno + handwritten lyric direction. Visualizer + player engineered in TypeScript on Cloudflare Workers. All artwork generated and curated by bZ. Cover art for ${escapeHtml(album.name)}: <a href="${SITE_ORIGIN}${album.cover}">${escapeHtml(album.cover)}</a>.</p>`
  );

  let html = parts.join('\n');
  // Word-count guard: if a long-lyric track tips past 1000 words, trim the
  // tail credits + third verse to land back inside the 300-1000 band.
  while (wordCount(html) > 960 && /<h2>Third verse<\/h2>/.test(html)) {
    html = html.replace(/<h2>Third verse<\/h2>[\s\S]*?<\/blockquote>\n/, '');
  }
  while (wordCount(html) > 960 && /<h2>Credits<\/h2>/.test(html)) {
    html = html.replace(/<h2>Credits<\/h2>[\s\S]*?<\/p>\n?/, '');
  }
  return html;
}

function buildAlbumBody(album: Album): string {
  const tracks = album.trackIds.map(id => TRACK_BY_ID.get(id)).filter((t): t is Track => !!t);
  const trackList = tracks
    .map(
      (t, i) =>
        `<li><a href="/${album.id}/${t.id}">${i + 1}. ${escapeHtml(t.title)}</a> — ${escapeHtml(t.vibe)}</li>`
    )
    .join('');
  const sampleWisdom = tracks
    .slice(0, 4)
    .map(t => `<li>${escapeHtml(t.title)}: <em>${escapeHtml(cleanQuotes(t.wisdom))}</em></li>`)
    .join('');
  const otherAlbumLinks = siblingAlbumLinks(album.id, 5);

  const parts: string[] = [];
  parts.push(`<h1>${escapeHtml(album.name)} — bZ</h1>`);
  parts.push(
    `<p><strong>${escapeHtml(album.tagline)}.</strong> ${escapeHtml(album.description)} Released ${escapeHtml(album.releasedAt || '2026')} by <a href="${SITE_ORIGIN}/">bZ</a> on the Megabyte Labs music imprint. The record collects ${tracks.length} hustle-gospel cuts written, produced, and engineered in one relentless build cycle — hard but holy, Christian-gangster ethic, zero substance references, every bar earned.</p>`
  );
  parts.push(`<h2>The premise</h2>`);
  parts.push(
    `<p>${escapeHtml(album.name)} is built around the idea that the prayer and the punchline can share a bar. The album was written entirely without industry pressure — no label notes, no A&R, no committee — and assembled track by track on a personal music engine that visualizes Web Audio FFT data in real time and renders word-by-word karaoke synced to the master vocal. Every song on the record can be streamed directly from the browser, cast to a TV via Chromecast, controlled via the OS-level Now Playing widget on macOS / iOS / Android, and embedded into any blog or social platform via a responsive iframe at <code>/embed/${album.id}</code>.</p>`
  );
  parts.push(`<h2>Tracklist</h2>`);
  parts.push(`<ol>${trackList}</ol>`);
  parts.push(`<h2>Wisdom from the record</h2>`);
  parts.push(`<ul>${sampleWisdom}</ul>`);
  parts.push(`<h2>How to listen</h2>`);
  parts.push(
    `<p>The fastest path: <a href="${SITE_ORIGIN}/">open the homepage</a> and click anywhere — every region of the screen maps to a different track from the bZ catalog. From the album page at <a href="/${album.id}">/${album.id}</a> the full playlist is one tap away on mobile and one click on desktop. The album is also distributed on Spotify, Apple Music, YouTube Music, and Tidal via DistroKid — search "bZ ${escapeHtml(album.name)}" on any of those platforms. To share a single track on Discord, Reddit, Notion, or Slack, paste the canonical URL <code>${escapeHtml(SITE_ORIGIN)}/${album.id}/&lt;track-id&gt;</code> and the platform's oEmbed handshake renders the in-line player automatically.</p>`
  );
  parts.push(`<h2>More from bZ</h2>`);
  parts.push(
    `<p>The full discography: ${otherAlbumLinks || ''}. Each record is a separate movement in a longer arc — soup-kitchen liturgy, cyan-flag prophecy, hobbit-kettle parables, federal-reserve trash, Atlantis crossfire. Subscribe via the homepage CTA to get every new drop in inbox + push notification the moment it masters out.</p>`
  );
  parts.push(`<h2>Credits</h2>`);
  parts.push(
    `<p>Written and performed by bZ. Produced with Suno + handwritten lyric direction. Visualizer + player engineered in TypeScript on Cloudflare Workers. Distribution via DistroKid (Spotify, Apple Music, YouTube Music, Tidal). All artwork generated and curated by bZ. Album cover: <a href="${SITE_ORIGIN}${album.cover}">${escapeHtml(album.cover)}</a>.</p>`
  );

  let html = parts.join('\n');
  while (wordCount(html) > 960 && /<h2>Credits<\/h2>/.test(html)) {
    html = html.replace(/<h2>Credits<\/h2>[\s\S]*?<\/p>\n?/, '');
  }
  return html;
}

/** The bZ artist entity, reused as `byArtist` on every MusicRecording/MusicAlbum.
 * `sameAs` carries ONLY the verified Spotify artist (resolved in src/data.ts) —
 * a sameAs that 404s or points at the wrong artist HURTS entity resolution, so
 * we never guess Apple/YouTube/Bandcamp artist URLs here. Mirrors index.html. */
function artistEntity(): object {
  return { '@type': 'MusicGroup', name: ARTIST, url: SITE_ORIGIN, sameAs: [SPOTIFY_ARTIST_URL] };
}

/** A schema.org ListenAction with cross-platform EntryPoint targets — this is
 * what surfaces "Listen" buttons in Google's Knowledge Panel / music carousel.
 * Only truthy targets are included (a track/album may have just Spotify), and
 * the on-site URL is always first so the direct in-browser player is primary. */
function listenAction(targets: Array<string | undefined>): object | undefined {
  const urls = targets.filter((u): u is string => Boolean(u));
  if (!urls.length) return undefined;
  return {
    '@type': 'ListenAction',
    target: urls.map(u => ({
      '@type': 'EntryPoint',
      urlTemplate: u,
      actionPlatform: [
        'https://schema.org/DesktopWebPlatform',
        'https://schema.org/MobileWebPlatform',
        'https://schema.org/IOSPlatform',
        'https://schema.org/AndroidPlatform'
      ]
    }))
  };
}

function trackJsonLd(track: Track, album: Album, url: string): object[] {
  const listen = listenAction([url, album.links?.spotify, album.links?.appleMusic]);
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'MusicRecording',
      name: track.title,
      url,
      image: trackOgImage(track.id),
      // Real probed duration (ffprobe → src/durations.ts); omit if unknown
      // rather than fabricate (was a hardcoded PT3M30S for every track).
      ...(TRACK_DURATIONS[track.id] ? { duration: iso8601Duration(TRACK_DURATIONS[track.id]) } : {}),
      audio: `${SITE_ORIGIN}${track.file}`,
      embedUrl: `${SITE_ORIGIN}/embed/${track.id}`,
      byArtist: artistEntity(),
      ...(listen ? { potentialAction: listen } : {}),
      inAlbum: {
        '@type': 'MusicAlbum',
        name: album.name,
        url: `${SITE_ORIGIN}/${album.id}`,
        image: albumOgImage(album)
      },
      genre: 'Hustle gospel',
      // The recording's publish date = its album's release date (Google-
      // recommended MusicRecording field). Omitted when the album has no date.
      ...(album.releasedAt ? { datePublished: album.releasedAt } : {}),
      description: track.wisdom.replace(/[‘’“”]/g, '"')
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Music', item: SITE_ORIGIN },
        {
          '@type': 'ListItem',
          position: 2,
          name: album.name,
          item: `${SITE_ORIGIN}/${album.id}`
        },
        {
          '@type': 'ListItem',
          position: 3,
          name: track.title,
          item: url
        }
      ]
    }
  ];
}

function albumJsonLd(album: Album, url: string): object[] {
  const tracks = album.trackIds.map(id => TRACK_BY_ID.get(id)).filter((t): t is Track => Boolean(t));
  const listen = listenAction([url, album.links?.spotify, album.links?.appleMusic]);
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'MusicAlbum',
      name: album.name,
      url,
      image: albumOgImage(album),
      datePublished: album.releasedAt,
      byArtist: artistEntity(),
      ...(listen ? { potentialAction: listen } : {}),
      description: album.description,
      numTracks: tracks.length,
      track: tracks.map((t, idx) => ({
        '@type': 'MusicRecording',
        position: idx + 1,
        name: t.title,
        url: `${SITE_ORIGIN}/${album.id}/${t.id}`
      }))
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Music', item: SITE_ORIGIN },
        { '@type': 'ListItem', position: 2, name: album.name, item: url }
      ]
    }
  ];
}

export function trackSeo(track: Track): RouteSeo {
  const album = ALBUM_BY_ID.get(track.album);
  if (!album) throw new Error(`No album for track ${track.id}`);
  const path = `/${album.id}/${track.id}`;
  const url = `${SITE_ORIGIN}${path}`;
  const title = buildTrackTitle(track, album);
  const description = trackDescription(track, album);
  const ogImage = trackOgImage(track.id);
  const audioUrl = `${SITE_ORIGIN}${track.file}`;
  const embedUrl = `${SITE_ORIGIN}/embed/${track.id}`;
  return {
    path,
    title,
    description,
    canonical: url,
    ogTitle: `${track.title} — bZ`,
    ogDescription: description,
    ogType: 'music.song',
    ogImage,
    ogImageAlt: `${track.title} — bZ · ${album.name} share card`,
    twitterTitle: `${track.title} — bZ`,
    twitterDescription: description,
    twitterImage: ogImage,
    jsonLd: trackJsonLd(track, album, url),
    seoBody: buildTrackBody(track, album),
    audioUrl,
    audioType: 'audio/mpeg',
    embedUrl,
    embedWidth: 480,
    embedHeight: 160,
    oembedUrl: `${SITE_ORIGIN}/api/oembed?url=${encodeURIComponent(url)}&format=json`
  };
}

export function albumSeo(album: Album): RouteSeo {
  const path = `/${album.id}`;
  const url = `${SITE_ORIGIN}${path}`;
  const title = buildAlbumTitle(album);
  const description = albumDescription(album);
  const ogImage = albumOgImage(album);
  const embedUrl = `${SITE_ORIGIN}/embed/${album.id}`;
  return {
    path,
    title,
    description,
    canonical: url,
    ogTitle: `${album.name} — bZ`,
    ogDescription: description,
    ogType: 'music.album',
    ogImage,
    ogImageAlt: `${album.name} — bZ album cover`,
    twitterTitle: `${album.name} — bZ`,
    twitterDescription: description,
    twitterImage: ogImage,
    jsonLd: albumJsonLd(album, url),
    seoBody: buildAlbumBody(album),
    embedUrl,
    embedWidth: 480,
    // Album embed renders a full tracklist below the transport — taller card.
    embedHeight: 240,
    oembedUrl: `${SITE_ORIGIN}/api/oembed?url=${encodeURIComponent(url)}&format=json`
  };
}

// Server-rendered SEO for the content pages (About / Tracks / Press / Merch /
// Privacy / Terms). Mirrors the metaTitle/metaDescription in content-pages.ts —
// kept as a small static list here so the worker's MetaRewriter rewrites the
// <head> at the edge (without importing the heavy content-pages render bundle).
// Without this, every content route served the homepage <title> to crawlers.
const CONTENT_PAGES_SEO: Array<{ slug: string; title: string; description: string; og: string }> = [
  {
    slug: 'blog',
    title: 'bZ Journal — ideas behind the music',
    description: 'Essays about the purpose, humanitarian impact, production craft, and technology behind bZ music.',
    og: '/art/cover-reckless-grace.jpg'
  },
  {
    slug: 'blog/reckless-grace-humanitarianism',
    title: 'Reckless Grace: Mercy Without Borders',
    description: 'How Reckless Grace turns humanitarian conviction into music and asks compassion to cross every border.',
    og: '/art/cover-reckless-grace.jpg'
  },
  {
    slug: 'blog/songs-built-in-conversation',
    title: 'Songs Built in Conversation — bZ production process',
    description: 'How bZ uses ChatGPT for lyrical development and Suno style direction while keeping human taste in command.',
    og: '/art/cover-signals.jpg'
  },
  {
    slug: 'blog/press-release-wake-up-alice',
    title: 'Press Release — bZ releases Wake Up, Alice',
    description:
      'FOR IMMEDIATE RELEASE: Newark artist bZ releases Wake Up, Alice, a wonderland-noir gospel concept album, extending a multi-album hustle-gospel catalog. Hard but holy.',
    og: '/art/cover-wake-up-alice.jpg'
  },
  {
    slug: 'blog/a-million-overnight-release',
    title: 'New Release — bZ: A Million Overnight (14-track hustle-gospel album)',
    description:
      'bZ drops A Million Overnight: 14 tracks of wake-up house, strategy rap, and cinematic gospel-trap about ascent, strategy, temptation, and surrender — “little by little, the beginning happened later.” Streaming at bz.rocks.',
    og: '/art/cover-million-overnight.jpg'
  },
  {
    slug: 'blog/ambrosia-release',
    title: 'New Release — bZ: Ambrosia (Twelve Cravings for the Food of the Gods)',
    description:
      'bZ drops Ambrosia: 12 tracks of nectar-trap, electro-house, dark folk, and gospel-trap about hunger, hope, and a heart worth guarding — ending on Langston Hughes’ “Hold fast to dreams.” Streaming at bz.rocks.',
    og: '/art/cover-ambrosia.jpg'
  },
  {
    slug: 'about',
    title: 'About bZ — Newark hustle-gospel artist, theology, process',
    description:
      'Brian Zalewski is bZ — solo hustle-gospel artist out of Newark, NJ. Bio, hard-but-holy theology, the 5-stage song-making process, how to support the studio, and how to connect.',
    og: '/og/og-about.jpg'
  },
  {
    slug: 'world',
    title: 'The World of bZ — the lore connecting the albums',
    description:
      'A guided tour of the bZ universe: the albums as chapters in release order, plus the recurring motifs that thread every drop — hustle-gospel, the Appeal to Ashton + Mila, border mercy, the throne of AI, the soup line, and Robert Greene beside Proverbs.',
    og: FALLBACK_OG
  },
  {
    slug: 'word',
    title: "Today's Word — daily wisdom from the catalog",
    description:
      'One line of wisdom a day — a Robert Greene law, a scripture, or a hard-won truth pulled from a real bZ track, paired with the song it lives in and why. A new word every day.',
    og: FALLBACK_OG
  },
  {
    slug: 'links',
    title: 'Listen Everywhere — every bZ album on every platform',
    description:
      'The one link to share: every bZ album with direct Spotify, Apple Music, YouTube Music, Tidal, and Amazon Music links where available, plus instant in-browser play.',
    og: FALLBACK_OG
  },
  {
    slug: 'downloads',
    title: 'Your Downloads — offline library',
    description:
      'Manage the tracks saved to this device for offline listening: storage used, remove individual downloads, or clear them all. Downloads survive app updates.',
    og: FALLBACK_OG
  },
  {
    slug: 'credits',
    title: 'Tracks — per-track Suno DNA, BPM/key sources, licensing',
    description:
      'Every bZ track’s provenance: Suno model + style prompt, measured BPM + key, lyric-alignment method, and licensing. Full transparency on how each song was made.',
    og: FALLBACK_OG
  },
  {
    slug: 'press',
    title: 'Press — bios, cover art, brand voice, booking + embeds',
    description:
      '50-word + 150-word bios, hi-res cover art for every album, headshot, brand voice, booking + licensing, interview answers, and a live embed-player preview. Everything writers and curators need.',
    og: FALLBACK_OG
  },
  {
    slug: 'merch',
    title: 'Merch — bZ FREE SATAN apparel suite (Printful)',
    description:
      'The full FREE SATAN — It’s Animal Abuse apparel suite: Comfort Colors heavyweight tees, hoodies, long-sleeves, tanks. DTG print, Stripe checkout, ships worldwide via Printful.',
    og: '/merch/mockups/tee-1717-pepper.png'
  },
  {
    slug: 'privacy',
    title: 'Privacy — bz.rocks',
    description:
      'How bz.rocks handles data: anonymous play/share counts, opt-in newsletter, Stripe checkout, privacy-aware analytics. No accounts, no ad trackers, no sale of data.',
    og: FALLBACK_OG
  },
  {
    slug: 'terms',
    title: 'Terms of Service — bz.rocks',
    description:
      'Plain-English terms: stream freely for personal use, music + lyrics are © Brian Zalewski, merch via Stripe + Printful, licensing on request, no warranties.',
    og: FALLBACK_OG
  }
];

// Press-release blog posts get a crawlable NewsArticle block (Google News /
// rich-results eligibility + GEO). Dates are the album release dates — accurate,
// never fabricated; add a slug here when a new release press post ships.
const BLOG_RELEASE_DATES: Record<string, string> = {
  'blog/a-million-overnight-release': '2026-12-14',
  'blog/ambrosia-release': '2026-12-14',
  'blog/press-release-wake-up-alice': '2026-10-18'
};

function newsArticleJsonLd(
  headline: string,
  description: string,
  url: string,
  image: string,
  datePublished: string
): object {
  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline,
    description,
    image,
    datePublished,
    dateModified: datePublished,
    author: { '@type': 'MusicGroup', name: ARTIST, url: SITE_ORIGIN },
    publisher: {
      '@type': 'Organization',
      name: 'bZ — bz.rocks',
      url: SITE_ORIGIN,
      logo: { '@type': 'ImageObject', url: `${SITE_ORIGIN}/apple-touch-icon.png` }
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': url },
    articleSection: 'Music',
    isPartOf: { '@type': 'Blog', name: 'bZ Journal', url: `${SITE_ORIGIN}/blog` }
  };
}

function contentPageSeo(c: { slug: string; title: string; description: string; og: string }): RouteSeo {
  const path = `/${c.slug}`;
  const url = `${SITE_ORIGIN}${path}`;
  const title = clampLen(c.title, 30, 60, ' — bZ');
  const description = clampLen(c.description, 120, 156, ' Hard but holy.');
  const ogImage = c.og.startsWith('http') ? c.og : `${SITE_ORIGIN}${c.og}`;
  return {
    path,
    title,
    description,
    canonical: url,
    ogTitle: title,
    ogDescription: description,
    ogType: 'website',
    ogImage,
    ogImageAlt: `${c.title} — bZ`,
    twitterTitle: title,
    twitterDescription: description,
    twitterImage: ogImage,
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: c.title,
        description,
        url,
        isPartOf: { '@type': 'WebSite', name: 'bZ — bz.rocks', url: SITE_ORIGIN },
        // Speakable (#10 GEO): flag the answer heading for voice assistants +
        // AI engines reading the page aloud — the seoBody leads with an <h1>
        // that is the page's direct one-line answer ("About bZ …", "Press …").
        speakable: { '@type': 'SpeakableSpecification', cssSelector: ['h1'] }
      },
      // Home > {Page} breadcrumb — parity with track/album routes, so Google can
      // render the hierarchy in search results.
      {
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: SITE_ORIGIN },
          { '@type': 'ListItem', position: 2, name: c.title, item: url }
        ]
      },
      // The merch page gets a Product ItemList for shopping rich results.
      ...(c.slug === 'merch' ? [merchItemListJsonLd()] : []),
      ...(BLOG_RELEASE_DATES[c.slug]
        ? [newsArticleJsonLd(c.title, description, url, ogImage, BLOG_RELEASE_DATES[c.slug])]
        : [])
    ],
    seoBody: `<h1>${c.title}</h1><p>${description}</p><p><a href="/">bZ — bz.rocks</a></p>`
  };
}

export function buildSeoIndex(): Record<string, RouteSeo> {
  const map: Record<string, RouteSeo> = {};
  for (const album of ALBUMS) {
    const seo = albumSeo(album);
    map[seo.path] = seo;
  }
  for (const track of TRACKS) {
    const seo = trackSeo(track);
    map[seo.path] = seo;
  }
  for (const c of CONTENT_PAGES_SEO) {
    const seo = contentPageSeo(c);
    map[seo.path] = seo;
  }
  return map;
}

export const SEO_INDEX = buildSeoIndex();
export { FALLBACK_OG, SITE_ORIGIN };
