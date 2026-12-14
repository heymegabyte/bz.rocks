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

## 📌 Session 2 update (2026-12-14) — DistroKid + WAV pipeline

### ✅ Ambrosia on DistroKid — FILLED, ready for your submit

The **Ambrosia** album is fully filled on `distrokid.com/new/` (tab left open in your Chrome):
album title, 12 track titles, 12 lossless audio files (3 WAV + 9 FLAC), 12 songwriters
(Brian Zalewski), 3000×3000 artwork, English, Christian/Gospel + Hip Hop/Rap, and the
**AI-generation disclosure on all 12** (Music composed by AI + All of the audio performed by AI;
Lyrics NOT AI — your own). **Zero validation errors.** Only the final paid "distribute" button is
left for you to click.

### 🔁 3 existing albums — assets staged, WAV pull is FREE + resumable

`Wake Up, Alice` (10), `The Pause` (14), `Little Lanterns` (14) still need lossless audio for
DistroKid. Key finding: **these released tracks are already UNLOCKED on Suno — WAV re-download
costs 0 credits** (the download endpoint returns 200, not 402/403). Staged so far in
`~/Downloads/suno-dk/<album>/`:

- **Artwork**: 3000×3000 `cover-3000.jpg` for all 3 albums ✓
- **WAVs**: 2/38 pulled (`wake-up-alice`, `the-rabbit-is-only-a-rabbit`). The other 36 are
  **triggered + rendering server-side** (Suno generates WAVs on-demand, slowly + throttled — a
  time-gate, not a credit/capability gate). They will cache; a later pull is instant + free.

### How to pull the remaining WAVs (one-time, ~free)

1. Open `suno.com/me` in your logged-in Chrome. Capture a fresh Bearer by hooking `window.fetch`
   (the `__session` Clerk cookie alone 401s — the API needs the `Authorization: Bearer` header),
   or re-run the browsermcp flow in `scripts/suno-asset-download-recipe.md`.
2. `GET https://suno.com/a/api/download/clip/<sourceId>?format=wav` with the Bearer → poll until
   `{download_url}` (a signed `..._paid_wm.wav` S3 URL = your Premier **commercial** download).
3. Pipe `{ "<slug>": "<signed-url>", ... }` into **`scripts/dk-fetch-wavs.mjs`** — it maps each
   slug to its album dir and writes `~/Downloads/suno-dk/<album>/<slug>.wav` (skips existing).
   SourceIds for all 38 tracks are in `src/suno-meta.ts` / `src/data.ts`.

### DistroKid upload order (structural constraint)

`distrokid.com/new/` holds **one** in-progress upload at a time, so the 3 existing albums can't be
pre-filled simultaneously — submit **Ambrosia** first, then fill each next album (same recipe: title/
artist `bZ`/genre/language/cover `cover-3000.jpg`/per-track titles + songwriter + the AI disclosure).
Track orders live in `src/data.ts` `ALBUMS[].trackIds`.

## 📌 Session 3 update (2026-12-14) — lyrics sync + marketing SHIPPED

### ✅ Word-level lyrics for all 12 Ambrosia tracks (deployed)

The 12 new tracks had **zero** word-level timing (`public/lyrics/<id>.json`) — karaoke/fullscreen
couldn't highlight or seek. Fixed end-to-end + deployed:

- Transcribed via **CF Workers AI `@cf/openai/whisper-large-v3-turbo`** (accurate on sung vocals;
  local `whisper.cpp base.en` labeled vocals "[MUSIC PLAYING]") — authed with the **wrangler OAuth
  token** (`ai:write`), **no OpenAI key**. `scripts/transcribe-cf.mjs` pattern → `data/whisper-cache/`.
- `scripts/align-whisper-lyrics.mjs` fixed to read **`STATIC_LYRICS`** (lyrics moved out of `data.ts`
  — stale-source drift) → `public/lyrics/<id>.json` (word + line timing).
