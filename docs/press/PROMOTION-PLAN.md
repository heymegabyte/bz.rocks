# bZ release promotion playbook — A Million Overnight + Ambrosia

The 15+ best promotion ideas per album, and what was DONE. Applies equally to both Dec-2026 drops
(`/million-overnight`, `/ambrosia`). Standard is codified in agent-skills `album-release-press-and-promo`.

Legend: ✅ built/updated this turn · ▣ pre-existing site infra, verified it covers the new albums ·
⏸ staged (copy committed, external send is approval-gated — not auto-posted).

## On-site (shipped autonomously)

1. ✅ **3000-word+ press release** per album — grounded track-by-track (`/blog/a-million-overnight-release`, `/blog/ambrosia-release`).
2. ✅ **NewsArticle JSON-LD** (SSR, crawlable) on each press post — Google-News / rich-results + GEO eligibility.
3. ▣ **MusicAlbum + MusicRecording + BreadcrumbList JSON-LD** on each album page (`track-meta.ts` albumJsonLd) — verified covering both.
4. ✅ **Dual-registration + soft-404-safe routes** — content-page + SSR SEO entry for each post (links:validate green).
5. ✅ **`/press` hub cross-link** — new "album press releases" section lists all three releases (one URL for journalists).
6. ✅ **Sibling cross-linking** — each press post links the other new drop + album + feed (interconnectedness).
7. ▣ **RSS feed** (`/feed.xml`) — newest album first; both drops syndicated automatically from catalog data.
8. ▣ **llms.txt** — built from ALBUMS, both albums present (GEO: AI engines cite the drops).
9. ▣ **sitemap.xml** — regenerated in prebuild; album + blog routes included with lastmod.
10. ▣ **Blog-index "new release" cards** — newest-first cards for both albums on `/blog`.
11. ▣ **OG / Twitter `summary_large_image` cards** — `cover-million-overnight.jpg`, `cover-ambrosia.jpg` wired as ogImage on album + press pages.
12. ▣ **AI share-caption endpoint** (`/api/sharecopy?album=`) — live per-album + per-track concrete captions.
13. ▣ **Per-track press one-pagers** (`/press/<trackId>`) — every track on both albums ships its own kit.
14. ✅ **Pull-quote share cards** — each press post surfaces real lyric/scripture pull-quotes (screenshot-ready shareables).
15. ▣ **AI liner / meaning / wisdom-how** per track (`/api/liner`, `/api/meaning`, `/api/wisdom`) — grounded "story behind" + "what it's saying" for every new track.
16. ✅ **In-repo generator** (`scripts/gen-album-press-release.mjs`) — future releases auto-scaffold their press release from real data.

## Staged (copy committed; send is approval-gated — real mass outreach)

17. ⏸ **Social copy packs** — X short + per-track thread + IG/FB caption + alt text, per album (`docs/press/<album>/social.md`). Post from the artist's own accounts.
18. ⏸ **Newsletter / Listmonk campaign drafts** — subject A/B + preheader + HTML-ready body, per album (`docs/press/<album>/newsletter.md`). Send via Listmonk when authorized.

## "Listen on" direct links — honest status

- Both albums were just submitted to DistroKid (2026-12-14); direct Spotify/Apple URLs don't resolve yet, so the album "Listen on" rows correctly show search chips (never a fabricated link). Run `scripts/resolve-album-links.ts` once distribution is live, then add verified URLs to `DIRECT_ALBUM_LINKS`.

## Next (when authorized)

- Flip ⏸ items live: post the social threads, send the Listmonk campaign.
- Resolve + add verified streaming links once DistroKid distribution propagates.
