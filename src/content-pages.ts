/**
 * Content pages — About / Credits / Press / Merch.
 *
 * About is the consolidated hub: it absorbs the former Process, Theology,
 * Support, and Connect pages (those slugs 301 → /about in worker/index.ts).
 * Every page gets an auto-built sticky left-rail TOC from its <h3> section
 * dividers (renderContentPageTOC in main.ts); the merch hero heading
 * (.merch-hero__head) is excluded so Merch's rail lists sections, not the hero.
 * Heading order is h2 (page title) → h3 (divider) → h4 (entry) — no skips.
 *
 * Each opens as a non-modal <dialog> over the main shell so the audio
 * element + visualizer keep playing across navigation. Routed by URL path.
 * Every page interleaves supporting imagery so it reads as a long-form
 * article, not a wall of text.
 */

import { SUNO_META } from './suno-meta';
import { TRACKS, ALBUMS } from './data';
import merchSuite from '../public/merch/suite.json';

export interface ContentPage {
  slug: string;
  title: string;
  eyebrow: string;
  description: string;
  /** Per-page og:image card path (1200×630 jpg). Falls back to site default
   *  when missing. Drives Twitter Card + Open Graph unfurl previews. */
  ogImage?: string;
  /** SEO meta title — defaults to `${title} — bZ` when missing */
  metaTitle?: string;
  /** Long-form SEO description — defaults to description field */
  metaDescription?: string;
  /** Schema.org type for the per-page JSON-LD block. Defaults to 'WebPage'.
   *  Common choices: 'AboutPage' / 'ContactPage' / 'Article' / 'CollectionPage'. */
  jsonLdType?: 'AboutPage' | 'ContactPage' | 'Article' | 'CollectionPage' | 'WebPage';
  /** Suppress the auto-generated left-rail "On this page" TOC. Set on pages that
   *  ship their own in-content nav (e.g. Merch) so the two don't duplicate. */
  hideToc?: boolean;
  render: () => string;
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

// Section divider — a thin accent rule with optional kicker text. Rendered as an
// <h3> so the auto-built left-rail TOC (renderContentPageTOC, reads <h3>) picks up
// every section as a jump link. The .contentpage__divider class keeps the styling.
const divider = (label: string) => `<h3 class="contentpage__divider"><span>${esc(label)}</span></h3>`;

// Minor divider — same look, but a <p> (not <h3>) so it does NOT feed the
// left-rail TOC. Used to keep long pages (e.g. /about) navigable: only the major
// sections appear in the rail, sub-sections still get a visual divider.
const minorDivider = (label: string) =>
  `<p class="contentpage__divider contentpage__divider--minor"><span>${esc(label)}</span></p>`;

// Pull-quote — large italicized callout with album-accent left border
const pullquote = (text: string, attribution = '') =>
  `<blockquote class="contentpage__pullquote">${esc(text)}${attribution ? `<cite>— ${esc(attribution)}</cite>` : ''}</blockquote>`;

// Inline DALL-E figure — 16:9 cinematic image with caption
const figure = (src: string, alt: string, caption: string) =>
  `<figure class="contentpage__figure">
    <img src="${esc(src)}" alt="${esc(alt)}" loading="lazy" decoding="async" />
    <figcaption>${esc(caption)}</figcaption>
  </figure>`;

// Highlight callout — bordered box for "did you know" / "fact" / "warning"
const highlight = (label: string, body: string) =>
  `<aside class="contentpage__highlight">
    <strong>${esc(label)}</strong>
    <p>${body}</p>
  </aside>`;

// Vertical timeline — each entry has date + title + body
const timeline = (entries: Array<{ date: string; title: string; body: string }>) =>
  `<ol class="contentpage__timeline">
    ${entries
      .map(
        e => `<li>
      <time>${esc(e.date)}</time>
      <h4>${esc(e.title)}</h4>
      <p>${e.body}</p>
    </li>`
      )
      .join('')}
  </ol>`;

// 2-column grid of case-study cards
const cards = (items: Array<{ title: string; meta?: string; body: string }>) =>
  `<div class="contentpage__cards">
    ${items
      .map(
        c => `<article class="contentpage__card">
      <h4>${esc(c.title)}</h4>
      ${c.meta ? `<span class="contentpage__card-meta">${esc(c.meta)}</span>` : ''}
      <p>${c.body}</p>
    </article>`
      )
      .join('')}
  </div>`;

// Contact card — one compact, gorgeous surface for "how to reach a human".
// Rendered on /about, /press and the privacy + terms tails so every path to a
// real reply looks identical. Each channel is a 1-tap icon tile (email / press /
// booking / call / tech) with a mailto or tel behind it — never a dead label.
type ContactChannel = {
  kind: 'email' | 'press' | 'booking' | 'call' | 'studio';
  label: string;
  hint: string;
  href: string;
  external?: boolean;
};

const CONTACT_ICONS: Record<ContactChannel['kind'], string> = {
  email: '<path d="M4 6h16v12H4z"/><path d="m4 7 8 6 8-6"/>',
  press:
    '<path d="M4 5h13a2 2 0 0 1 2 2v12H6a2 2 0 0 1-2-2z"/><path d="M19 9h1v10h-2"/><path d="M8 9h7M8 13h7"/>',
  booking: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M8 3v4M16 3v4M4 10h16"/>',
  call: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/>',
  studio: '<path d="M3 20h18"/><path d="M6 20V9l6-5 6 5v11"/><path d="M10 20v-5h4v5"/>'
};

const contactChannel = (c: ContactChannel) => `
  <a class="contact-card__chan" data-kind="${esc(c.kind)}" href="${esc(c.href)}"${
    c.external ? ' target="_blank" rel="noopener"' : ''
  }>
    <span class="contact-card__ico" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${CONTACT_ICONS[c.kind]}</svg>
    </span>
    <span class="contact-card__txt">
      <span class="contact-card__label">${esc(c.label)}${c.external ? ' ↗' : ''}</span>
      <span class="contact-card__hint">${esc(c.hint)}</span>
    </span>
  </a>`;

const contactCard = (
  channels: ContactChannel[],
  note = 'A real human reads every message · replies within 48 hours'
) => `
  <div class="contact-card">
    <div class="contact-card__who">
      <span class="contact-card__avatar" aria-hidden="true">bZ</span>
      <span class="contact-card__id">
        <strong>Brian Zalewski</strong>
        <span>solo artist · Newark, NJ</span>
      </span>
      <span class="contact-card__badge" aria-hidden="true"><i></i>open</span>
    </div>
    <div class="contact-card__grid">${channels.map(contactChannel).join('')}</div>
    <p class="contact-card__note">${note}</p>
  </div>`;

const MAILTO = 'mailto:brian@megabyte.space';
const TEL = 'tel:+14696943696';
const BOOKING = `${MAILTO}?subject=bZ%20booking%20or%20licensing&body=Hi%20bZ%20%E2%80%94%0A%0AWhat%3A%20(venue%20%2F%20project)%0AWhen%3A%20(date)%0AUse%3A%20(sync%20%2F%20sample%2F%20cover%2F%20performance)%0ABudget%3A%20%0A%0AThanks!`;
const PRESS = `${MAILTO}?subject=bZ%20press`;
const STUDIO = 'https://megabyte.space/connect/';

// Inline album thumbnail row — clickable cover chips
const albumChip = (a: (typeof ALBUMS)[number]) =>
  `<a class="contentpage__album-chip" href="/${esc(a.id)}">
    <img src="${esc(a.cover)}" alt="" loading="lazy" />
    <span>${esc(a.name)}</span>
  </a>`;

export const CONTENT_PAGES: ContentPage[] = [
  {
    slug: 'blog',
    title: 'Journal',
    eyebrow: 'ideas behind the music',
    description: 'Essays about the purpose, craft, and technology behind bZ.',
    ogImage: '/art/cover-reckless-grace.jpg',
    jsonLdType: 'CollectionPage',
    render: () => `
      <article class="contentpage__article">
        <p class="contentpage__lead">The songs are the center. The journal opens the control room: why they exist, what they are trying to change, and how they are made.</p>
        <div class="journal-grid">
          <a class="journal-card" href="/blog/a-million-overnight-release" data-content-page="blog/a-million-overnight-release">
            <img src="/art/cover-million-overnight.jpg" alt="A Million Overnight album artwork — a lone pianist beneath a cosmos of cyan stars and a staircase of light" loading="eager" decoding="async" />
            <span class="journal-card__copy"><small>New release</small><strong>A Million Overnight — Fourteen Anthems for the Overnight That Took Years</strong><span>The overnight-success gospel, told honest: wake-up house, strategy rap, and cinematic gospel-trap across fourteen songs.</span></span>
          </a>
          <a class="journal-card" href="/blog/ambrosia-release" data-content-page="blog/ambrosia-release">
            <img src="/art/cover-ambrosia.jpg" alt="Ambrosia album artwork — warm gold nectar glowing in the dark" loading="eager" decoding="async" />
            <span class="journal-card__copy"><small>New release</small><strong>Ambrosia — Twelve Cravings for the Food of the Gods</strong><span>The newest drop: nectar-trap to gospel-trap, hunger answered with grace, closing on Langston Hughes.</span></span>
          </a>
          <a class="journal-card" href="/blog/reckless-grace-humanitarianism" data-content-page="blog/reckless-grace-humanitarianism">
            <img src="/art/cover-reckless-grace.jpg" alt="Reckless Grace album artwork, glowing red against deep shadow" loading="eager" decoding="async" />
            <span class="journal-card__copy"><small>Impact</small><strong>Reckless Grace: Mercy Without Borders</strong><span>Why the album puts dignity, injustice, and humanitarian action in the spotlight.</span></span>
          </a>
          <a class="journal-card" href="/blog/songs-built-in-conversation" data-content-page="blog/songs-built-in-conversation">
            <img src="/art/cover-signals.jpg" alt="Signals album artwork suggesting a luminous transmission from a dark studio" loading="lazy" decoding="async" />
            <span class="journal-card__copy"><small>Inside the studio</small><strong>Songs Built in Conversation</strong><span>Our ChatGPT-to-lyrics and Suno style-prompt process, including the details hidden in the records.</span></span>
          </a>
          <a class="journal-card" href="/blog/press-release-wake-up-alice" data-content-page="blog/press-release-wake-up-alice">
            <img src="/art/cover-wake-up-alice.jpg" alt="Wake Up, Alice album artwork — a cracked looking-glass glowing blue in the dark" loading="lazy" decoding="async" />
            <span class="journal-card__copy"><small>Press release</small><strong>Wake Up, Alice — For Immediate Release</strong><span>The wonderland-noir record for anyone the system called crazy, and the catalog it extends.</span></span>
          </a>
        </div>
      </article>`
  },
  {
    slug: 'blog/reckless-grace-humanitarianism',
    title: 'Reckless Grace: Mercy Without Borders',
    eyebrow: 'impact · 7 min read',
    description: 'How Reckless Grace turns humanitarian conviction into music—and asks compassion to cross every border.',
    ogImage: '/art/cover-reckless-grace.jpg',
    jsonLdType: 'Article',
    render: () => `
      <article class="contentpage__article journal-article">
        ${figure('/art/cover-reckless-grace.jpg', 'Reckless Grace album artwork glowing in red and black', 'Reckless Grace treats mercy as motion: outward, border-crossing, and impossible to ration.')}
        <p class="contentpage__lead">This album began with a refusal: no human life belongs below the line. <em>Reckless Grace</em> was written to encourage humanitarianism by turning attention toward the injustices that distance and repetition can make easy to ignore.</p>
        ${pullquote('Can compassion cross a border faster than the rivers flow?', 'Reckless Grace')}
        ${divider('grace as a public act')}
        <p>Grace can sound private—a feeling, a prayer, a second chance. The record keeps pushing it into public life. “Nobody Beneath Us” insists on equal dignity. “Same Moon, Different City” collapses imagined distance. “We Don’t Need Another Martyr” chooses living people over symbolic sacrifice. “Power Wash the Capitol” turns moral discomfort toward institutions and power.</p>
        <p>The title track says it plainly: feed the hungry, free the frightened, hold the hurting, hear the hopeless. Those are not metaphors for personal growth. They are demands that empathy become material: food, shelter, safety, attention, policy, and presence.</p>
        ${divider('the spotlight is not the destination')}
        <p>Music cannot deliver aid by itself. It can, however, break the spell of abstraction. Statistics become neighbors; a border becomes a place where a person is waiting; injustice becomes something done to a body with a name. The goal is not guilt. The goal is sustained attention that survives the end of the song.</p>
        ${highlight('A listening practice', 'Choose one line that unsettles you. Follow it toward one credible organization, one local need, or one person you can help. Let the record create a next action, however small.')}
        ${divider('reckless does not mean careless')}
        <p>The “reckless” in the title is not aid without judgment. It is generosity without the usual tests of deservingness. The album asks whether we can give before agreement, bless before familiarity, and reject the habit of keeping score. Effective humanitarian work still requires listening, local leadership, evidence, and accountability. What it must not require is indifference.</p>
        ${divider('nobody outside, none forgotten')}
        <p>The closing idea is deliberately expansive: no one outside; none forgotten. That is the album’s measure of success—not whether it made suffering look cinematic, but whether it made another person harder to disregard. If the record leaves anything behind, let it be this: compassion is not diminished when it crosses a border. It becomes what it was for.</p>
        <p><a href="/reckless-grace">Listen to <em>Reckless Grace</em> →</a> &nbsp; <a href="/blog" data-content-page="blog">All journal stories →</a></p>
      </article>`
  },
  {
    slug: 'blog/songs-built-in-conversation',
    title: 'Songs Built in Conversation',
    eyebrow: 'inside the studio · 8 min read',
    description: 'How bZ uses ChatGPT for lyrical development and Suno style direction while keeping human taste in command.',
    ogImage: '/art/cover-signals.jpg',
    jsonLdType: 'Article',
    render: () => `
      <article class="contentpage__article journal-article">
        ${figure('/art/cover-signals.jpg', 'Signals album artwork resembling a luminous transmission in darkness', 'The production process is less “press a button” than an increasingly precise conversation about intention, performance, and sound.')}
        <p class="contentpage__lead">Our songs often start as a conversation with ChatGPT: a human premise, a stubborn emotional target, and enough revision to turn an idea into lyrics that can survive a voice. Then the lyric becomes a production brief for Suno—not a genre label, but a compact piece of direction.</p>
        ${divider('the human job is the point of view')}
        <p>ChatGPT is useful at expansion: alternate images, rhyme families, structural possibilities, and the question we have not yet asked. The artist still chooses the wound, the joke, the theology, the line worth repeating, and the line that feels false. We do not outsource taste. We use conversation to expose more choices, then become ruthless about which choices belong.</p>
        ${divider('write for a performance, not a page')}
        <p>The first quiet secret is that lyrics have to leave room for breath, emphasis, and repetition. A dense paragraph may read beautifully and sing terribly. We shape sections around changing vocal pressure: intimate verses, a pre-chorus that shortens the distance, a chorus with open vowels and a phrase the listener can own, then a bridge that earns a new perspective.</p>
        ${highlight('Secret #1 · Give every section a job', 'Verse reveals. Pre-chorus accelerates. Chorus resolves or declares. Bridge changes the meaning. If two sections do the same job, one of them is probably unnecessary.')}
        ${divider('the Suno prompt is direction, not adjectives')}
        <p>A strong style prompt names relationships over buzzwords: restrained minor-key verse into a major-lift gospel chorus; dry close vocal against enormous distant choir; half-time drums that release into double-time motion; warm piano under metallic sub-bass. Tempo, vocal character, arrangement arc, rhythmic feel, and mix perspective give the model something it can stage.</p>
        ${highlight('Secret #2 · Describe the camera', 'Even in audio, distance matters. “Whisper in the listener’s ear,” “choir at the far end of a cathedral,” and “drums entering like a door kicked open” describe depth more usefully than “epic.”')}
        ${divider('the clues hiding in the catalog')}
        <p>Listen for recurring craft decisions: the title arriving before the full beat; a choir answering rather than merely doubling; one concrete noun anchoring each abstract idea; the final chorus changing a single word; low-end restraint before the emotional turn; ad-libs that become a second narrator. Those details are not accidents. They are the production vocabulary being refined from song to song.</p>
        ${highlight('Secret #3 · Prompt the transition', 'Models often understand sections but flatten the journey between them. Specify the handoff: strip to breath and piano for two bars, reverse the choir into silence, then let the 808 arrive under the first word of the hook.')}
        ${divider('iteration is authorship')}
        <p>The most important work happens after the first plausible result. We compare versions, identify the ten seconds that contain the real song, rewrite toward that discovery, adjust the style direction, and try again. Sometimes the best generation has the wrong lyric delivery. Sometimes a flawed take reveals the right arrangement. Selection, revision, and refusal are creative acts.</p>
        <p>The practical rule is simple: use AI to make the field of possibility larger, then make the human decisions sharper. The finished song should not sound like the prompt. It should sound like it always needed to exist.</p>
        <p><a href="/credits" data-content-page="credits">Explore the track DNA →</a> &nbsp; <a href="/blog" data-content-page="blog">All journal stories →</a></p>
      </article>`
  },
  {
    slug: 'blog/press-release-wake-up-alice',
    title: 'For Immediate Release: bZ — Wake Up, Alice',
    eyebrow: 'press release · Newark, NJ',
    description:
      'bZ releases Wake Up, Alice — a wonderland-noir gospel record for anyone the system called crazy — extending a hustle-gospel catalog built one prompt at a time.',
    ogImage: '/art/cover-wake-up-alice.jpg',
    metaTitle: 'Press Release — bZ releases Wake Up, Alice',
    metaDescription:
      'FOR IMMEDIATE RELEASE: Newark artist bZ releases Wake Up, Alice, a wonderland-noir gospel concept album, extending a multi-album hustle-gospel catalog. Hard but holy.',
    jsonLdType: 'Article',
    render: () => `
      <article class="contentpage__article journal-article">
        ${figure('/art/cover-wake-up-alice.jpg', 'Wake Up, Alice album artwork — a cracked looking-glass glowing blue in the dark', 'Wake Up, Alice: cinematic awakenings that trade the conspiracy for the truth and walk back out the door.')}
        <p><strong>FOR IMMEDIATE RELEASE</strong> &nbsp;·&nbsp; Newark, New Jersey</p>
        <p class="contentpage__lead">bZ — the Newark, New Jersey hustle-gospel project of solo artist Brian Zalewski — releases <em>Wake Up, Alice</em>, a wonderland-noir concept album for anyone the system ever called crazy, now streaming at <a href="/wake-up-alice">bz.rocks</a>.</p>
        ${pullquote('The mirror never knew your name. Come home.', 'Wake Up, Alice')}
        ${divider('the record')}
        <p><em>Wake Up, Alice</em> is a cinematic gospel-trap descent and return: Alice at the cracked mirror, the rabbit that was only ever a rabbit, the Grays at the last-call hub, and the control room behind your own eyes. Each track trades conspiracy for clarity and walks back out the door — paranoia answered not with another theory but with mercy. It is hard but holy: street-real honesty inside a Christian devotional frame.</p>
        ${divider('the catalog')}
        <p>The release extends a catalog that now spans <strong>${ALBUMS.length} albums and ${TRACKS.length} tracks</strong>, all written, produced, and distributed from a one-person operation with no label. The body of work runs from border-mercy gospel and soup-kitchen dignity anthems to cosmic-tunnel prophecies and wise-mind recovery hymns — a single sustained argument that nobody belongs beneath the line.</p>
        ${highlight('How it is made', 'Lyrics are handwritten and refined in conversation, then staged with Suno; vocals are aligned with Whisper; and the site’s real-time visualizer and karaoke lyrics are engineered on the Web Audio API. Taste stays human; the tools make the field of possibility larger.')}
        ${divider('about bZ')}
        <p>bZ is Brian Zalewski, a Newark-based solo artist building hustle-gospel at the intersection of street-real honesty and Christian devotional tradition. The project ships music, artwork, a cinematic listening experience, and distribution from a single studio.</p>
        <p><strong>Listen:</strong> <a href="/wake-up-alice">Wake Up, Alice →</a> &nbsp; <strong>Press kit:</strong> <a href="/press" data-content-page="press">bz.rocks/press →</a> &nbsp; <a href="/blog" data-content-page="blog">All journal stories →</a></p>
      </article>`
  },
  {
    slug: 'blog/a-million-overnight-release',
    title: 'A Million Overnight — Fourteen Anthems for the Overnight That Took Years',
    eyebrow: 'new release · 4 min read',
    description:
      'bZ releases A Million Overnight — fourteen songs on the overnight success that secretly took years. Wake-up house, strategy rap, and cinematic gospel-trap, from “Wake Up, Wake Up” to “I Am the Tide.”',
    ogImage: '/art/cover-million-overnight.jpg',
    metaTitle: 'New Release — bZ: A Million Overnight (14-track hustle-gospel album)',
    metaDescription:
      'bZ drops A Million Overnight: 14 tracks of wake-up house, strategy rap, and cinematic gospel-trap about ascent, strategy, temptation, and surrender — “little by little, the beginning happened later.” Streaming at bz.rocks.',
    jsonLdType: 'Article',
    render: () => `
      <article class="contentpage__article journal-article">
        ${figure('/art/cover-million-overnight.jpg', 'A Million Overnight album artwork — a lone pianist in the blue hour beneath a cosmos of cyan stars and a staircase of light', 'A Million Overnight: the staircase of light was always there — it just took years of quiet work to see it.')}
        <p class="contentpage__lead">FOR IMMEDIATE RELEASE. Newark artist <strong>bZ</strong> releases <em>A Million Overnight</em> — fourteen anthems for the overnight that took years. It is the hustle-gospel told honest: the mirror the greats hand you when you ask for a million by morning, and the long, quiet staircase you climb instead.</p>
        ${pullquote('A million overnight, a lifetime getting right.', 'A Million Overnight')}
        <p>The record opens the way mornings do — <strong>“Wake Up, Wake Up”</strong> and <strong>“A Million Overnight”</strong> trade buoyant house for an intimate piano confession about ambition meeting a mirror. From there it plays the long game: <strong>“Checkmate”</strong> and <strong>“Demon Senate”</strong> turn strategy and spiritual warfare into cinematic gospel-trap, while <strong>“Point to Your Star”</strong> and <strong>“God Is Good”</strong> keep the compass pointed up.</p>
        ${divider('The temptations between')}
        <p>Grace here is never cheap. <strong>“Euphoria in Hell”</strong> and the Southern-gothic <strong>“Take the Fruit”</strong> sit in the pull of the easy thing; <strong>“Little by Little”</strong> answers with the discipline of the faithful-in-little. <strong>“The Beginning Happened Later”</strong> reframes every late start — the last will be first — before <strong>“Calm Mind, Open Heart,”</strong> <strong>“Bread Before a Broadcast,”</strong> and the transcendent closer <strong>“I Am the Tide”</strong> trade striving for surrender.</p>
        ${pullquote('Do the work, drop the pride, let the good take flight.', 'A Million Overnight')}
        <p>Like every bZ record, it was built one prompt at a time — hard but holy, zero drug talk, Christ-like hustle. <em>A Million Overnight</em> is streaming now at <a href="/million-overnight">bz.rocks/million-overnight</a>. Little by little, the beginning happened later.</p>
      </article>`
  },
  {
    slug: 'blog/ambrosia-release',
    title: 'Ambrosia — Twelve Cravings for the Food of the Gods',
    eyebrow: 'new release · 4 min read',
    description:
      'bZ releases Ambrosia — twelve cravings for the food of the gods. Nectar-trap, electro-house, dark folk, and gospel-trap in one eclectic feast, closing on Langston Hughes carried on a New Orleans beat.',
    ogImage: '/art/cover-ambrosia.jpg',
    metaTitle: 'New Release — bZ: Ambrosia (Twelve Cravings for the Food of the Gods)',
    metaDescription:
      'bZ drops Ambrosia: 12 tracks of nectar-trap, electro-house, dark folk, and gospel-trap about hunger, hope, and a heart worth guarding — ending on Langston Hughes’ “Hold fast to dreams.” Streaming at bz.rocks.',
    jsonLdType: 'Article',
    render: () => `
      <article class="contentpage__article journal-article">
        ${figure('/art/cover-ambrosia.jpg', 'Ambrosia album artwork — warm gold nectar glowing in the dark', 'Ambrosia: twelve cravings for the food of the gods — hunger answered with grace.')}
        <p class="contentpage__lead">bZ — the Newark hustle-gospel project of solo artist Brian Zalewski — releases <em>Ambrosia</em>, twelve cravings for the food of the gods, now streaming at <a href="/ambrosia">bz.rocks/ambrosia</a>. It is the newest chapter in a catalog that now spans <strong>${ALBUMS.length} albums and ${TRACKS.length} tracks</strong>, all written, produced, and shipped from one studio.</p>
        ${pullquote('Hold fast to dreams, for if dreams die — life is a broken-winged bird that cannot fly.', 'Hold Fast to Dreams (after Langston Hughes)')}
        ${divider('the feast')}
        <p><em>Ambrosia</em> is an eclectic feast — nectar-trap, electro-house, dark folk, and gospel-trap at one table. It opens on the title craving and its driving <em>Rigel Mix</em>, runs through the pure hunger of <em>More Ambrosia</em>, <em>A Little More</em>, and <em>More</em>, then turns toward the light: a lantern left burning in <em>Leave a Light Alight</em>, a heart worth guarding in <em>Don’t Go Stealing My Heart</em> and its close-miked <em>Antares Mix</em>, the locked-out ache of <em>Lost My Ticket</em>, the incantations <em>Voh-Rah Mor-Ah</em> and <em>Aelia Lumara</em>, and a closing meditation that carries Langston Hughes on a New Orleans beat.</p>
        ${divider('the argument')}
        <p>The record keeps the catalog’s single sustained argument: appetite is not the enemy — hunger is the thing that points you home. The food of the gods was never kept from the ones who crave it hardest. It is hard but holy: street-real honesty inside a Christian devotional frame, mercy offered to the hungriest at the table.</p>
        ${highlight('How it is made', 'Lyrics are handwritten and refined in conversation, then staged with Suno; vocals are aligned word-by-word with Whisper so the site’s karaoke and fullscreen lyrics follow every line even as you skip through a song; and the real-time visualizer is engineered on the Web Audio API. Taste stays human; the tools make the field of possibility larger.')}
        <p><strong>Listen:</strong> <a href="/ambrosia">Ambrosia → ${ALBUMS.find(a => a.id === 'ambrosia')?.trackIds.length ?? 12} tracks</a> &nbsp; <strong>Press kit:</strong> <a href="/press" data-content-page="press">bz.rocks/press →</a> &nbsp; <a href="/blog" data-content-page="blog">All journal stories →</a></p>
      </article>`
  },
  // ═══ WORLD OF BZ (the lore) ════════════════════════════════════════════
  // The connected universe behind the catalog. The "chapters" timeline is
  // DERIVED from the live ALBUMS array (sorted by release) so it auto-grows as
  // albums ship — never hand-maintained. The recurring-motifs cards are grounded
  // strictly in real album taglines/descriptions + real track ids (no fabrication).
  {
    slug: 'world',
    title: 'The World of bZ',
    eyebrow: 'the lore',
    description:
      'The connected universe behind the catalog — every album a chapter, and the recurring motifs that thread them: hard-but-holy hustle-gospel, the appeal to Ashton + Mila, mercy at the border, the throne of AI, the soup line, and scripture beside strategy.',
    metaTitle: 'The World of bZ — the lore connecting the albums',
    metaDescription:
      'A guided tour of the bZ universe: the albums as chapters in release order, plus the recurring motifs that run through every drop — hustle-gospel, the Appeal to Ashton + Mila, border mercy, the throne of AI, the soup line, and Robert Greene beside Proverbs.',
    jsonLdType: 'CollectionPage',
    render: () => {
      const MONTHS = [
        'January',
        'February',
        'March',
        'April',
        'May',
        'June',
        'July',
        'August',
        'September',
        'October',
        'November',
        'December'
      ];
      const fmtDate = (iso: string): string => {
        const parts = iso.split('-');
        const y = parts[0] ?? '';
        const mi = Number(parts[1] ?? '0') - 1;
        const month = MONTHS[mi] ?? '';
        return month ? `${month} ${y}` : y;
      };
      // Chapters = every album, in release order, derived from live data.
      const chapters = [...ALBUMS]
        .sort((a, b) => (a.releasedAt ?? '').localeCompare(b.releasedAt ?? ''))
        .map((a, i) => ({
          date: fmtDate(a.releasedAt ?? ''),
          title: `Chapter ${i + 1} · ${a.name}`,
          body: `<em>${esc(a.tagline)}.</em> ${esc(a.description)} <a href="/${esc(a.id)}">Enter ${esc(a.name)} · ${a.trackIds.length} tracks →</a>`
        }));
      const trackCount = ALBUMS.reduce((n, a) => n + a.trackIds.length, 0);
      return `
      <article class="contentpage__article">
        <p class="contentpage__lead">
          The catalog isn't a playlist — it's a <strong>world</strong>. ${ALBUMS.length} albums,
          ${trackCount} tracks, one Newark studio, and a handful of motifs that keep returning like
          scripture read in a new light. This is the map: the albums as chapters, and the threads
          that run beneath all of them.
        </p>

        ${pullquote(`The prayer and the punchline can share a bar.`, 'the working thesis of every bZ drop')}

        ${divider('the chapters')}
        <p>
          Each album is a chapter in the same book — read in the order it dropped. Open any one to
          play it in the browser without leaving this page.
        </p>
        ${timeline(chapters)}

        ${divider('recurring motifs')}
        <p>
          Six threads surface again and again across the catalog. None of them are branding — they're
          the actual preoccupations of the record: faith lived hard, family named with reverence,
          mercy carried to the margins, and strategy read beside scripture.
        </p>
        ${cards([
          {
            title: 'Hard but holy',
            meta: 'every album',
            body: `The founding register — a lit, JC-inspired <em>hustle gospel</em> built one prompt at a time. Christian-gangster ethic: street-smart and faith-rooted, reverent around family, zero drug references. The whole canon lives here.`
          },
          {
            title: 'The appeal — Ashton + Mila',
            meta: 'The Appeal',
            body: `An open letter in six movements — petitions, prophecies, and white-flag prayers, the case for clemency set to drum machines. The family names recur across the catalog, always with reverence.`
          },
          {
            title: 'Mercy at the border',
            meta: 'Mercy Drop',
            body: `Border-line gospel for the chrome-saint hour — checkpoints, soup lines, paper-cup parishes, chrome saints in armored prayer. <em>border-mercy</em>, <em>mercy-border</em>, and <em>afghanistan-mercy</em> carry the thread.`
          },
          {
            title: 'The throne of AI',
            meta: 'Wormhole Tape · Canopy Dispatch',
            body: `Cosmic-tunnel prophecies for the orbital coup — gray-alien gospel, pineal crowns, the syllabus that slings us home — landing in Nicene creeds read against AI terms of service (<em>homoousios-stone</em>, <em>terms-updated</em>).`
          },
          {
            title: 'The soup line',
            meta: 'across the catalog',
            body: `Service of the poor and needy, cooked into the songs themselves — <em>chef-lu-stew</em>, <em>soupe-saint-jean</em>, <em>paper-cup-gospel</em>. The kitchen and the sanctuary are the same room.`
          },
          {
            title: 'Scripture beside strategy',
            meta: 'the wisdom line',
            body: `Robert Greene and Proverbs and Psalms on the same shelf — every track carries a line of wisdom, a law or a scripture, tied to the move the song actually makes. Tap any now-playing track to read it.`
          }
        ])}

        ${divider('enter a chapter')}
        <p>${ALBUMS.length} albums and counting. Click any cover to open it in the player and start the tour.</p>
        <div class="contentpage__album-grid">
          ${ALBUMS.map(albumChip).join('')}
        </div>
      </article>`;
    }
  },

  // ═══ TODAY'S WORD (devotional) ═════════════════════════════════════════
  // A daily-rotating devotional. The "word" is a REAL track's `wisdom` line (a
  // Robert Greene law or a scripture — every one of the 168 tracks carries one).
  // Deterministic daily pick (UTC day index) so everyone sees the same word today
  // and a new one tomorrow. The track's grounded AI reflection (/api/wisdom, "how
  // this song lives its wisdom", KV-cached) is surfaced client-side via the
  // slug==='word' hook in main.ts doSwap() — reused, not generated anew.
  {
    slug: 'word',
    title: "Today's Word",
    eyebrow: 'daily wisdom',
    description:
      'A daily word from the catalog — a Robert Greene law, a scripture, or a hard-won line of wisdom drawn from one of the songs, with the track it lives in. A new one every day.',
    metaTitle: "Today's Word — daily wisdom from the bZ catalog",
    metaDescription:
      'One line of wisdom a day — a Robert Greene law, a scripture, or a hard-won truth pulled from a real bZ track, paired with the song it lives in and why. Come back tomorrow for the next word.',
    jsonLdType: 'WebPage',
    render: () => {
      const withWisdom = TRACKS.filter(t => t.wisdom && t.wisdom.trim());
      if (!withWisdom.length) {
        return `<article class="contentpage__article"><p>No word today — check back soon.</p></article>`;
      }
      const dayIdx = Math.floor(Date.now() / 86400000) % withWisdom.length;
      const t = withWisdom[dayIdx] ?? withWisdom[0]!;
      const album = ALBUMS.find(a => a.id === t.album);
      const albumName = album?.name ?? '';
      return `
      <article class="contentpage__article contentpage__article--word">
        <p class="contentpage__lead">
          Every song in the catalog carries a line of wisdom — a law, a scripture, or a hard-won
          truth tied to the move it makes. One surfaces here each day. Here's today's.
        </p>

        <blockquote class="word__verse">${esc(t.wisdom ?? '')}</blockquote>

        <div class="word__track">
          <img class="word__track-cover" src="${esc(t.cover)}" alt="${esc(t.title)} cover" width="72" height="72" loading="lazy" decoding="async" />
          <div class="word__track-meta">
            <span class="word__track-eyebrow">drawn from</span>
            <strong>${esc(t.title)}</strong>
            ${albumName ? `<span class="word__track-album">${esc(albumName)}</span>` : ''}
            <a class="word__play" data-track="${esc(t.id)}" href="/${esc(t.album)}">▶ Play “${esc(t.title)}”</a>
          </div>
        </div>

        <div class="word__reflection" id="wordReflection" data-wisdom-track="${esc(t.id)}" aria-live="polite">
          <span class="word__reflection-loading">Reading how the song lives this…</span>
        </div>

        ${divider('why a word?')}
        <p>
          Robert Greene and Proverbs and Psalms on the same shelf — ${withWisdom.length} tracks, each
          with its own line of wisdom tied to a concrete move in the song. This page rotates through
          them one day at a time. Tap play to hear today's in full, then come back tomorrow.
        </p>
      </article>`;
    }
  },

  // ═══ LISTEN EVERYWHERE (smart-link hub) ════════════════════════════════
  // A share-friendly "link in bio" hub — every album with its VERIFIED direct
  // streaming links (album.links, resolved by scripts/resolve-album-links.ts) plus
  // on-site play. Grounded: only real, verified platform URLs render (no fabricated
  // or search-fallback links). Cards derive from the live ALBUMS array.
  {
    slug: 'links',
    title: 'Listen Everywhere',
    eyebrow: 'all platforms',
    description:
      'Every bZ album on every platform it is distributed to — Spotify, Apple Music, and more — plus instant play right here. One page to share anywhere.',
    metaTitle: 'Listen Everywhere — every bZ album on every platform',
    metaDescription:
      'The one link to share: every bZ album with direct Spotify, Apple Music, YouTube Music, Tidal, and Amazon Music links where available, plus instant in-browser play.',
    jsonLdType: 'CollectionPage',
    render: () => {
      const PLAT: ReadonlyArray<readonly [string, string]> = [
        ['spotify', 'Spotify'],
        ['appleMusic', 'Apple Music'],
        ['youtubeMusic', 'YouTube Music'],
        ['tidal', 'Tidal'],
        ['amazonMusic', 'Amazon Music']
      ];
      // Build per-album entries, then lead with the albums that actually HAVE
      // verified platform links (newest-first within each group) — the streaming
      // links are the whole point of a smart-link hub, so they must not sit below
      // the fold behind not-yet-distributed newer drops.
      const entries = ALBUMS.map(a => {
        const links = (a.links ?? {}) as Record<string, string | undefined>;
        const plats = PLAT.filter(([k]) => links[k]);
        return { a, plats, links };
      }).sort(
        (x, y) =>
          (y.plats.length ? 1 : 0) - (x.plats.length ? 1 : 0) ||
          (y.a.releasedAt ?? '').localeCompare(x.a.releasedAt ?? '')
      );
      const cards = entries
        .map(({ a, plats, links }) => {
          const platformLinks = plats
            .map(
              ([k, label]) =>
                `<a class="links__platform" href="${esc(links[k] ?? '')}" target="_blank" rel="noopener noreferrer">${esc(label)}</a>`
            )
            .join('');
          return `<article class="links__card">
          ${albumChip(a)}
          <div class="links__body">
            <h4>${esc(a.name)}</h4>
            <p>${esc(a.tagline)}</p>
            <div class="links__actions">
              <a class="links__play" href="/${esc(a.id)}">▶ Play on bz.rocks</a>
              <button type="button" class="links__download" data-download-album="${esc(a.id)}">⬇ Download</button>
              ${platformLinks}
            </div>
          </div>
        </article>`;
        })
        .join('');
      return `
      <article class="contentpage__article">
        <p class="contentpage__lead">
          Every bZ album, on every platform it's distributed to — plus instant play right here.
          ${ALBUMS.length} albums, one page. Bookmark it, share it anywhere.
        </p>
        ${divider('the albums')}
        <div class="links__grid">${cards}</div>
      </article>`;
    }
  },

  // ═══ DOWNLOADS (offline library manager) ══════════════════════════════
  // Device-specific view of tracks saved for offline (#49). The list is filled
  // CLIENT-SIDE from the Cache API via the slug==='downloads' hook in main.ts
  // doSwap() (enhanceDownloadsPage) — the render() here is just the shell + how-to.
  {
    slug: 'downloads',
    title: 'Your Downloads',
    eyebrow: 'offline library',
    description:
      "Tracks you've saved for offline listening — manage your offline library, see storage used, and remove downloads.",
    metaTitle: 'Your Downloads — offline library',
    metaDescription:
      "Manage the tracks you've saved to this device for offline listening: see storage used, remove individual downloads, or clear them all.",
    jsonLdType: 'WebPage',
    render: () => `
      <article class="contentpage__article">
        <p class="contentpage__lead">
          Tracks you've saved to this device play with no connection — on a flight, the subway,
          anywhere. Downloads live only on this device and survive app updates; manage them here.
        </p>
        <div id="downloadsRoot" class="downloads" aria-live="polite">
          <p class="downloads__loading">Checking your offline library…</p>
        </div>
        ${divider('how to download')}
        <p>
          Open any track's <strong>⋮ more menu</strong> and tap <strong>“Download for offline”</strong>,
          or save a whole album from <a href="/links" data-content-page="links">Listen Everywhere</a>.
          Saved tracks appear above the moment they finish.
        </p>
      </article>`
  },

  // ═══ ABOUT ════════════════════════════════════════════════════════════
  {
    slug: 'about',
    title: 'About',
    eyebrow: 'who is this',
    description:
      'Brian Zalewski — Newark-based solo artist. Hustle-gospel music. Megabyte Labs founder. Hard but holy.',
    ogImage: '/og/og-about.jpg',
    metaTitle: 'About — artist, theology, process, support',
    metaDescription:
      'Brian Zalewski is bZ — solo hustle-gospel artist out of Newark, NJ. The full story: bio, hard-but-holy theology, the 5-stage song-making process, how to support the studio, and how to connect. 6 albums, 50+ tracks.',
    jsonLdType: 'AboutPage',
    render: () => `
      <article class="contentpage__article">
        <figure class="contentpage__hero">
          <img src="/art/brian-zalewski.png" alt="Brian Zalewski" width="220" height="220" loading="lazy" />
          <figcaption>Brian Zalewski · Founder, Megabyte Labs · Newark, NJ</figcaption>
        </figure>

        <p class="contentpage__lead">
          bZ is Brian Zalewski — full-stack TypeScript developer turned hustle-gospel artist.
          15+ years of code, two decades of faith, one Newark-based one-person studio.
          <strong>Hard but holy.</strong>
        </p>

        ${pullquote(`Lifelong passion meets purpose — an open-source studio, a personal portfolio, and a launchpad for ideas worth building.`, 'Megabyte Labs manifesto')}

        ${figure('/art/pages/about-hero.png', "Brian's studio at night", 'The studio · multiple monitors, mic, vinyl, Bible on the desk.')}

        ${divider('the artist')}
        <p>
          The catalog spans ${ALBUMS.length} albums and ${TRACKS.length} tracks, including Panda
          Desiiignare, The Appeal, Halo, Wormhole Tape, Mercy Drop, and St. John's Canon. Lyrics
          handwritten and refined with Suno. Audio production, mixing, visualizer engineering,
          and every line of this website ship from a one-person operation.
        </p>
        <p>
          Christian-gangster ethic. Robert Greene + Proverbs + Psalms on the same shelf.
          Reverent around family names. Zero drug references. Service-of-poor-and-needy
          is the throughline.
        </p>

        ${divider('the day job')}
        <p>
          Megabyte Labs is the open-source studio behind it all. Specialties: Angular,
          Ionic, Cordova — extended into robotics, home automation, DevOps, and
          infrastructure-as-code. Hundreds of public projects, millions of downloads.
        </p>
        <div class="contentpage__stats">
          <div><strong>15+</strong><span>years experience</span></div>
          <div><strong>100s</strong><span>open-source projects</span></div>
          <div><strong>millions</strong><span>downloads served</span></div>
          <div><strong>countless</strong><span>sites + apps shipped</span></div>
        </div>

        ${minorDivider('origin')}
        <p>
          Born in Pennsylvania, raised between Pittsburgh and South Jersey, now anchored
          in Newark. The music started as catharsis — three decades of journaling that
          finally found a sound stack worth pouring into. The site you're reading is
          itself the proof-of-concept: one person, no label, full-stack from the lyric
          draft to the worker that's serving you these bytes.
        </p>

        ${minorDivider('what bZ believes')}
        <ul class="contentpage__beliefs">
          <li><strong>The kingdom is now</strong> — the grind and the gospel are the same direction.</li>
          <li><strong>Family first</strong> — wife, kids, parents, in-laws referred to by name and protected by silence.</li>
          <li><strong>Discipline over dopamine</strong> — zero drug references, zero hedonism, full sincerity.</li>
          <li><strong>Service over spectacle</strong> — St. John's Soup Kitchen is the throughline, not the marketing.</li>
          <li><strong>Open source as worship</strong> — code published in the open is its own act of generosity.</li>
        </ul>

        ${minorDivider('influences')}
        <p>
          Lecrae · Andy Mineo · Beautiful Eulogy · NF · Tobe Nwigwe · Killer Mike ·
          Robert Greene's <em>48 Laws of Power</em> · the Psalms · the Sermon on the Mount ·
          Brooklyn block-history · Spanish street idioms · the Megabyte Labs open-source corpus.
        </p>

        ${figure('/art/pages/about-studio-2.png', 'Hands writing lyrics in a leather notebook by warm desk-lamp light', "Lyric draft · the only stage of the pipeline that's 100% human.")}

        ${minorDivider('tools + setup')}
        <ul class="contentpage__stack">
          <li><strong>Music gen</strong>Suno v3.5 / v4 / v4.5</li>
          <li><strong>Lyric align</strong>OpenAI Whisper + Needleman-Wunsch</li>
          <li><strong>BPM detect</strong>aubio FFT beat tracker (Python)</li>
          <li><strong>Web stack</strong>Cloudflare Workers + vanilla TS + Vite</li>
          <li><strong>AI chat</strong>Cloudflare Workers AI · Llama 3.3 70B</li>
          <li><strong>Distribution</strong>oEmbed · Twitter Player · web component <code>&lt;bzmusic-player&gt;</code></li>
          <li><strong>Email</strong>Listmonk (self-hosted) · double opt-in</li>
          <li><strong>Payments</strong>Square (donations) · Stripe (consulting)</li>
        </ul>

        ${minorDivider('the catalog')}
        <p>Six albums to date. Click any cover to open it in the player.</p>
        <div class="contentpage__album-grid">
          ${ALBUMS.map(albumChip).join('')}
        </div>

        ${minorDivider('the journey')}
        ${timeline([
          {
            date: '2011',
            title: 'First public open-source commit',
            body: 'Cordova plugins, Stencil components. The Megabyte Labs corpus starts taking shape.'
          },
          {
            date: '2018',
            title: 'Megabyte Labs founded',
            body: 'Personal brand → open-source studio with hundreds of projects, millions of downloads.'
          },
          {
            date: '2024',
            title: 'Suno v3 launches',
            body: 'First experiments with AI-generated music. Hand-written lyrics + machine-rendered takes click immediately.'
          },
          {
            date: '2025',
            title: 'Panda Desiiignare drops',
            body: 'First public bZ album. Hustle-gospel born.'
          },
          {
            date: '2026',
            title: "St. John's Canon + Mercy Drop",
            body: 'Six-album catalog. Whisper-aligned karaoke + Workers AI chat + cinematic visualizers all shipping from a one-person studio.'
          }
        ])}

        ${minorDivider('daily rhythm')}
        ${cards([
          {
            title: 'Mornings · code',
            meta: '6am-12pm',
            body: 'Megabyte Labs consulting + open-source maintenance. Deep work block when caffeine + circadian focus peak.'
          },
          {
            title: 'Afternoons · family',
            meta: '12-6pm',
            body: 'Wife. Kids. Real life. No phone, no laptop, no Slack. The day-job hard-stops.'
          },
          {
            title: 'Evenings · music',
            meta: '8-11pm',
            body: 'Lyric drafts, Suno takes, audio analysis. The hustle-gospel studio runs on the late shift.'
          },
          {
            title: 'Sunday · church + reset',
            meta: 'all day',
            body: 'Sabbath proper. No code, no email. The week resets in a pew + at a soup kitchen.'
          }
        ])}

        ${divider('the theology · hard but holy')}
        <p>
          "Hard but holy" isn't a brand line — it's the working theology behind every track.
          The anchor is <strong>James 1:27</strong>: "Pure and undefiled religion before God
          is this: to visit orphans and widows in their trouble, and to keep oneself unspotted
          from the world." Visit orphans + widows = service. Unspotted from the world =
          discipline. Hard but holy is just James 1:27 set to 808s.
        </p>
        ${pullquote(`Win through your actions, never through argument.`, 'Robert Greene · Law 9 — recurring lyric across the catalog')}

        ${minorDivider('what you will + won’t hear')}
        ${cards([
          {
            title: 'What you will hear',
            body: 'Reverence around family — by name and by silence. Discipline framed as freedom. Service of the poor as the throughline. Scripture quoted with chapter + verse. Robert Greene’s 48 Laws as wisdom literature.'
          },
          {
            title: 'What you won’t hear',
            body: 'Zero drug references, by editorial rule. No misogyny — every woman treated as image-bearer. No cheap grace, no triumphalism. Strong words only in service of weight, never edge.'
          }
        ])}
        <p>
          "Christian-gangster" isn't an oxymoron — it's lineage. David ran a Robin Hood
          operation in the Judean wilderness before he was king. Jesus flipped the temple
          tables. The cross is a hard place; holiness was never gentle. Weight in the
          production, truth in the lyric, reverence in the family treatment — the only
          triangle that holds.
        </p>

        ${divider('three pillars')}
        ${cards([
          {
            title: 'Mercy',
            meta: 'James 2:13',
            body: '"Mercy triumphs over judgment." Every track assumes the listener is hurting somehow, and meets that hurt without flinching, without exploiting.'
          },
          {
            title: 'Discipline',
            meta: 'Hebrews 12:11',
            body: '"No discipline seems pleasant at the time." The kingdom + the grind point the same direction. The editorial rules are non-negotiable for a reason.'
          },
          {
            title: 'Service',
            meta: 'Matthew 25:40',
            body: `"Whatever you did for the least of these, you did for me." St. John's Soup Kitchen of Newark is the throughline — not the marketing.`
          }
        ])}

        ${minorDivider('on AI in worship music')}
        <p>
          Suno is a tool, not a co-author. <strong>Every lyric is human-written.</strong> The
          model renders the take; the human decides what ships — no different from a vocalist
          using a microphone they didn't engineer. If the model improvises a line that lands,
          it gets written down, judged on its own merit, and re-prompted as a deliberate edit
          or rejected. The human is always the last editor.
        </p>
        <details>
          <summary>Is this safe to play in church?</summary>
          <p>Halo + St. John's Canon are. Panda Desiiignare + Wormhole Tape lean experimental — vibe-check first. The Appeal is the open letter to family; listen before deciding.</p>
        </details>
        <details>
          <summary>Is the AI-music thing a gimmick?</summary>
          <p>No. AI is just the latest synthesizer. Multi-track tape, drum machines, autotune, DAWs, sampling — every generation of music tech was called a gimmick first. Suno makes solo full-band production accessible to one bedroom producer.</p>
        </details>

        ${divider('how a song gets made')}
        <p>
          Every bZ track is human-directed, AI-augmented. No prompt-and-pray. Each song ships
          through a five-stage pipeline before it ever lands on the site.
        </p>
        ${figure('/art/pages/process-pipeline.png', 'The 5-stage pipeline visualization', 'Lyric → Suno → Whisper → audio analysis → visual. Five stages, one song.')}
        <ol class="contentpage__steps">
          <li><strong>Concept + lyric draft</strong> — handwritten, anchored on a verse, a vibe, or a single line that won't let go.</li>
          <li><strong>Suno generation</strong> — refined lyrics + a tight style tag through Suno v3.5/v4/v4.5. Usually 4-12 takes until the vibe lands; full provenance saved per-track in <code>SUNO_META</code>.</li>
          <li><strong>Whisper alignment</strong> — word-by-word timing via OpenAI Whisper-1, post-processed with Needleman-Wunsch so karaoke hits the right syllable.</li>
          <li><strong>Audio analysis</strong> — aubio FFT extracts measured BPM + key so visualizer presets snap to tempo from frame zero.</li>
          <li><strong>Visual + UI</strong> — six WebGL visualizers, Web Audio FFT engine, per-album palette, cinematic transitions, plus a shareable embed widget per release.</li>
        </ol>

        ${minorDivider('editorial rules · non-negotiable')}
        <ul>
          <li>Zero drug references. Discipline over dopamine.</li>
          <li>Family names handled with reverence — Brian, Laura, Adrian, CK.</li>
          <li>Sharp + punchy. Active voice. Action-verb CTAs. Flesch ≥ 60.</li>
          <li>Banned slop words (limitless, leverage, robust…) get rejected at edit.</li>
          <li>Service-of-poor-and-needy stays the throughline.</li>
        </ul>

        ${minorDivider('anatomy of one track')}
        <p>"Chef Lu Stew" from Panda Desiiignare, start to finish:</p>
        ${cards([
          {
            title: '1 · Verse caught me',
            meta: 'Mark 6:42',
            body: '"They all ate and were satisfied" — the feeding of the 5,000. Image of a chef feeding the line.'
          },
          {
            title: '2 · Lyric draft',
            meta: '~45min · pen + paper',
            body: 'Three verses, two-line chorus. Hook: "Chef Lu in the kitchen, fire in the pot." Repeats four times.'
          },
          {
            title: '3 · Suno take',
            meta: '~2h · 7 takes',
            body: '<code>boom bap, jazz piano, vinyl crackle, 88 bpm, no autotune</code>. Take 5 nailed it; 1-4 drifted on tempo.'
          },
          {
            title: '4 · Whisper align',
            meta: '~3min',
            body: '247 words mapped to timestamps; Needleman-Wunsch repaired 4 misalignments where Suno blurred syllables.'
          },
          {
            title: '5 · BPM measure',
            meta: '~30s',
            body: 'aubio confirmed 87.4 bpm, C minor at 0.92 confidence. Visualizer locked to the tempo grid.'
          },
          {
            title: '6 · Shipped',
            meta: '/desiiignare/chef-lu-stew',
            body: 'Most-shared track of the album. Played at a parish soup-kitchen benefit.'
          }
        ])}
        ${highlight(
          '~$0.42 per shipped track',
          `
          Suno credits ~$0.30 amortized across the monthly plan, Whisper-1 ~$0.02, aubio free,
          Sharp + Cloudflare Workers ~$0.10/track for storage + delivery over its lifetime.
        `
        )}

        ${divider('support the studio')}
        <p>
          The studio runs lean — one person, open-source stack, no label deal. Five ways to
          keep it independent, in ascending order of commitment. The free options matter most.
        </p>
        <ol class="contentpage__steps">
          <li><strong>Share a track</strong> (free) — the highest-leverage move. Open any track, hit share, send to one friend who'd actually listen.</li>
          <li><strong>Subscribe to drops</strong> (free) — one email per album. Open the AI chat (⌘K) or any album footer. Listmonk, double opt-in, never resold.</li>
          <li><strong>Tip</strong> — one-time via <a href="https://www.paypal.me/HeyMegabyte" target="_blank" rel="noopener">paypal.me/HeyMegabyte ↗</a>. Every $5 ≈ 1,700 Spotify streams.</li>
          <li><strong>Sponsor</strong> — recurring via <a href="https://github.com/sponsors/HeyMegabyte" target="_blank" rel="noopener">github.com/sponsors/HeyMegabyte ↗</a>. Predictable runway = committed drop dates.</li>
          <li><strong>Hire the studio</strong> — TypeScript / Cloudflare / mobile work via <a href="https://megabyte.space/connect/" target="_blank" rel="noopener">megabyte.space/connect ↗</a>. The most direct way to fund the music.</li>
        </ol>
        ${highlight(
          'Where the money goes',
          `
          Studio cost stack runs ~$75/mo: Cloudflare Workers + R2 + KV (~$30), Suno + Whisper
          (~$20), domain + email + DNS (~$15), Listmonk VPS (~$10). Any surplus routes to
          <strong>St. John's Soup Kitchen of Newark</strong> — serving daily meals since 1981.
          Donate directly at <a href="https://www.njsk.org/" target="_blank" rel="noopener">njsk.org ↗</a>.
          First annual transparency report drops January 2027.
        `
        )}

        ${minorDivider('what shaped the thinking')}
        <ul>
          <li><em>The 48 Laws of Power</em> — Robert Greene (read 3×, marked up)</li>
          <li><em>The Sermon on the Mount</em> — Matthew 5-7 (re-read annually)</li>
          <li><em>Atomic Habits</em> — James Clear (the discipline scaffold)</li>
          <li><em>Show Your Work</em> — Austin Kleon (why this whole site exists)</li>
          <li><em>The Pragmatic Programmer</em> — Hunt + Thomas (the engineering operating system)</li>
          <li>The Psalms — anchor when nothing else does</li>
        </ul>

        ${minorDivider("what's next")}
        ${highlight(
          'Roadmap · 2026-2027',
          `
          New album every 2 months. First public live show pencilled for Q3 2026.
          The St. John's Canon fundraising hits $10K-give-back milestone. The
          <code>&lt;bzmusic-player&gt;</code> web component publishes to npm.
          Workers AI chat gains web-research deep-mode.
        `
        )}

        ${divider('connect · best path by intent')}
        <p>Pick the closest door. Each one opens a pre-filled note — add the specifics and send. One well-formed email beats three fragments.</p>
        ${contactCard(
          [
            { kind: 'email', label: 'Say hello', hint: 'anything else', href: MAILTO },
            { kind: 'press', label: 'Press', hint: 'interviews · EPK', href: PRESS },
            { kind: 'booking', label: 'Booking', hint: 'shows · sync', href: BOOKING },
            { kind: 'call', label: 'Call', hint: '+1 469 694 3696', href: TEL },
            { kind: 'studio', label: 'Tech', hint: 'hire the studio', href: STUDIO, external: true }
          ],
          'Replies within 48h · voicemail returned within 24h on weekdays · prayer requests handled privately, never published'
        )}
        <details class="contact-tips">
          <summary>Faster replies — 4 things to include</summary>
          <ol>
            <li>Skim this page — many answers live here.</li>
            <li>Include specifics (venue date, capacity, project link), not "let's hop on a call."</li>
            <li>For licensing, name the use — sync, sample, cover, or performance.</li>
            <li>Send one well-formed email, not three fragments. NDAs signed on request.</li>
          </ol>
        </details>

        ${minorDivider('social + studio')}
        <ul class="contentpage__connect">
          <li><a href="https://megabyte.space" target="_blank" rel="noopener">megabyte.space — main studio site ↗</a></li>
          <li><a href="https://github.com/HeyMegabyte" target="_blank" rel="noopener">GitHub · @HeyMegabyte ↗</a></li>
          <li><a href="https://www.linkedin.com/company/megabyte-labs" target="_blank" rel="noopener">LinkedIn · Megabyte Labs ↗</a></li>
          <li><a href="https://twitter.com/HeyMegabyte" target="_blank" rel="noopener">X / Twitter · @HeyMegabyte ↗</a></li>
          <li><a href="https://www.instagram.com/heymegabyteofficial/" target="_blank" rel="noopener">Instagram · @heymegabyteofficial ↗</a></li>
          <li><a href="https://www.youtube.com/@HeyMegabyte" target="_blank" rel="noopener">YouTube · @HeyMegabyte ↗</a></li>
        </ul>
      </article>
    `
  },

  // ═══ CREDITS ══════════════════════════════════════════════════════════
  {
    slug: 'credits',
    title: 'Tracks',
    eyebrow: 'every song, every dna',
    description:
      'Suno model, BPM source, generation date — auto-rendered from SUNO_META so the catalog audits itself.',
    ogImage: '/og/og-credits.jpg',
    metaTitle: 'Credits — per-track DNA + tool credits + licensing',
    metaDescription:
      'Every bZ track shows its Suno model, BPM source, key, generation date. Tool credits, OSS honor roll, licensing summary. Full transparency.',
    jsonLdType: 'CollectionPage',
    render: () => {
      const rows = TRACKS.map(t => {
        const m = SUNO_META[t.id];
        if (!m) return null;
        const album = ALBUMS.find(a => a.id === t.album);
        return `<tr>
          <td><strong>${esc(t.title)}</strong><br /><small>${esc(album?.name ?? '')}</small></td>
          <td>${esc(m.sunoModelName ?? m.sunoModel ?? '—')}</td>
          <td>${m.sunoBpm ? `${Math.round(m.sunoBpm)} bpm` : '—'}<br /><small>${esc(m.sunoBpmSource ?? '')}</small></td>
          <td>${esc(m.sunoKey ?? '—')}<br /><small>${esc(m.sunoKeySource ?? '')}</small></td>
          <td>${m.sunoCreatedAt ? esc(m.sunoCreatedAt.slice(0, 10)) : '—'}</td>
          <td>${m.sunoId ? `<a href="https://suno.com/song/${esc(m.sunoId)}" target="_blank" rel="noopener">↗</a>` : '—'}</td>
        </tr>`;
      })
        .filter(Boolean)
        .join('');
      const stats = {
        total: TRACKS.length,
        withSuno: TRACKS.filter(t => SUNO_META[t.id]).length,
        withBpm: TRACKS.filter(t => SUNO_META[t.id]?.sunoBpm).length,
        withKey: TRACKS.filter(t => SUNO_META[t.id]?.sunoKey).length
      };
      return `
        <article class="contentpage__article">
          <p class="contentpage__lead">
            Transparency first. Every track shows its Suno DNA — model, BPM, key,
            generation date — so anyone studying the AI-music pipeline can see exactly
            what shipped.
          </p>

          ${figure('/art/pages/credits-data-viz.png', 'Frequency bars data visualization', 'Every track gets measured. BPM + key + spectrum logged from generation through ship.')}

          <div class="contentpage__stats">
            <div><strong>${stats.total}</strong><span>total tracks</span></div>
            <div><strong>${stats.withSuno}</strong><span>full provenance</span></div>
            <div><strong>${stats.withBpm}</strong><span>measured BPM</span></div>
            <div><strong>${stats.withKey}</strong><span>detected key</span></div>
          </div>

          ${divider('data sources')}
          <ul>
            <li><strong>tag</strong> — value parsed from Suno's style/genre tags at generation time</li>
            <li><strong>audio</strong> — measured via aubio FFT analysis on the rendered MP3</li>
          </ul>

          ${divider('per-track table')}
          <div class="contentpage__table-wrap">
            <table class="contentpage__table">
              <thead><tr><th>Track</th><th>Model</th><th>BPM</th><th>Key</th><th>Made</th><th>↗</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>

          ${divider('lyric timing')}
          <p>
            Every track ships with word-by-word timing data (whisper-aligned via
            Needleman-Wunsch) at <code>/lyrics/&lt;id&gt;.json</code>. That powers the
            karaoke overlay + fullscreen lyrics + the np-panel live lyric preview.
            Download per-track <code>.txt</code> + <code>.lrc</code> from the album-art
            modal of any playing track.
          </p>

          ${divider('tool credits')}
          <ul class="contentpage__stack">
            <li><strong>Music gen</strong><a href="https://suno.com" target="_blank" rel="noopener">Suno ↗</a> v3.5 / v4 / v4.5</li>
            <li><strong>Lyric align</strong><a href="https://github.com/openai/whisper" target="_blank" rel="noopener">OpenAI Whisper ↗</a></li>
            <li><strong>BPM + key</strong><a href="https://aubio.org/" target="_blank" rel="noopener">aubio ↗</a> FFT</li>
            <li><strong>Image processing</strong><a href="https://sharp.pixelplumbing.com/" target="_blank" rel="noopener">Sharp ↗</a></li>
            <li><strong>Edge runtime</strong><a href="https://workers.cloudflare.com/" target="_blank" rel="noopener">Cloudflare Workers ↗</a></li>
            <li><strong>AI chat</strong><a href="https://developers.cloudflare.com/workers-ai/" target="_blank" rel="noopener">Workers AI / Llama 3.3 70B ↗</a></li>
            <li><strong>Visualizer</strong>Web Audio API + WebGL via custom shaders</li>
            <li><strong>Build</strong><a href="https://vitejs.dev/" target="_blank" rel="noopener">Vite ↗</a> · <a href="https://typescriptlang.org" target="_blank" rel="noopener">TypeScript ↗</a></li>
          </ul>

          ${divider('licensing')}
          <p>
            All bZ recordings are © Brian Zalewski / Megabyte Labs, all rights reserved.
            Lyrics + audio are NOT Creative Commons — please email
            <a href="mailto:brian@megabyte.space?subject=bZ%20licensing">brian@megabyte.space</a>
            for sample clearance, sync licensing, or cover-rights requests.
          </p>

          ${divider('special thanks')}
          <p>
            Family · St. John's Soup Kitchen volunteers · the open-source maintainers of
            every dependency in <code>package.json</code> · every subscriber who clicked
            through on a first-listen email · every friend who shared a track.
          </p>

          ${figure('/art/pages/credits-spectrum.png', 'Frequency spectrum analyzer in cyan', 'Every measurement saved per-track. Reproducible, auditable, transparent.')}

          ${divider('honor roll')}
          <p>Specific open-source maintainers whose work this catalog rides on:</p>
          ${cards([
            {
              title: 'Lovell Fuller',
              meta: 'maintainer · sharp',
              body: 'Sharp is the image-processing workhorse behind every cover render, favicon set, and DALL-E optimization on this site.'
            },
            {
              title: 'Evan You',
              meta: 'creator · Vite',
              body: 'Vite makes the dev loop fast enough that the whole UI can be re-shipped in a single evening. The reason this site has shipped dozens of iterations.'
            },
            {
              title: 'Paul Adenot',
              meta: 'spec editor · Web Audio API',
              body: 'The Web Audio API spec work made browser-native FFT analysis a one-liner. Every visualizer + the karaoke alignment owes him.'
            },
            {
              title: 'Daniel Stenberg',
              meta: 'creator · curl',
              body: 'curl is the silent dependency under every script in /scripts/. The fetch backbone of the entire pipeline.'
            }
          ])}

          ${divider('model version history')}
          ${timeline([
            {
              date: 'Q3 2024',
              title: 'Suno v3 first takes',
              body: 'Initial experiments. Lyric coherence weak; vibes occasionally landed.'
            },
            {
              date: 'Q4 2024',
              title: 'Suno v3.5 — Panda starts',
              body: 'Coherence + length improved. First catalog-worthy tracks shipped.'
            },
            {
              date: 'Q2 2025',
              title: 'Suno v4 — Halo + Appeal',
              body: 'Vocal clarity jumps. Stretched takes from 90s to 3+ min reliably.'
            },
            {
              date: 'Q4 2025',
              title: 'Suno v4.5 — Wormhole + Mercy + Canon',
              body: 'Style-tag honoring much tighter. Most takes ship now ship from generation 1-3.'
            },
            {
              date: '2026',
              title: 'Workers AI Llama 3.3 70B',
              body: "In-app DJ chat backend swapped from Anthropic Claude to Cloudflare's free-tier Llama. ~40% latency improvement, $0 per chat."
            }
          ])}

          ${divider('made on')}
          ${highlight(
            'Geography matters',
            `
            Every track was made in Newark, NJ — the same metro as the named subjects of
            half the songs. St. John's Soup Kitchen sits 4 blocks from the studio.
            Sacred Heart Cathedral 6 blocks. The Passaic River 12 blocks. Specificity is
            the gospel — abstraction is the enemy.
          `
          )}

          ${divider('licensing summary')}
          ${cards([
            {
              title: 'Listening · personal use',
              meta: 'free',
              body: 'Stream, download, share, add to your personal playlists. Always free.'
            },
            {
              title: 'Sync · film, TV, web',
              meta: 'license required',
              body: 'Email brian@megabyte.space with project details + duration. Most non-commercial uses approved within 48 hours, free of charge.'
            },
            {
              title: 'Sampling · for your own track',
              meta: 'usually yes',
              body: 'Email with the sample + your track. Almost always yes, no fee, just need attribution + a link.'
            },
            {
              title: 'Cover · live or recorded',
              meta: 'always yes',
              body: 'Just record + share. No paperwork needed. Tag @HeyMegabyte so I can hear it.'
            }
          ])}
        </article>
      `;
    }
  },

  // ═══ PRESS ════════════════════════════════════════════════════════════
  {
    slug: 'press',
    title: 'Press',
    eyebrow: 'for writers, curators, programmers',
    description: 'One-page everything-you-need. Bio + hi-res covers + EPK + booking.',
    ogImage: '/og/og-press.jpg',
    metaTitle: 'Press — bios, covers, brand assets, booking',
    metaDescription:
      '50-word + 150-word bios. Hi-res cover art (6 albums). Headshot. Brand voice. Booking + licensing. Interview answers. Embed snippets. Everything writers and curators need.',
    jsonLdType: 'AboutPage',
    render: () => {
      const covers = ALBUMS.map(
        a => `
        <a class="contentpage__cover" href="${esc(a.cover)}" target="_blank" rel="noopener" title="Open ${esc(a.name)} cover full-res">
          <img src="${esc(a.cover)}" alt="${esc(a.name)} cover art" loading="lazy" />
          <span>${esc(a.name)}</span>
        </a>
      `
      ).join('');
      return `
        <article class="contentpage__article">
          ${divider('one-line')}
          <p class="contentpage__lead">
            bZ — hustle-gospel. Newark, NJ. Christian-gangster ethic. Hard but holy.
            ${TRACKS.length} tracks across ${ALBUMS.length} albums.
          </p>

          ${divider('quick facts')}
          <ul class="contentpage__stack">
            <li><strong>Artist</strong>bZ (Brian Zalewski)</li>
            <li><strong>Based</strong>Newark, NJ</li>
            <li><strong>Founded</strong>2025 · personal studio · no label</li>
            <li><strong>Catalog</strong>${ALBUMS.length} albums · ${TRACKS.length} tracks</li>
            <li><strong>Genre</strong>hustle gospel · christian hip-hop · electronic worship</li>
            <li><strong>Style</strong>chrome trap · griot folk · cinematic worship · boom bap</li>
            <li><strong>Tools</strong>Suno + Whisper + Web Audio API</li>
          </ul>

          ${divider('bio · 50 words')}
          <p>
            bZ is Brian Zalewski, a Newark-based solo artist building hustle-gospel music
            at the intersection of street-real honesty and Christian devotional traditions.
            Lyrics handwritten and refined with Suno. Audio production, visualizer engineering,
            and distribution ship from a one-person operation.
          </p>

          ${divider('bio · 150 words')}
          <p>
            bZ (Brian Zalewski) is a Newark-based solo artist building hustle-gospel music
            at the intersection of Brooklyn street-real honesty and Christian devotional
            traditions. Six albums to date span Panda Desiiignare, The Appeal, Halo, Wormhole
            Tape, Mercy Drop, and St. John's Canon — over fifty tracks total. Lyrics are
            handwritten and refined with Suno's generative models, then word-aligned with
            OpenAI Whisper for live karaoke playback. Every line of the playback site,
            visualizers, and AI DJ chat ships from a one-person operation. Day job:
            founder of Megabyte Labs, an open-source studio with hundreds of public
            projects and millions of downloads. Editorial rule set: zero drug references,
            reverence around family names, service-of-poor-and-needy as the throughline.
          </p>

          ${divider('selected lyric quotes')}
          ${pullquote(`Mama called us baby sharks in the dark`, 'Mama Called Us — The Appeal')}
          ${pullquote(`Win through your actions, never through argument`, 'Eisenhower Matrix — Wormhole Tape')}
          ${pullquote(`Chef Lu in the kitchen, fire in the pot, brand new child of God`, 'Chef Lu Stew — Panda Desiiignare')}

          ${divider('per-track press kits')}
          <p style="color: var(--ink-mute); font-size: 0.86rem;">
            Every track ships a dedicated one-pager — bio, hi-res cover, streaming links,
            lyric excerpt, sync availability, contact. Send a journalist or curator one URL.
          </p>
          <ul class="contentpage__press-list">
            ${ALBUMS.map(a => {
              const tracks = a.trackIds.map(id => TRACKS.find(t => t.id === id)).filter(Boolean);
              if (!tracks.length) return '';
              return `<li>
                <h4>${esc(a.name)}</h4>
                <div class="contentpage__press-grid">
                  ${tracks
                    .map(
                      t => `<a class="contentpage__press-chip" href="/press/${esc(t!.id)}">
                    <span>${esc(t!.title)}</span>
                    <svg viewBox="0 0 24 24" width="11" height="11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>
                  </a>`
                    )
                    .join('')}
                </div>
              </li>`;
            }).join('')}
          </ul>

          ${divider('hi-res cover art')}
          <p style="color: var(--ink-mute); font-size: 0.86rem;">Click any cover to open the full-res original — all are © Brian Zalewski / Megabyte Labs.</p>
          <div class="contentpage__covers">${covers}</div>

          ${divider('artist photo')}
          <figure class="contentpage__hero" style="margin: 4px 0 20px;">
            <img src="/art/brian-zalewski.png" alt="Brian Zalewski headshot" width="200" height="200" loading="lazy" />
            <figcaption>
              <a href="/art/brian-zalewski.png" target="_blank" rel="noopener">Download full-res ↗</a>
            </figcaption>
          </figure>

          ${divider('brand voice')}
          <ul>
            <li>Sharp · punchy · irreverent</li>
            <li>Christian-gangster ethic — hard but holy</li>
            <li>Action-verb CTAs · zero hype · Flesch ≥ 60</li>
            <li>Robert Greene + Psalms + Newark slang same shelf</li>
          </ul>

          ${divider('booking + licensing')}
          ${contactCard(
            [
              { kind: 'booking', label: 'Booking', hint: 'shows · licensing', href: BOOKING },
              { kind: 'press', label: 'Press', hint: 'interviews · EPK', href: PRESS },
              { kind: 'call', label: 'Call', hint: 'time-sensitive', href: TEL }
            ],
            'Reply within 48h · NDA on request · phone for time-sensitive press'
          )}

          ${divider('also for tech press')}
          <p>
            The site itself is the story: vanilla TypeScript SPA, Cloudflare Workers edge,
            Workers AI (Llama 3.3) for the in-app DJ chat, Web Audio API for the visualizer
            engine, Whisper-aligned karaoke. One-person stack proves that the AI music wave
            can be fully self-hosted. Happy to chat about the engineering — same email.
          </p>

          ${figure('/art/pages/press-magazine.png', 'Magazine spread mockup on a dark wooden table', 'This page is the press kit — bios, hi-res art, streaming + sync links, per-track one-sheets below.')}

          <p class="press-kit-cta">
            <a href="mailto:hey@megabyte.space?subject=bZ%20press%20kit%20request&amp;body=Hi%20bZ%20%E2%80%94%20I%27d%20like%20the%20full%20press%20kit%20(hi-res%20assets%20%2B%20one-sheet)%20for%20a%20feature." rel="noopener">Request the full press kit (hi-res assets + one-sheet) →</a>
          </p>

          ${divider('most-asked interview questions')}
          <details>
            <summary>Why did you start making music with AI?</summary>
            <p>
              Because the music in my head finally had a stack that could render it. I've journaled
              for 25 years but never picked up an instrument seriously. Suno collapsed the
              instrument-skill barrier to zero, which left only the question I actually cared about:
              what do you have to say?
            </p>
          </details>
          <details>
            <summary>What makes "hustle gospel" different from "Christian hip-hop"?</summary>
            <p>
              Christian hip-hop usually has an apologetic posture — "we're Christians who happen
              to rap." Hustle gospel inverts: the gospel IS the hustle. Both directions point the
              same place. Less defensive, more aggressive.
            </p>
          </details>
          <details>
            <summary>How much of the lyrics are human-written?</summary>
            <p>
              100% of shipped lyrics. Suno renders the take; the human decides what ships. If
              the model improvises a line that lands, it gets written down + re-prompted as a
              deliberate edit, not accepted as the model's own creation.
            </p>
          </details>
          <details>
            <summary>What's your relationship to St. John's Soup Kitchen?</summary>
            <p>
              Volunteer + named album tribute. The St. John's Canon album is a literal soup-kitchen
              liturgy. A portion of every support tier routes back to njsk.org.
            </p>
          </details>
          <details>
            <summary>Is this a label-funded project?</summary>
            <p>
              No. Solo studio, no label deal, no investors, no advance. The day job (Megabyte Labs
              consulting) funds the music. Every dollar of listener support extends the runway.
            </p>
          </details>

          ${divider('embed the player on your site')}
          <p>Here's exactly what your readers will see — a live, playable preview:</p>
          <div class="contentpage__embed-preview">
            <iframe src="/embed/desiiignare/chef-lu-stew" title="bZ embeddable player preview — Chef Lu Stew"
              loading="lazy" width="480" height="220" frameborder="0"
              allow="autoplay; encrypted-media; clipboard-write"></iframe>
          </div>
          <p>Three lines of HTML — works on any site, no framework required:</p>
          <pre class="contentpage__code"><code>&lt;script src="https://bz.rocks/embed.js" defer&gt;&lt;/script&gt;
