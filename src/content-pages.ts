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
import { createApplicationNavigation } from '@theme-tools/shared-utils/application-navigation';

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
    eyebrow: 'press release · 12 min read',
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
        <p class="contentpage__lead"><strong>FOR IMMEDIATE RELEASE — Newark, New Jersey.</strong> bZ, the one-person hustle-gospel project of Newark artist Brian Zalewski, releases <em>A Million Overnight</em> — fourteen anthems for the overnight that took years. It is the hustle-gospel told honest: the mirror the greats hand you when you ask for a million by morning, and the long, quiet staircase you climb instead. The record is streaming now at <a href="/million-overnight">bz.rocks/million-overnight</a>.</p>
        ${pullquote('In a dream, I asked the greats for a million by morning. They handed me a mirror.', 'A Million Overnight')}

        ${divider('The one-line pitch')}
        <p>There is a lie at the center of every hustle feed: that success arrives overnight, fully formed, for the deserving few. <em>A Million Overnight</em> is a fourteen-song answer to that lie — not a bitter one, a grateful one. It is the sound of a man who asked for the shortcut, was handed a mirror instead, and spent years learning to love what the mirror showed him. Every track is a station on that climb: the first spark, the strategy, the spiritual warfare, the temptations that look like rest, and the surrender that finally feels like arrival.</p>
        <p>bZ calls the genre hustle-gospel, and the phrase is exact. These are ambition songs with a soul, worship songs with a work ethic. There is no drug talk, no glamorized despair, no cheap grace — just the Christian-gangster ethic the catalog has carried from the beginning: hard but holy. A listener looking for a victory lap will find instead a field guide for the long middle, the years nobody posts about, where the real work gets done.</p>

        ${divider('The sound — wake-up house to cinematic gospel-trap')}
        <p>Sonically the album is a sunrise. It opens in buoyant, pitched-up vocal house — the music of a 4:30 a.m. phone call telling you to get up — and moves through alternating-voice uptempo rap, euphoric piano-soul trap, haunting cathedral gospel, Southern-gothic tape-worn soul, analog-saturated sidechain grooves, and chill forest-folk, before resolving into fully orchestral, transcendent gospel-trap. The arrangement arc mirrors the lyric arc: the higher the stakes climb, the wider and more orchestral the room becomes.</p>
        <p>Every vocal is word-aligned to the playback, so the lyrics highlight in time on the site — karaoke in the now-playing panel, fullscreen for the whole room. The record is built to be <em>read</em> as closely as it is heard, because the words are the argument and the argument is the point.</p>

        ${divider('Side A — the spark and the strategy')}
        <p><strong>1. “Wake Up, Wake Up.”</strong> The album opens on buoyant pitched-up vocal house and a street empty at half past four — headlights falling across a door, a coat grabbed, the sun chased before it climbs. It is a resurrection song disguised as a morning ride, built on Ephesians 5:14: <em>“Wake up, sleeper, rise from the dead, and Christ will shine on you.”</em> The whole record is the day that follows this call.</p>
        <p><strong>2. “A Million Overnight.”</strong> The thesis, at an intimate piano in cinematic gospel-trap. A dreamer asks the greats for a million by morning; they hand him a mirror. He carves a staircase next to somebody else’s lift, too proud to take the gift — until the masters set that mirror in his money-hungry hands and refuse to lift him higher while his pride keeps dragging chains. The grounding is Zechariah 4:10: <em>“Do not despise these small beginnings.”</em></p>
        <p><strong>3. “Checkmate.”</strong> Alternating voices over uptempo rap, a mind that has kept the whole sky inside a frame — a web of clocks, a web of rules, a thousand reasons not to move. Then someone comes in with rain-soaked hair, laughs, and all the counting stops; the list gets left beside the clock. It is strategy humbled by grace, scored to Robert Greene’s Law 29 — <em>plan all the way to the end; the end determines the beginning</em> — and quietly undone by a love the plan didn’t account for.</p>
        <p><strong>4. “Demon Senate.”</strong> Cinematic orchestral gospel-trap at full urgency: a chamber of schemes voting against a single soul, met not with paranoia but with armor. The spine is Ephesians 6:11: <em>“Put on the full armor of God, so you can stand against the devil’s schemes.”</em> It is the record’s spiritual-warfare centerpiece — dread turned to standing-ground.</p>
        <p><strong>5. “Calling, Calling.”</strong> Wide, forest-jungle vocal house that stretches to the horizon. A call goes out across the distance — Matthew 22:14, <em>“Many are called, but few are chosen”</em> — and the song is the ache of hearing it and deciding to answer.</p>
        <p><strong>6. “Point to Your Star.”</strong> Euphoric piano-soul trap-EDM, the album’s pure lift. If “Demon Senate” is the fight, this is the compass — aim the whole life upward, follow the light that rose, after the magi in Matthew 2:2: <em>“We saw his star when it rose and have come to worship him.”</em></p>
        <p><strong>7. “God Is Good.”</strong> A haunting cathedral close to Side A — dark gospel-trap, reverb like stone, a single held conviction. Psalm 136:1: <em>“Give thanks to the Lord, for he is good; his love endures forever.”</em> The counting from “Checkmate” has become gratitude.</p>
        ${pullquote('You laughed, and all my counting stopped. I left the list beside the clock.', 'Checkmate')}

        ${divider('Side B — the temptations, the long game, and the tide')}
        <p><strong>8. “Euphoria in Hell.”</strong> Melodic male soul answered by a female vocal over gospel-trap — joy found in the lowest room, Psalm 23:4: <em>“Though I walk through the valley of the shadow of death, I will fear no evil.”</em> The point is not that the valley is pleasant; it is that you are not walking it alone.</p>
        <p><strong>9. “Take the Fruit.”</strong> Southern-gothic, tape-worn soul — and the album’s most honest room. Coffee burned to the bottom of the pot; a man named Ray says, <em>“I’ve been there too,”</em> and for one whole hour the narrator believes he’ll make it through, until a grin reduces him to his disease. The chorus chooses the way out of 1 Corinthians 10:13: <em>“I’ll take the fruit, I’ll leave the thorn, I’ll bless the hands that kept me warm.”</em> It is a recovery song with zero glamor and zero despair — only the stranger who stayed.</p>
        <p><strong>10. “Little by Little.”</strong> Analog-saturated, sidechained gospel-trap built on small rituals: clean water, sun on the face, a phone left on the table, a walk by the stream. Luke 16:10 — <em>“Whoever is faithful with little will be faithful with much”</em> — rendered as the daily discipline of giving yourself grace while loving someone else.</p>
        <p><strong>11. “The Beginning Happened Later.”</strong> Anthemic cinematic gospel-trap and the record’s cleverest reframe: a 1987 computer switches on in a room without a dawn, and the song asks who put the clock in charge. Matthew 20:16 — <em>“So the last will be first, and the first last”</em> — becomes a liberation for every late start: a beginning is where you’re standing when you call the distance home.</p>
        <p><strong>12. “Calm Mind, Open Heart.”</strong> Chill forest-folk tribal house, the exhale after the climb. It is wise-mind recovery set to Isaiah 26:3: <em>“You will keep in perfect peace those whose minds are steadfast.”</em></p>
        <p><strong>13. “Bread Before a Broadcast.”</strong> Dark D-minor, haunting gospel-trap — feed people before you perform for them. Matthew 5:16 (<em>“let your light shine before others, that they may see your good deeds”</em>) read as a rebuke to clout: substance precedes signal, always.</p>
        <p><strong>14. “I Am the Tide.”</strong> The closer, transcendent and fully orchestral. A voice older than the first dawn watches endings feed change — a thousand roads crossing through one hand, a thousand hands making one small flame — and admits that all it could never keep was all it wanted close. Psalm 42:7 — <em>“Deep calls to deep in the roar of your waterfalls”</em> — turns the whole striving record into surrender. The million was never the point. The tide was.</p>
        ${pullquote('A thousand roads crossed through one hand, a thousand hands made one small flame.', 'I Am the Tide')}

        ${divider('The thesis — an overnight that took years')}
        <p>Read top to bottom, <em>A Million Overnight</em> is a single sustained argument: the overnight success is real, and it is made of years. The spark in track one is true; so is the staircase in track two, the strategy in track three, the temptation in track nine, and the surrender in track fourteen. The record refuses to sell the shortcut and refuses to shame the dream — it holds both, the way a mentor does.</p>
        <p>That is the hustle-gospel throughline the catalog has carried from the first release: nobody belongs beneath the line, and nothing worth having arrives without the quiet middle. Ambition is not the enemy of faith here; pride is. Strategy is not the enemy of grace; the illusion that you built the staircase alone is.</p>

        ${highlight('The wisdom spine', 'Every track is anchored to a named source — thirteen scriptures from Ephesians, Zechariah, Psalms, Isaiah, Matthew, Luke, and 1 Corinthians, plus Robert Greene’s Law 29 on “Checkmate.” The citations are not decoration; they are the load-bearing beams. The site shows the exact line under each now-playing track, and an AI feature explains how the song lives it out — grounded only in the lyrics, never invented.')}

        ${divider('The title, explained')}
        <p>“A million overnight” is the phrase every striver secretly wants to be true — money, recognition, arrival, all of it by morning. The album takes the phrase at its word and then tells the truth underneath it: the overnight success is real, and it is assembled out of years nobody photographs. The title is not ironic and it is not bitter. It is the exact distance between the dream you ask for and the staircase you actually climb, and the record spends fourteen songs walking that distance honestly.</p>

        ${divider('What “hustle-gospel” means')}
        <p>Hustle-gospel is not motivational music with a cross stapled on. It is the conviction that ambition and faith are not opposites — that the discipline of building something can itself be a form of prayer, and that the danger was never the hustle but the pride that whispers you did it alone. <em>A Million Overnight</em> is the genre’s clearest statement yet: it honors the work without worshipping the self, and it keeps the struggling and the overlooked at the center rather than the trophy.</p>
        <p>That is why the record can hold a boardroom strategy anthem and a recovery-room confession on the same tracklist without flinching. The same ethic runs through both — do the work, drop the pride, bless the hands that helped — whether the locked door is a corner office or an old habit. The hustle is holy only when it stays humble.</p>

        ${divider('The themes')}
        <p><strong>Ambition versus pride.</strong> The album’s central distinction is not between wanting success and refusing it, but between wanting it humbly and wanting it alone. The dreamer of the title track is never punished for his ambition — he is handed a mirror and held there until he can carry the dream without his pride dragging chains behind it. The want is allowed; the arrogance is the thing that has to go.</p>
        <p><strong>Strategy versus grace.</strong> “Checkmate” builds an entire cathedral of plans — a web of clocks, a web of rules, a thousand reasons not to move — and then lets a single laugh dismantle it. The record respects strategy (it quotes Robert Greene without apology) but insists that grace is the thing the plan can never account for, and the better thing when it arrives.</p>
        <p><strong>Temptation versus discipline.</strong> Side B lives inside the pull of the easy thing — the glittering low of “Euphoria in Hell,” the Southern-gothic ache of “Take the Fruit” — and answers it not with white-knuckle willpower but with the faithful-in-little discipline of “Little by Little”: clean water, sun on the face, the same small promise to give yourself grace, kept one ordinary day at a time.</p>
        <p><strong>Striving versus surrender.</strong> The record’s final move is to stop gripping. “I Am the Tide” hands the whole striving project over to something larger and older, and discovers that what it could never keep was the only thing it actually wanted. The million was the question; the tide is the answer.</p>

        ${divider('The voices and the production')}
        <p>For a solo project, <em>A Million Overnight</em> is built like an ensemble. “Checkmate” alternates two voices so the strategy sounds like an argument the narrator is having with himself. “Euphoria in Hell” stacks a male lead, a female answer, and a children’s chant into a call-and-response that turns a dead-end street into a chorus — “Hell’s got front-row seats” — so the lowest room on the record is also its most communal. “God Is Good” opens whispered over a choir, counting money until the kingdom comes, then lets the choir swallow the whisper.</p>
        <p>The back half gets even more textured. “Bread Before a Broadcast” runs a male/female patois call-and-response thick with alliteration — “big banks buy the broken block, then bill us for the chain” — indicting poverty tourism in its own rhythm. “Calm Mind, Open Heart” strips all of that away to a single repeated mantra (“calm mind, open heart, steady hands”) until the words become breathing. The production is never decoration; each arrangement choice is the song’s argument said a second way.</p>

        ${divider('The arc, in one listen')}
        <p>Played front to back, <em>A Million Overnight</em> is a single day. It begins before dawn — headlights on an empty street, a coat grabbed, a resurrection disguised as a morning ride — and climbs through the full heat of ambition: the mirror, the strategy, the spiritual warfare of “Demon Senate,” the compass of “Point to Your Star,” the gratitude of “God Is Good.” By the midpoint the counting has become thanksgiving, and the album has earned the right to go somewhere harder.</p>
        <p>Side B is the long afternoon and the evening — the temptations that look like rest, the recovery that looks like weakness and turns out to be strength, the late start reframed as a head start, the mind finally quiet. The last three songs lower the lights: peace, then bread shared before any broadcast, then surrender. The record that opened chasing a million by morning ends by letting the tide carry it home. Nothing is lost; everything is re-aimed.</p>

        ${divider('Selected lyrics')}
        ${pullquote('Borrowed their foundations, built a room they never drew; wrote their names above the entrance when the first crowd wandered through.', 'A Million Overnight')}
        ${pullquote('Point to your star, point to where you are, point to your heart — that’s how you start.', 'Point to Your Star')}
        ${pullquote('Big grin, brimstone, bass in my bones — turning your tombstones to stepping-stones.', 'Euphoria in Hell')}
        ${pullquote('I’ll take the fruit, I’ll leave the thorn; I’ll bless the hands that kept me warm.', 'Take the Fruit')}
        ${pullquote('Mama made a meal from almost nothing once again. They came to film her empty fridge — who came to fix the drain?', 'Bread Before a Broadcast')}

        ${divider('For curators, programmers & sync')}
        <p>Every track is clean — no explicit content, zero drug references — and faith-forward without being preachy, which makes the record unusually easy to place. It fits worship and faith playlists, motivation and deep-focus sets, and film/TV or trailer sync around themes of ambition, perseverance, recovery, and late-blooming success. The arrangements move from buoyant vocal house to fully orchestral gospel-trap, so there is a cue for a cold-open, a training montage, a low point, and a triumphant return. Word-synced lyrics are available on the site for every song, and the catalog ships from a single rights-holder, which keeps licensing conversations short.</p>

        ${divider('Where it sits in the catalog')}
        <p><em>A Million Overnight</em> is the newest chapter in a ${ALBUMS.length}-album, ${TRACKS.length}-track hustle-gospel body of work — a single sustained argument, across years of releases, that nobody belongs beneath the line and nothing worth having skips the quiet middle. It drops alongside its sibling, <em>Ambrosia</em> (twelve cravings for the food of the gods): where <em>Ambrosia</em> asks what you are hungry for, <em>A Million Overnight</em> asks what you are willing to climb for — two halves of the same question about desire pointed the right way.</p>

        ${divider('Robert Greene, in a gospel record')}
        <p>The one citation on <em>A Million Overnight</em> that is not scripture is Robert Greene’s Law 29 — <em>plan all the way to the end; the end determines the beginning</em> — and it anchors “Checkmate.” A worship record quoting the author of <em>The 48 Laws of Power</em> looks like a contradiction until you hear what the song does with it. The record treats Greene exactly the way it treats the Psalms: as a named, load-bearing source worth taking seriously — and then, in the same song, it subordinates the strategy to grace. “Checkmate” builds its whole web of clocks and rules on Law 29 and then lets a single laugh dismantle it, leaving the list beside the clock.</p>
        <p>That is the hustle-gospel thesis in miniature: use every tool, worship none of them. Strategy is good; the illusion that your strategy is sovereign is the thing that has to break. The album refuses the false choice between the sharp operator and the faithful servant, and insists you can be both — ambitious and humble, strategic and surrendered — as long as you remember which one gets the throne.</p>

        ${divider('How it is made')}
        <p>Like every bZ record, <em>A Million Overnight</em> was built one prompt at a time, by one person, with no label. Lyrics are handwritten and refined in conversation, then staged with Suno’s generative models; vocals are word-aligned with OpenAI Whisper so the site’s karaoke and fullscreen lyrics follow every line even as you skip through a song; and the real-time visualizer is engineered on the Web Audio API. Taste stays human — selection, revision, and refusal are the creative acts — while the tools make the field of possibility larger. The finished songs do not sound like their prompts. They sound like they always needed to exist.</p>

        ${divider('From the artist')}
        <p>“I wanted a million by morning. What I got was fourteen songs and a lot of mornings,” says Brian Zalewski. “This record is the staircase — I just finally wrote names above the entrance, including some that aren’t mine. The win was never the million overnight. It was learning to show up little by little until the beginning happened later.”</p>

        ${divider('About bZ')}
        <p>bZ is Brian Zalewski, a Newark-based solo artist building hustle-gospel at the intersection of street-real honesty and Christian devotional tradition. The project writes, produces, designs, and distributes its own music — now spanning <strong>${ALBUMS.length} albums and ${TRACKS.length} tracks</strong> — alongside a cinematic listening site with a real-time visualizer, word-synced karaoke, and an AI DJ, all shipped from a single studio. Editorial rule set: zero drug references, reverence around family names, and service of the poor and needy as the throughline.</p>

        ${divider('Listen, press & booking')}
        <ul class="contentpage__stack">
          <li><strong>Listen</strong><a href="/million-overnight">A Million Overnight — 14 tracks →</a></li>
          <li><strong>Also new</strong><a href="/blog/ambrosia-release" data-content-page="blog/ambrosia-release">Ambrosia — Twelve Cravings for the Food of the Gods →</a></li>
          <li><strong>Press kit</strong><a href="/press" data-content-page="press">bz.rocks/press — bios, hi-res art, booking →</a></li>
          <li><strong>Syndication</strong><a href="/feed.xml">RSS feed — newest drops first →</a></li>
          <li><strong>More stories</strong><a href="/blog" data-content-page="blog">The bZ journal →</a></li>
        </ul>
        <p>Little by little, the beginning happened later. <em>A Million Overnight</em> is streaming now at <a href="/million-overnight">bz.rocks/million-overnight</a>.</p>
      </article>`
  },
  {
    slug: 'blog/ambrosia-release',
    title: 'Ambrosia — Twelve Cravings for the Food of the Gods',
    eyebrow: 'press release · 11 min read',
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
        <p class="contentpage__lead"><strong>FOR IMMEDIATE RELEASE — Newark, New Jersey.</strong> bZ, the one-person hustle-gospel project of Newark artist Brian Zalewski, releases <em>Ambrosia</em> — twelve cravings for the food of the gods. Nectar-trap, electro-house, dark folk, and gospel-trap meet at one table and end on Langston Hughes carried over a New Orleans beat. It is the newest chapter in a catalog that now spans <strong>${ALBUMS.length} albums and ${TRACKS.length} tracks</strong>, all written, produced, and shipped from one studio. The album is streaming now at <a href="/ambrosia">bz.rocks/ambrosia</a>.</p>
        ${pullquote('Hold fast to dreams, for if dreams die — life is a broken-winged bird that cannot fly.', 'Hold Fast to Dreams (after Langston Hughes)')}

        ${divider('The one-line pitch')}
        <p><em>Ambrosia</em> is an album about hunger that refuses to call hunger a sin. In Greek myth, ambrosia is the food of the gods — the thing mortals are not supposed to taste. bZ takes the opposite position across twelve tracks: the food of the gods was never kept from the ones who crave it hardest, and appetite, rightly aimed, is the compass that points you home. The record moves from raw craving to a guarded heart to an invocation of light, and lands on a benediction that treats the dream itself as sacred.</p>
        <p>It is the catalog’s hustle-gospel ethic in a more sensual key — street-real honesty inside a Christian devotional frame, mercy offered to the hungriest at the table. There is no drug talk and no cheap thrill; the cravings here are for connection, for light, for a heart worth guarding, and finally for a dream worth holding onto when the night gets long.</p>

        ${divider('The sound — nectar-trap to a New Orleans benediction')}
        <p>Ambrosia is the most eclectic feast in the catalog. It opens on midnight-silver nectar-trap, surges into 128-BPM electro-house on the <em>Rigel Mix</em>, spins through frantic dance-pop and orchestral hunger, then turns — cold-star lantern hymns, warm-tape heart-guard grooves, a sparse close-miked confession, an industrial rap-metal protest, two dark incantations, and a closing New Orleans gospel-trap meditation. Each genre is a different kind of craving, and the sequencing is the meal: the sugar rush first, the nourishment last.</p>
        <p>As across the whole site, every vocal is word-aligned to the playback so the lyrics highlight in time — karaoke in the now-playing panel and fullscreen for the room. Two tracks, <em>Voh-Rah Mor-Ah</em> and <em>Aelia Lumara</em>, are deliberate invented-language invocations; their syllables are meant to be felt as sound, and the site treats them as the chants they are.</p>

        ${divider('The cravings (1–5)')}
        <p><strong>1. “Ambrosia.”</strong> Midnight-silver nectar-trap and the album’s thesis in alliteration — moonlit magic making black blossoms bloom, tender touches that transform. It is pure appetite rendered beautiful, grounded in Psalm 34:8: <em>“Taste and see that the Lord is good.”</em> The craving and the blessing are, from the first bar, the same thing.</p>
        <p><strong>2. “Ambrosia (Rigel Mix).”</strong> The same hunger at 128 BPM — electro-house, lights up, floor moving. If the original is the taste, the Rigel Mix is the rush, scored to Matthew 4:4: <em>“Man shall not live by bread alone.”</em> Even the dancefloor is reaching for something more than bread.</p>
        <p><strong>3. “More Ambrosia.”</strong> A frantic dance-pop sugar rush — the craving accelerating past control. Matthew 6:11, <em>“Give us this day our daily bread,”</em> read against a want that never says when. It is the record staring down its own appetite.</p>
        <p><strong>4. “A Little More.”</strong> Cinematic gospel-trap that slows the rush to ask where it is pointed. Matthew 6:21 — <em>“Where your treasure is, there your heart will be also”</em> — turns the craving into a diagnosis: whatever you want “a little more” of is telling you where your heart already lives.</p>
        <p><strong>5. “More.”</strong> Orchestral electro-house and the album’s loneliest, most human moment. Blue light, a long night, the same three thoughts spinning too fast — then a name lights up the phone (“Hey, you still there?”), a voice with a little time, bad jokes traded until a laugh lands and the record plays. Ecclesiastes 1:8 — <em>“The eye never has enough of seeing”</em> — answered not with more stuff but with one person showing up.</p>
        ${pullquote('Same three thoughts spinning circles too fast — then your name lights up: “Hey, you still there?”', 'More')}

        ${divider('The turn toward the light (6–9)')}
        <p><strong>6. “Leave a Light Alight.”</strong> Cold-star orchestral lantern hymn — the first clear turn from craving to care. Matthew 5:16, <em>“Let your light shine before others,”</em> rendered as a lantern deliberately left burning for whoever is still out in the dark.</p>
        <p><strong>7. “Don’t Go Stealing My Heart.”</strong> A warm-tape heart-guard groove. It is a love song and a boundary at once, built on Proverbs 4:23: <em>“Above all else, guard your heart.”</em> The hunger that drove the first five tracks learns to protect what it loves.</p>
        <p><strong>8. “Don’t Go Stealing My Heart (Antares Mix).”</strong> The same song stripped to a sparse, close-miked confession — the voice right against the microphone, the arrangement pulled away. Proverbs 4:23 again, its second half: <em>“Everything you do flows from the heart.”</em> Same lyric, more vulnerable room.</p>
        <p><strong>9. “Lost My Ticket.”</strong> An industrial rap-metal protest — the record’s hardest edge. The locked-out ache of arriving and being turned away becomes a demand for fairness out of Amos 5:24: <em>“Let justice roll down like waters.”</em> Hunger here is for justice, and it does not whisper.</p>

        ${divider('The incantations and the benediction (10–12)')}
        <p><strong>10. “Voh-Rah Mor-Ah.”</strong> An incantatory dark post-punk chant in an invented tongue — syllables as spellwork. Its spine is John 1:1: <em>“In the beginning was the Word.”</em> The track is a meditation on language as a creative force, sung in a language made for the occasion.</p>
        <p><strong>11. “Aelia Lumara.”</strong> A restless 6/8 dark-folk invocation, another invented-language chant, this one reaching for Genesis 1:3: <em>“Let there be light.”</em> Where “Voh-Rah Mor-Ah” invokes the Word, “Aelia Lumara” invokes the light the Word called forth.</p>
        <p><strong>12. “Hold Fast to Dreams.”</strong> The closer — a New Orleans gospel-trap meditation that carries Langston Hughes’ <em>“Hold fast to dreams”</em> over a second-line beat, braided with lines in the spirit of John Donne (“No man is an island”) and Paul Laurence Dunbar (“We wear the mask that grins and lies”). Three public-domain poets at one table, scored to the hope that the dream is worth protecting to the very end. It is the food of the gods, finally named: not nectar, but a dream held fast.</p>
        ${pullquote('My moonlit magic makes black blossoms bloom. Nectar nourishes nameless night.', 'Ambrosia')}

        ${divider('The argument')}
        <p>Across twelve tracks, <em>Ambrosia</em> makes a single sustained argument: appetite is not the enemy — hunger is the thing that points you home. The record refuses the old lecture that desire is shameful and instead asks the better question — <em>what are you hungry for?</em> Aim the craving at connection, at light, at a guarded heart, at justice, at the Word, at a dream held fast, and the same hunger that could destroy you becomes the thing that saves you.</p>
        <p>That is the catalog’s throughline in a new flavor: the food of the gods was never fenced off from the ones who crave it hardest. Mercy is served to the hungriest at the table.</p>

        ${highlight('The wisdom spine', 'Every track is anchored to a named source — eleven scriptures spanning Genesis, Psalms, Proverbs, Ecclesiastes, Amos, Matthew, and John, and a closing benediction built on the public-domain poetry of Langston Hughes, John Donne, and Paul Laurence Dunbar. The citations are load-bearing, not decorative; the site shows the exact line under each now-playing track, and an AI feature explains how each song lives it out, grounded only in the lyrics.')}

        ${divider('The title, explained')}
        <p>In Greek myth, ambrosia is the food of the gods — the substance that confers immortality, and the one thing mortals are forbidden to taste. The album is named for it on purpose and then argues the opposite case. If the food of the gods is grace — light, connection, a guarded heart, a dream held fast — then it was never fenced off from the hungry; it was set out for them. <em>Ambrosia</em> takes the oldest symbol of forbidden desire and hands it back to the ones who crave it most.</p>

        ${divider('What hunger means here')}
        <p>Most records about appetite end in either indulgence or guilt. <em>Ambrosia</em> refuses both. It treats hunger as information — a compass needle, not a character flaw. The question the album keeps asking is not <em>how do I stop wanting?</em> but <em>what am I actually hungry for?</em> Aim the craving at the right object and the same force that could consume you becomes the thing that carries you home.</p>
        <p>That reframe is the whole record. The sugar rush of the opening tracks is real and it is allowed; it is simply not the destination. By the final third, the hunger has been pointed at light, at justice, at the Word, at a dream worth protecting — and what looked like appetite reveals itself as longing for grace all along.</p>

        ${divider('The themes')}
        <p><strong>Appetite as compass.</strong> From the first alliterative incantation, desire is rendered as beautiful rather than shameful. The record never scolds the craving; it follows it. Each track is the same hunger pointed somewhere new, and the sequencing is the argument: the thing you keep reaching for is telling you where your heart already lives.</p>
        <p><strong>The turn toward light.</strong> The album’s hinge is “Leave a Light Alight” — the exact moment craving becomes care, when the hunger stops wanting <em>for</em> itself and starts leaving a lantern burning <em>for</em> someone else. From there the record is a steady climb toward illumination, culminating in two invocations of the Word and the light it called forth.</p>
        <p><strong>The guarded heart and the demand for justice.</strong> Between the cravings and the invocations sit the record’s most human stretches — the tender boundary of “Don’t Go Stealing My Heart” and its stripped-down <em>Antares Mix</em>, and the hard-edged protest of “Lost My Ticket,” where hunger becomes a demand that the overlooked be treated fairly. Desire here learns to protect what it loves and to insist that justice roll down.</p>

        ${divider('The remixes, and why')}
        <p><em>Ambrosia</em> carries two alternate mixes, and both earn their place by changing the song’s meaning rather than just its tempo. The <em>Rigel Mix</em> takes the midnight-silver title track and launches it to 128-BPM electro-house — a private craving thrown onto a public dancefloor, the same hunger made communal and bright. The <em>Antares Mix</em> does the opposite to “Don’t Go Stealing My Heart”: it strips the warm-tape groove down to a sparse, close-miked confession, pulling the boundary so near the microphone that the guardrail sounds like an admission. Both mixes are named for stars — Rigel and Antares — keeping the catalog’s celestial naming intact, and together they prove a quiet thesis: a remix is worth a tracklist slot only when it tells you something the original could not.</p>

        ${divider('The voices and the production')}
        <p>The album’s production is its argument said a second way. The title track builds its spell out of relentless alliteration — “lunar lovers lend liquid light” — so the craving arrives as incantation before it arrives as meaning. The front half is bright and maximal, electro-house and dance-pop pushing the sugar as far as it will go; the hinge tracks pull back to warm tape and close-miked intimacy; and the final stretch moves through industrial grit, two invented-language chants, and a New Orleans second-line. The record is deliberately eclectic because appetite is eclectic — and the sequencing makes sure the dazzle comes first and the nourishment comes last, so the ear learns the same lesson the lyrics teach.</p>

        ${divider('On the two invocations')}
        <p>“Voh-Rah Mor-Ah” and “Aelia Lumara” are deliberate invented-language chants — the album’s strangest and most intentional pair. They are not nonsense; they are built as spellwork, syllables chosen to be felt before they are understood. The first invokes the Word (John 1:1, <em>“In the beginning was the Word”</em>); the second invokes the light that Word called into being (Genesis 1:3, <em>“Let there be light”</em>). Placing two wordless incantations just before a benediction made of three real poets is the point: the record reaches for language at the edge of language, then lands on the plainest, most human words it can find.</p>

        ${divider('The arc, in one listen')}
        <p>Played front to back, <em>Ambrosia</em> is a meal, and the sequencing is the courses. It opens with the sugar — nectar-trap, a 128-BPM remix, frantic dance-pop — pure craving at its most dazzling and least sustaining. Then it slows to ask where all that wanting is pointed, and the record begins to turn: a lantern left burning, a heart worth guarding, a demand that the locked-out be let in.</p>
        <p>The last third is the nourishment the sugar was only ever standing in for. Two invocations clear the palate — the Word, then the light — and the album closes on a New Orleans benediction that braids three poets into a single prayer: hold fast to dreams. The record that began as an appetite ends as a blessing, and the food of the gods turns out to have been grace the whole time.</p>

        ${divider('Selected lyrics')}
        ${pullquote('Lunar lovers lend liquid light. Nectar nourishes nameless night.', 'Ambrosia')}
        ${pullquote('A small, soft sound slips sideways through the gray — I let it land. We let the record play.', 'More')}
        ${pullquote('Calling through the ceiling where the cracks began to glow.', 'Leave a Light Alight')}
        ${pullquote('I play it cool, I play it smart — you say my name, I fall apart.', 'Don’t Go Stealing My Heart')}
        ${pullquote('No man is an island, entire of itself; for every atom belonging to me as good belongs to you.', 'Hold Fast to Dreams (after John Donne)')}
        ${pullquote('We wear the mask that grins and lies — it hides our cheeks and shades our eyes.', 'Hold Fast to Dreams (after Paul Laurence Dunbar)')}
        ${pullquote('Your voice comes through: “I’ve got a little time.” We trade bad jokes till your laugh meets mine.', 'More')}

        ${divider('For curators, programmers & sync')}
        <p>Every track is clean — no explicit content, zero drug references — and the palette is unusually wide, which makes <em>Ambrosia</em> easy to place across very different contexts. The front half (nectar-trap, electro-house, dance-pop) fits late-night, romance, and energy sets; the back half (lantern hymn, dark-folk invocation, New Orleans gospel-trap) fits reflective, spiritual, and cinematic placements. The two invented-language invocations work as atmospheric or ritual cues in film and games. Word-synced lyrics are available on the site for every song, and the catalog ships from a single rights-holder, which keeps licensing simple.</p>

        ${divider('Where it sits in the catalog')}
        <p><em>Ambrosia</em> is the newest chapter in a ${ALBUMS.length}-album, ${TRACKS.length}-track hustle-gospel body of work that keeps one throughline: mercy for the overlooked, and nobody beneath the line. It drops alongside its sibling, <em>A Million Overnight</em> (fourteen anthems for the overnight that took years): where <em>A Million Overnight</em> asks what you are willing to climb for, <em>Ambrosia</em> asks what you are hungry for — two halves of one question about desire aimed the right way.</p>

        ${divider('Three poets at one table')}
        <p>The closer, “Hold Fast to Dreams,” is the record’s thesis rendered as literature. Over a New Orleans second-line — the tradition where a funeral march becomes a celebration — it braids three public-domain poets into a single prayer. Langston Hughes supplies the title and the spine: <em>hold fast to dreams, for if dreams die, life is a broken-winged bird that cannot fly.</em> John Donne supplies the belonging: <em>no man is an island, entire of itself.</em> Paul Laurence Dunbar supplies the ache underneath it all: <em>we wear the mask that grins and lies.</em></p>
        <p>Read together, the three answer the album’s central hunger. What the record has been starving for across eleven previous tracks is finally named here — to keep the dream alive (Hughes), to belong to one another (Donne), and to be seen behind the mask (Dunbar). It is no accident that an album about forbidden appetite ends on three poets who wrote about longing, dignity, and perseverance. The food of the gods was never nectar. It was being fully known and still held fast. The second-line beat makes the point physical: grief walked into procession, hunger walked all the way home.</p>

        ${divider('The bottom line')}
        <p><em>Ambrosia</em> is a record that takes the oldest symbol of forbidden desire and gives it back to the hungry — twelve cravings that turn, one by one, from appetite into grace. It is eclectic by design and devotional at its core, clean enough for any playlist and deep enough to sit with. If you only have three minutes, start at the title track; if you have the full run, let it carry you from the sugar to the benediction. Either way, the invitation is the same: taste and see.</p>
        <p>It is also, quietly, an argument about how to live with wanting. The feeds tell you to kill desire or drown in it; this record tells you to aim it. Point your hunger at light, at the people who show up at half past four, at a dream worth holding when the night runs long, and the craving stops being the thing that eats you and becomes the thing that leads you home. That is the whole meal, and it is set out for anyone still hungry enough to reach.</p>

        ${divider('How it is made')}
        <p>Lyrics are handwritten and refined in conversation, then staged with Suno’s generative models; vocals are word-aligned with OpenAI Whisper so the site’s karaoke and fullscreen lyrics follow every line even as you skip through a song; and the real-time visualizer is engineered on the Web Audio API. Taste stays human — selection, revision, and refusal are the creative acts — while the tools make the field of possibility larger. The finished songs do not sound like their prompts; they sound like they always needed to exist.</p>

        ${divider('From the artist')}
        <p>“Everybody treats hunger like the problem,” says Brian Zalewski. “<em>Ambrosia</em> is me saying the opposite — the craving is the compass. Point it at the right things and it walks you home. I wanted the record to end on Langston Hughes because ‘hold fast to dreams’ is the most honest craving there is.”</p>

        ${divider('About bZ')}
        <p>bZ is Brian Zalewski, a Newark-based solo artist building hustle-gospel at the intersection of street-real honesty and Christian devotional tradition. The project writes, produces, designs, and distributes its own music — now spanning <strong>${ALBUMS.length} albums and ${TRACKS.length} tracks</strong> — alongside a cinematic listening site with a real-time visualizer, word-synced karaoke, and an AI DJ, all shipped from a single studio. Editorial rule set: zero drug references, reverence around family names, and service of the poor and needy as the throughline.</p>

        ${divider('Listen, press & booking')}
        <ul class="contentpage__stack">
          <li><strong>Listen</strong><a href="/ambrosia">Ambrosia — 12 tracks →</a></li>
          <li><strong>Also new</strong><a href="/blog/a-million-overnight-release" data-content-page="blog/a-million-overnight-release">A Million Overnight — Fourteen Anthems for the Overnight That Took Years →</a></li>
          <li><strong>Press kit</strong><a href="/press" data-content-page="press">bz.rocks/press — bios, hi-res art, booking →</a></li>
          <li><strong>Syndication</strong><a href="/feed.xml">RSS feed — newest drops first →</a></li>
          <li><strong>More stories</strong><a href="/blog" data-content-page="blog">The bZ journal →</a></li>
        </ul>
        <p>Hold fast to dreams. <em>Ambrosia</em> is streaming now at <a href="/ambrosia">bz.rocks/ambrosia</a>.</p>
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

          ${divider('album press releases')}
          <ul class="contentpage__stack">
            <li><strong>Dec 2026</strong><a href="/blog/a-million-overnight-release" data-content-page="blog/a-million-overnight-release">A Million Overnight — Fourteen Anthems for the Overnight That Took Years →</a></li>
            <li><strong>Dec 2026</strong><a href="/blog/ambrosia-release" data-content-page="blog/ambrosia-release">Ambrosia — Twelve Cravings for the Food of the Gods →</a></li>
            <li><strong>Oct 2026</strong><a href="/blog/press-release-wake-up-alice" data-content-page="blog/press-release-wake-up-alice">Wake Up, Alice — a wonderland-noir gospel record →</a></li>
          </ul>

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

export const MUSIC_NAVIGATION = createApplicationNavigation({
  public: CONTENT_PAGES.map(page => ({
    id: page.slug,
    label: page.title,
    href: `/${page.slug}`
  }))
});

export const CONTENT_PAGE_BY_SLUG = new Map(CONTENT_PAGES.map(p => [p.slug, p]));
