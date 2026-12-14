# New Music Drop — status & continuation plan

Working doc for the Suno playlist → catalog → site → DistroKid pipeline.
Source playlist: **Contemporary Trap Mix** (`suno.com/playlist/60364901-1414-49e8-83cb-f2f274ddf515`, 50 songs).

## ✅ Done + LIVE (this pass)

- **Latest-album dedup.** `Wake Up, Alice` had 4 alt-mix doubles whose counterpart is NOT in the
  playlist → deleted (Rabbit Ward Mix, Rabbit Looking-Glass Mix, Above the Grays Nightfall, Last
  Call Late). Album 14 → 10 tracks. Removed from data.ts, lyrics-static, suno-meta, durations,
  tags, tracks.json, cast-meta + 4 orphan MP3s. Verified live: `/wake-up-alice` renders 10 rows.
- **Celestial-rename of stray duplicate copies** (outside the latest album, per the rule):
  `Mercy Tree (Gray Mix)` → **(Sirius Mix)**; `A Hundred Books, One Life (Longform Mix)` → **(Vega Mix)**.
  (`reckless-grace`'s Betelgeuse/Algenib/Polaris/Deneb mixes were already celestial — left as-is.)
- **Press release published + live** at `/blog/press-release-wake-up-alice` (SSR 200, correct meta;
  added to CONTENT_PAGES + CONTENT_PAGES_SEO + journal index + nav).
- **Build unblocked**: `validate-links` now allows `.css` (the pre-existing `/theme-tools.css` link
  was failing the build). Deployed worker `music-megabyte-space` (prod verified 200).

## ⛔ Brian-gated — needs your Suno credits + DistroKid submit

The Suno clip API (`studio-api.prod.suno.com/api/clip/<id>`) returns metadata + lyrics for free, but
`audio_url` is **`forbidden`** for these private/unpublished tracks — so the actual **MP3/WAV/stems
require the metered "Unlock & Download"** in your logged-in Suno session (~1 credit/song; the ⋯-row
menu also contains "Remove from Playlist"/"Move to Trash" — screenshot-verify every click).
DistroKid requires **lossless WAV/FLAC** (rejects MP3), so every upload below needs the WAVs.

### 1. New songs to download + integrate (12 — metadata/lyrics already captured)

Pre-fetched to **`data/new-songs-scaffold.json`** (title · style · duration · full lyrics). After you
download each song's WAV+MP3 (+stems/MP4), integration is mostly scripted from that scaffold.

| Title | Suno id | note |
|---|---|---|
| Ambrosia (take 1, melodic trap 201s) | `5410b2a4…` | dup-title → celestial-mix name on integrate |
| Ambrosia (take 2, electro-house 272s) | `7909e7e2…` | dup-title → celestial-mix name |
| Leave a Light Alight | `2e2e31f5…` | |
| More Ambrosia | `1420f143…` | Ambrosia family |
| Don't Go Stealing My Heart (take 1) | `9817cd19…` | dup-title → celestial-mix name |
| Don't Go Stealing My Heart (take 2) | `c77daa54…` | dup-title → celestial-mix name |
| A Little More | `c87fffea…` | |
| More | `ca80daa9…` | |
| Lost My Ticket | `4aeba0ac…` | |
| Voh-Rah Mor-Ah | `edffdc22…` | |
| Aelia Lumara | `cc2048ed…` | |
| Hold Fast to Dreams | `49749f1d…` | |

Integration steps (once audio is in `~/Downloads`): `node scripts/suno-asset-sync.mjs` →
convert WAV→`public/audio/<id>.mp3` → add `Track` entries (title/vibe/wisdom/lyrics from scaffold) +
`album` assignment → split into 14-song album(s) → `npm run gen:tags && node scripts/gen-durations.mjs`
→ `npm run build` → deploy. Celestial-name the duplicate-title takes (e.g. `Ambrosia (Rigel Mix)` /
`(Antares Mix)`; `Don't Go Stealing My Heart (Arcturus Mix)` / `(Capella Mix)`).

### 2. DistroKid — 3 albums missing (need WAVs)

`distrokid.com/mymusic` already has 12 releases. **Missing (not distributed):**
**Wake Up, Alice** (10 tracks), **The Pause** (14), **Little Lanterns** (14). Upload each with the
WAVs (download them from Suno the same way). The DistroKid uploader is audio-first — fill title /
artist `bZ` / genre / release date / cover (`public/art/cover-<album>.jpg`) / per-track titles +
songwriter, then **leave the final "I'm finished"/distribute button for you** (it's the paid/public
submit). Album track orders are in `src/data.ts` `ALBUMS[].trackIds`.

## Marketing ideas (non-spam) — status

Already on-site: AI share-caption per track (`/api/sharecopy`), OG cards per album/post, embeddable
player (`/embed/*`), newsletter (`/api/subscribe` → Listmonk), `llms.txt`, per-track press one-pagers
(`/press/<track>`), the new press release. Recommended next (cheap, owned): DistroKid HyperFollow
pre-save link on each album header (`AlbumLinks.preSave` field already exists), a Spotify "Canvas"
loop from each album's visualizer frame, and a `/blog` RSS item per release for syndication.
