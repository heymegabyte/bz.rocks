#!/usr/bin/env node
// Add the "A Million Overnight" release page: content-pages.ts entry + blog-index
// card + track-meta.ts CONTENT_PAGES_SEO (dual registration per the worker soft-404 rule).
import { readFileSync, writeFileSync } from 'node:fs';

const cpPath = 'src/content-pages.ts';
const tmPath = 'src/track-meta.ts';
let cp = readFileSync(cpPath, 'utf8');
let tm = readFileSync(tmPath, 'utf8');

if (cp.includes("blog/a-million-overnight-release")) { console.error('ABORT: already added'); process.exit(1); }

// 1) blog-index journal-card (newest first — before the Ambrosia card)
const cardAnchor = `          <a class="journal-card" href="/blog/ambrosia-release" data-content-page="blog/ambrosia-release">`;
const newCard = `          <a class="journal-card" href="/blog/a-million-overnight-release" data-content-page="blog/a-million-overnight-release">
            <img src="/art/cover-million-overnight.jpg" alt="A Million Overnight album artwork — a lone pianist beneath a cosmos of cyan stars and a staircase of light" loading="eager" decoding="async" />
            <span class="journal-card__copy"><small>New release</small><strong>A Million Overnight — Fourteen Anthems for the Overnight That Took Years</strong><span>The overnight-success gospel, told honest: wake-up house, strategy rap, and cinematic gospel-trap across fourteen songs.</span></span>
          </a>
`;
if (cp.split(cardAnchor).length - 1 !== 1) { console.error('ABORT: card anchor not unique'); process.exit(1); }
cp = cp.replace(cardAnchor, newCard + cardAnchor);

// 2) CONTENT_PAGES entry (before the Ambrosia release entry)
const entryAnchor = `  {\n    slug: 'blog/ambrosia-release',`;
const newEntry = `  {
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
    render: () => \`
      <article class="contentpage__article journal-article">
        \${figure('/art/cover-million-overnight.jpg', 'A Million Overnight album artwork — a lone pianist in the blue hour beneath a cosmos of cyan stars and a staircase of light', 'A Million Overnight: the staircase of light was always there — it just took years of quiet work to see it.')}
        <p class="contentpage__lead">FOR IMMEDIATE RELEASE. Newark artist <strong>bZ</strong> releases <em>A Million Overnight</em> — fourteen anthems for the overnight that took years. It is the hustle-gospel told honest: the mirror the greats hand you when you ask for a million by morning, and the long, quiet staircase you climb instead.</p>
        \${pullquote('A million overnight, a lifetime getting right.', 'A Million Overnight')}
        <p>The record opens the way mornings do — <strong>“Wake Up, Wake Up”</strong> and <strong>“A Million Overnight”</strong> trade buoyant house for an intimate piano confession about ambition meeting a mirror. From there it plays the long game: <strong>“Checkmate”</strong> and <strong>“Demon Senate”</strong> turn strategy and spiritual warfare into cinematic gospel-trap, while <strong>“Point to Your Star”</strong> and <strong>“God Is Good”</strong> keep the compass pointed up.</p>
        \${divider('The temptations between')}
        <p>Grace here is never cheap. <strong>“Euphoria in Hell”</strong> and the Southern-gothic <strong>“Take the Fruit”</strong> sit in the pull of the easy thing; <strong>“Little by Little”</strong> answers with the discipline of the faithful-in-little. <strong>“The Beginning Happened Later”</strong> reframes every late start — the last will be first — before <strong>“Calm Mind, Open Heart,”</strong> <strong>“Bread Before a Broadcast,”</strong> and the transcendent closer <strong>“I Am the Tide”</strong> trade striving for surrender.</p>
        \${pullquote('Do the work, drop the pride, let the good take flight.', 'A Million Overnight')}
        <p>Like every bZ record, it was built one prompt at a time — hard but holy, zero drug talk, Christ-like hustle. <em>A Million Overnight</em> is streaming now at <a href="/million-overnight">bz.rocks/million-overnight</a>. Little by little, the beginning happened later.</p>
      </article>\`
  },
`;
if (cp.split(entryAnchor).length - 1 !== 1) { console.error('ABORT: entry anchor not unique'); process.exit(1); }
cp = cp.replace(entryAnchor, newEntry + entryAnchor);

// 3) track-meta.ts CONTENT_PAGES_SEO (before the Ambrosia SEO entry)
const seoAnchor = `  {\n    slug: 'blog/ambrosia-release',`;
const newSeo = `  {
    slug: 'blog/a-million-overnight-release',
    title: 'New Release — bZ: A Million Overnight (14-track hustle-gospel album)',
    description:
      'bZ drops A Million Overnight: 14 tracks of wake-up house, strategy rap, and cinematic gospel-trap about ascent, strategy, temptation, and surrender — “little by little, the beginning happened later.” Streaming at bz.rocks.',
    og: '/art/cover-million-overnight.jpg'
  },
`;
if (tm.split(seoAnchor).length - 1 !== 1) { console.error('ABORT: seo anchor not unique'); process.exit(1); }
tm = tm.replace(seoAnchor, newSeo + seoAnchor);

writeFileSync(cpPath, cp);
writeFileSync(tmPath, tm);
console.log('added release page: content-pages.ts (entry + card) + track-meta.ts (SEO)');