&lt;bzmusic-player track="chef-lu-stew"&gt;&lt;/bzmusic-player&gt;</code></pre>
          <p>Or iframe directly (works in Substack, Notion, WordPress):</p>
          <pre class="contentpage__code"><code>&lt;iframe src="https://bz.rocks/embed/desiiignare/chef-lu-stew"
        width="480" height="220" frameborder="0"
        allow="autoplay; encrypted-media"&gt;&lt;/iframe&gt;</code></pre>

          ${divider('logo + brand assets')}
          ${cards([
            {
              title: 'bz-icon.png',
              meta: 'transparent · graffiti glyph',
              body: '<a href="/art/bz-icon.png" target="_blank" rel="noopener">Download ↗</a> · use for header/wordmark applications'
            },
            {
              title: 'bz-app-icon.png',
              meta: '1024×1024 · halo + dark bg',
              body: '<a href="/art/bz-app-icon.png" target="_blank" rel="noopener">Download ↗</a> · use for app icon / square contexts'
            },
            {
              title: 'brian-zalewski.png',
              meta: '400×400 headshot',
              body: '<a href="/art/brian-zalewski.png" target="_blank" rel="noopener">Download ↗</a> · use for bylines + author pages'
            }
          ])}
        </article>
      `;
    }
  },

  // ═══ MERCH ════════════════════════════════════════════════════════════
  {
    slug: 'merch',
    title: 'Merch',
    eyebrow: 'free satan · it’s animal abuse',
    description: 'The full FREE SATAN apparel suite. Hoodies, tees, tanks, more.',
    ogImage: '/merch/mockups/tee-1717-pepper.png',
    metaTitle: 'Merch — bZ · FREE SATAN apparel suite',
    metaDescription:
      'The full FREE SATAN — It’s Animal Abuse apparel suite. Comfort Colors heavyweight tees, hoodies, long-sleeves, tanks. DTG print, ships worldwide via Printful.',
    jsonLdType: 'WebPage',
    render: () => `
      <article class="contentpage__article merch-page">
       <div class="merch-main">

        <div class="merch-hero">
          <div class="merch-hero__art">
            <picture>
              <source srcset="/merch/design-free-satan-1000.webp" type="image/webp" />
              <img src="/merch/design-free-satan-1000.jpg" width="1000" height="1309" alt="FREE SATAN — It’s Animal Abuse · cream graffiti headline, caged red devil, banner subtitle" loading="eager" decoding="async" fetchpriority="high" />
            </picture>
          </div>
          <div class="merch-hero__copy">
            <p class="merch-hero__eyebrow">the design</p>
            <h3 class="merch-hero__head">FREE SATAN<br/><span>it’s Animal Abuse</span></h3>
            <p class="merch-hero__blurb">
              Cream graffiti headline drop-shadowed in red. Caged devil in iron bars,
              padlocked from the outside. Banner subtitle in italic script.
              Reads punk on first scan; orthodox theology on the second
              (Christ harrowed hell — 1 Peter 3:18-20). The shirt invites the
              conversation; the conversation is the gospel.
            </p>
            <ul class="merch-hero__stats">
              <li><strong>${merchSuite.items.filter((i: any) => i.mockup).length}</strong><span>products</span></li>
              <li><strong>XS-3XL</strong><span>sizes</span></li>
              <li><strong>DTG</strong><span>print method</span></li>
              <li><strong>5-7d</strong><span>ships in</span></li>
            </ul>
          </div>
        </div>

        <h3 class="contentpage__divider" id="merch-suite"><span>the suite</span></h3>
        <div class="merch-grid">
          ${merchSuite.items
            .filter((i: any) => i.mockup)
            .map(
              (item: any, idx: number) => `
            <a class="merch-card" href="${esc(item.storefrontUrl)}" target="_blank" rel="noopener noreferrer" data-idx="${idx}">
              ${idx === 0 ? '<span class="merch-card__badge">PRIMARY</span>' : ''}
              ${item.productId ? '<span class="merch-card__badge merch-card__badge--live">LIVE</span>' : ''}
              <div class="merch-card__art"${item.backgroundHex ? ` style="background:${esc(item.backgroundHex)}"` : ''}>
                <img src="${esc(item.mockup)}" alt="${esc(item.title)} mockup on ${esc(item.blank)} in ${esc(item.color)}" loading="lazy" decoding="async" />
              </div>
              <div class="merch-card__body">
                <h4 class="merch-card__title">${esc(item.title)}</h4>
                <p class="merch-card__meta">${esc(item.blank)} · ${esc(item.color)}${item.variantCount ? ` · ${item.variantCount} sizes` : ''}</p>
                <p class="merch-card__blurb">${esc(item.blurb)}</p>
                <div class="merch-card__cta">
                  <span class="merch-card__price">$${item.price}</span>
                  <span class="merch-card__buy">View ↗</span>
                </div>
              </div>
            </a>
          `
            )
            .join('')}
        </div>

        <p style="text-align:center; color:var(--ink-mute); font-size:0.85rem; margin-top:18px;">
          Pick a size · tap <strong>Add</strong> · checkout right here. Payments by Stripe ·
          fulfillment by Printful (5-7 day US ship). Prefer the storefront?
          <a href="https://bz-music.printful.me" target="_blank" rel="noopener noreferrer">bz-music.printful.me ↗</a>.
        </p>

        <h3 class="contentpage__divider" id="merch-meaning"><span>what it means</span></h3>
        <p>
          “FREE SATAN” on the headline + “it’s Animal Abuse” on the banner
          stages the joke that frames the gospel. Christ descended into hell and emancipated the
          captives (1 Peter 3:18-20, Apostles’ Creed). The shirt invites the conversation.
          If you don’t want to have that conversation, this isn’t the shirt.
        </p>

        <h3 class="contentpage__divider" id="merch-blanks"><span>the blanks</span></h3>
        <ul>
          <li><strong>Comfort Colors 1717</strong> — 6.1oz garment-dyed heavyweight tee, ring-spun cotton</li>
          <li><strong>Comfort Colors 6014</strong> — garment-dyed heavyweight long-sleeve</li>
          <li><strong>Comfort Colors 1567</strong> — garment-dyed pullover hoodie</li>
          <li><strong>Comfort Colors 1566</strong> — garment-dyed crewneck sweatshirt</li>
          <li><strong>Comfort Colors 9360</strong> — garment-dyed tank</li>
          <li><strong>Comfort Colors 6030</strong> — heavyweight pocket tee</li>
          <li><strong>Comfort Colors 1469</strong> — garment-dyed fleece sweatpants</li>
          <li><strong>All-Over Print Cotton Tote</strong> — heavy cotton, sublimated full surface</li>
        </ul>
        <p style="color:var(--ink-mute); font-size:0.85rem;">
          Print method: DTG (direct-to-garment) for cotton blanks, sublimation for the tote.
          No peeling, washes-in instead of washes-out, ships in 5–7 business days from
          Printful US fulfillment centers.
        </p>

        <h3 class="contentpage__divider" id="merch-integration"><span>the integration</span></h3>
        <p>
          End-to-end: <strong>add to cart on this page → Stripe Checkout →
          Printful order auto-created on payment</strong>. The cart lives in
          your browser (localStorage), the checkout session lives on Stripe,
          the order ships from Printful. No clicks bounce off-site until you
          intentionally redirect to pay.
        </p>
        <p>
          Catalog is API-driven too:
          <code>node scripts/printful-create-products.mjs</code> deletes any
          existing FREE SATAN products, re-creates them with the design at
          <a href="/merch/design-free-satan.png">/merch/design-free-satan.png</a>,
          pulls real Printful mockups via <code>POST /v2/mockup-tasks</code>,
          and writes the manifest at <a href="/merch/suite.json">/merch/suite.json</a>.
          New design? Re-run the script; the whole catalog refreshes in ~3 minutes.
        </p>

        <h3 class="contentpage__divider" id="merch-money"><span>where the money goes</span></h3>
        <p>
          100% of profit splits two ways: <strong>60% studio operating costs</strong>
          (Cloudflare, Suno, OpenAI, mastering, distribution) and
          <strong>40% St. John’s Soup Kitchen of Newark</strong>. Studio
          financials and contribution receipts published on
          <a href="/about" data-content-page="about">/about</a>.
        </p>

        ${divider('credits')}
        <p>
          Design © Brian Zalewski / Megabyte Labs · Printful fulfillment ·
          mockups composited from Printful catalog photography · storefront at
          <a href="https://bz-music.printful.me" target="_blank" rel="noopener noreferrer">bz-music.printful.me</a>.
        </p>
       </div>
      </article>
    `
  },

  // ═══ PRIVACY ══════════════════════════════════════════════════════════
  {
    slug: 'privacy',
    title: 'Privacy',
    eyebrow: 'what we collect (barely anything)',
    description:
      'bz.rocks is stateless. No accounts, no ad trackers. Plays are anonymous counts; email is opt-in only.',
    metaTitle: 'Privacy — bz.rocks',
    metaDescription:
      'How bz.rocks handles data: anonymous play/share counts, opt-in newsletter, Stripe checkout, privacy-aware analytics. No accounts, no ad trackers, no sale of data.',
    jsonLdType: 'WebPage',
    render: () => `
      <article class="contentpage__article">
        <p class="contentpage__lead">
          This site is intentionally stateless. There are no user accounts, no ad
          trackers, and nothing about you is sold or shared. Here's the whole picture.
        </p>

        ${divider("what's stored")}
        <ul>
          <li><strong>Anonymous counts</strong> — total plays + shares per track, kept as numbers in Cloudflare KV. Not tied to you.</li>
          <li><strong>Your browser only</strong> — playback prefs, volume, the merch cart, and recently-played live in <code>localStorage</code> on your device. Clear them anytime via your browser.</li>
          <li><strong>Newsletter</strong> — only if you opt in: your email, stored in self-hosted Listmonk with double opt-in. One email per drop, unsubscribe in one click.</li>
          <li><strong>Checkout</strong> — merch payments are handled entirely by Stripe; we never see or store card details. Fulfillment data goes to Printful to ship your order.</li>
          <li><strong>Push</strong> — if you enable notifications, an anonymous push endpoint is stored so we can alert you to new drops. Revoke in browser settings.</li>
        </ul>

        ${divider('analytics')}
        <p>
          Product analytics run through PostHog in a privacy-aware, cookie-light mode
          (memory persistence) plus Cloudflare's edge tracing. We look at aggregate
          behavior — what gets played, what breaks — never individual identity.
        </p>

        ${divider('what we never do')}
        <ul>
          <li>No selling or renting of data — ever.</li>
          <li>No third-party ad networks or cross-site tracking pixels.</li>
          <li>No accounts, so no passwords to leak.</li>
        </ul>

        ${divider('your choices')}
        <p>
          Unsubscribe from any email via its one-click link. Delete local data by
          clearing site storage. Email <a href="mailto:brian@megabyte.space">brian@megabyte.space</a>
          for any data request — a real human answers within 48 hours.
        </p>

        ${divider('contact')}
        ${contactCard(
          [
            {
              kind: 'email',
              label: 'Privacy question',
              hint: 'data · delete',
              href: `${MAILTO}?subject=privacy`
            },
            { kind: 'call', label: 'Call', hint: '+1 469 694 3696', href: TEL }
          ],
          'Full story on the <a href="/about" data-content-page="about">About</a> page · a real human answers within 48 hours'
        )}
      </article>
    `
  },

  // ═══ TERMS ════════════════════════════════════════════════════════════
  {
    slug: 'terms',
    title: 'Terms',
    eyebrow: 'the short version',
    description:
      'Terms of use for bz.rocks — listen freely, music is © bZ, merch ships via Printful + Stripe, no warranties.',
    metaTitle: 'Terms of Service — bz.rocks',
    metaDescription:
      'Plain-English terms: stream freely for personal use, music + lyrics are © Brian Zalewski, merch via Stripe + Printful, licensing on request, no warranties.',
    jsonLdType: 'WebPage',
    render: () => `
      <article class="contentpage__article">
        <p class="contentpage__lead">
          Plain-English terms for using bz.rocks. By using the site you
          agree to these.
        </p>

        ${divider('listening')}
        <p>
          Stream everything here for free, for personal enjoyment. Don't re-host the
          audio, claim it as your own, or use it commercially (sync, sample, ads,
          performance) without a license — those are easy to get, just
          <a href="/about" data-content-page="about">ask</a>.
        </p>

        ${divider('ownership')}
        <p>
          All music, lyrics, artwork, and site code are © Brian Zalewski / Megabyte
          Labs unless noted. The website engine is open-source; the recordings are not
          public-domain. Scripture quotations are from public-domain translations.
        </p>

        ${divider('merch + payments')}
        <p>
          Apparel is printed and shipped by <a href="https://printful.com" target="_blank" rel="noopener">Printful</a>;
          payments run through <a href="https://stripe.com" target="_blank" rel="noopener">Stripe</a>. Prices, sizes,
          and availability can change. Returns + fulfillment timelines follow Printful's
          policy (typically 5-7 business days to ship in the US).
        </p>

        ${divider('no warranty')}
        <p>
          The site is provided "as is," without warranties. It's a one-person studio —
          things occasionally break and get fixed fast. We're not liable for indirect
          damages from using the site.
        </p>

        ${divider('contact')}
        ${contactCard(
          [
            { kind: 'booking', label: 'Licensing', hint: 'sync · sample', href: BOOKING },
            { kind: 'email', label: 'Takedown or terms', hint: 'legal', href: `${MAILTO}?subject=terms` }
          ],
          'Reply within 48 hours · NDAs signed on request'
        )}
      </article>
    `
  }
];

export const CONTENT_PAGE_BY_SLUG = new Map(CONTENT_PAGES.map(p => [p.slug, p]));