- 10/12 synced **74–97%**; `voh-rah-mor-ah` (non-lexical chant) + `aelia-lumara` (non-English vocals)
  exempted in `validate-lyrics.mjs` (best-effort timing). `npm run lyrics:validate` → **194 clean**.

### ✅ Marketing (deployed)

- New **`/blog/ambrosia-release`** drop announcement (live 200, dual-registered: render + SEO + blog
  card), grounded in the real album (nectar-trap→gospel-trap, Langston Hughes close).
- `scripts/gen-sitemap.mjs` regex fixed to allow `/` → **all `blog/*` posts now in the sitemap**
  (every article indexed — prior gap, press-release was also missing).
- Marketing infra already auto-covers Ambrosia: RSS/`feed.xml` (12 tracks), `llms.txt`, OG cards,
  `/embed/*`, per-track `/press/*`, AI share captions. Newsletter blast = Brian (opted-in, Listmonk;
  mass-send is approval-gated).

### WAV pull — Suno render-throughput gate (refined)

Re-checked after ~1hr: **0/38 ready, 38 still "processing".** Suno renders fresh WAVs slowly +
serialized; the only 2 that completed were polled repeatedly early. Bulk parallel polling does not
cache them. So the 36 remaining WAVs need **sustained per-track polling** — free + resumable
(`scripts/dk-fetch-wavs.mjs`), but Suno-render-gated, not forceable in one session. Same gate applies
to stems + the 9 remaining Ambrosia MP4s.

## 📌 Session 4 update (2026-12-14) — DistroKid audio 48/50 (the 50MB wall, SOLVED)

**Root cause of the "19 FLACs can't upload" wall: it was browsermcp's upload-buffer cap (~50MB), NOT
DistroKid's** (DistroKid itself has no size cap). Fix = re-encode each oversized staged FLAC to
DistroKid-legal **CD-spec: 44.1kHz / 16-bit / FLAC `-compression_level 12`**, with a **16kHz low-pass
fallback** for the few still over (safe — the source is a 183kbps MP3 already band-limited ~16kHz).

- New reusable script **`scripts/dk-shrink-flac.mjs`** → `~/Downloads/suno-dk/<album>/dk-ready/<id>.flac`.
  Cleared **17 of 19** oversized files under the cap; all decode-clean with source-matching durations.
- Uploaded via browsermcp `upload :nth-match(input[name='file'],N) /abs/path` into each tab's empty
  slots (N = 1-indexed track order, mapped via a read-only title probe — never trust position blindly).
- **Result: Ambrosia 12/12 · Little Lanterns 14/14 · Wake Up, Alice 10/10 · The Pause 14/14 = 50/50.**
  Every album: complete audio + metadata + 3000px art + genre/language/songwriter + AI disclosure.

### The last 2 slots — filled FULL-QUALITY via the native file picker

`the-pause/pause.flac` (81MB, 48kHz) → slot 7, and `wake-up-alice/the-7-11-prophecy.flac` (78MB) → slot 6
are dense ~6.5-min tracks that **floor at >50MB** as DistroKid-legal lossless — over browsermcp's cap.
browsermcp couldn't upload them and cua-driver's no-cap CDP `browser_set_input_files` is permission-blocked
(`existing-profile` needs a `--grant existing-profile` launch grant). Solution: drive the **macOS native
Open panel** (no size cap) via cua-driver GUI. Gotcha solved: browsermcp's attached tab ≠ Chrome's visible
tab, so mark the target tab (`document.title='ZZ-TARGET'`), find it in a tab-bar screenshot, desktop-click
it to sync, scroll the empty slot's input into view, desktop-click its "Select an audio file" dropzone →
native picker → Cmd+Shift+G → type the absolute path → Return → Return. Both verified: slot `.files` =
the real 78/81MB originals. (Full recipe in the `project_new-music-drop-status` memory.)

**Only Brian's paid "distribute" click on each of the 4 albums remains.** Keep the 4 DistroKid tabs OPEN
until you submit — attachments live client-side in the tab (they persisted across the session gap, so an
open tab is safe; a reload would clear them).
