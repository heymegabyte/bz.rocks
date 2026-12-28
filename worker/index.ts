import { SEO_INDEX, firstSungLines, type RouteSeo } from '../src/track-meta';
import { TRACK_BY_ID, ALBUM_BY_ID, ALBUMS } from '../src/data';
import { STATIC_LYRICS } from '../src/lyrics-static';
import { buildRssFeed } from '../src/feed';
import { buildLlmsTxt } from '../src/llms';
import { handleMcp } from './mcp';
import { sendPushBatch, type PushSubscriptionRecord } from './web-push';
import { escapeXmlText, escapeHtmlAttr } from './escape';
import { serializeJsonLd } from './json-ld';
import { orderReceivedEmail, cartRecoveryEmail, adminSaleEmail } from './emails';

interface Env {
  ASSETS: Fetcher;
  COUNTERS: KVNamespace;
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_JWK?: string; // JSON-stringified JsonWebKey
  VAPID_SUBJECT?: string; // mailto:brian@megabyte.space
  PUSH_ADMIN_TOKEN?: string; // Bearer token gating /api/push/send
  LISTMONK_URL?: string; // e.g. https://listmonk.megabyte.space
  LISTMONK_API_USER?: string; // API user name (e.g. "automation")
  LISTMONK_API_TOKEN?: string; // API token (secret)
  LISTMONK_LIST_NAME?: string; // Subscriber-list identity (default: "music.megabyte.space" — do not rename, see wrangler.toml)
  LISTMONK_LIST_ID?: string; // Optional pinned list id; if unset, worker auto-discovers/creates
  // Listmonk transactional template IDs for Foundation flows. See
  // worker/listmonk-templates/README.md for upload + secret-set steps.
  LISTMONK_TPL_WELCOME?: string;
  LISTMONK_TPL_FIRST_MONTH_D3?: string;
  LISTMONK_TPL_FIRST_MONTH_D10?: string;
  LISTMONK_TPL_FIRST_MONTH_D21?: string;
  LISTMONK_TPL_WINBACK?: string;
  // AI chat now runs on Workers AI (Llama 3.3 70B FP8-fast). Dropped
  // Anthropic — kept these fields commented out as historical breadcrumb.
  // ANTHROPIC_API_KEY / ANTHROPIC_MODEL / CF_AI_GATEWAY_SLUG removed.
  AI: Ai; // Workers AI binding (defined in wrangler.toml)
  MEDIA?: R2Bucket; // R2 bucket for full-fidelity Suno media (WAV/stems-MIDI/video) — /media/* route
  AI_MODEL?: string; // Override Workers AI model id
  CF_AI_GATEWAY_SLUG?: string; // AI Gateway slug for caching/logging through env.AI
  SENTRY_DSN?: string; // @sentry/cloudflare DSN for exception capture
  GIT_SHA?: string; // optional release grouping, stamped at deploy
  POSTHOG_PUBLIC_KEY?: string; // PostHog public key (forwarded to client snippet)
  TURNSTILE_SECRET_KEY?: string; // Server-side Turnstile verification secret
  SPOTIFY_CLIENT_ID?: string; // Spotify Web API client credentials grant
  SPOTIFY_CLIENT_SECRET?: string;
  SPOTIFY_ARTIST_ID?: string; // Optional: pin the bZ Spotify artist id (avoids one lookup)
  // Merch / e-commerce secrets.
  // NB per [[payments-routing]]: Square is the preferred accept-money rail
  // for apparel/sub-$100 tickets. We're using Stripe Checkout here because
  // Square credentials aren't yet in get-secret and Brian wanted shipping
  // today. Once SQUARE_ACCESS_TOKEN + SQUARE_LOCATION_ID land, swap to
  // Square Web Payments SDK.
  STRIPE_SECRET_KEY?: string;
  STRIPE_WEBHOOK_SECRET?: string;
  PRINTFUL_API_KEY?: string;
  PRINTFUL_STORE_ID?: string;
  RESEND_API_KEY?: string;
}

const CF_ACCOUNT_ID = '84fa0d1b16ff8086dd958c468ce7fd59';

// bz.rocks is the canonical origin. www.bz.rocks + the legacy hosts
// (music.megabyte.space, bzmusic.win) are 301'd to it in fetch() — see
// LEGACY_HOSTS below. ALLOWED_HOSTS stays permissive (it still includes the
// legacy hosts) so oEmbed + CORS keep resolving historical share URLs that
// haven't yet followed the redirect.
const ALLOWED_HOSTS = new Set([
  'bz.rocks',
  'www.bz.rocks',
  'music.megabyte.space',
  'bzmusic.win',
  'www.bzmusic.win'
]);

// Legacy hostnames that must 301 → canonical bz.rocks. The worker still owns
// these as custom domains (wrangler.toml routes) purely to issue this redirect.
const LEGACY_HOSTS = new Set(['music.megabyte.space', 'bzmusic.win', 'www.bzmusic.win', 'www.bz.rocks']);

const VALID_TRACK_ID = /^[a-z0-9-]{1,80}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// ── Spotify Web API types + token helper ──────────────────────────────
interface SpotifyArtistRef {
  id: string;
  name: string;
}
interface SpotifyTrack {
  id: string;
  name: string;
  popularity?: number;
  preview_url?: string | null;
  duration_ms?: number;
  external_urls?: { spotify?: string };
  album?: { name?: string; images?: { url: string; width?: number; height?: number }[] };
  artists?: SpotifyArtistRef[];
}
interface SpotifyArtist {
  id: string;
  name: string;
  followers?: { total: number };
  popularity?: number;
  external_urls?: { spotify?: string };
  images?: { url: string; width?: number; height?: number }[];
  genres?: string[];
}

// Client-credentials grant → bearer token. Cached in KV for 55 minutes
// (Spotify tokens last 1h; refresh slightly early to dodge clock skew).
async function getSpotifyToken(env: Env): Promise<string | null> {
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) return null;
  const cached = await env.COUNTERS.get('sp:token');
  if (cached) return cached;
  const basic = btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`);
  const r = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded'
    },
    body: 'grant_type=client_credentials'
  });
  if (!r.ok) return null;
  const j = (await r.json()) as { access_token?: string; expires_in?: number };
  if (!j.access_token) return null;
  await env.COUNTERS.put('sp:token', j.access_token, { expirationTtl: 3300 });
  return j.access_token;
}

/**
 * Returns the appropriate `Access-Control-Allow-Origin` header value for
 * the inbound request. Echoes the request's Origin when it's one of the
 * allowed hosts; otherwise falls back to the canonical bz.rocks origin.
 */
function corsOrigin(request: Request): string {
  const origin = request.headers.get('origin') || '';
  try {
    const host = new URL(origin).host;
    if (ALLOWED_HOSTS.has(host)) return origin;
  } catch {
    /* invalid origin header */
  }
  return 'https://bz.rocks';
}

function jsonResponse(
  body: unknown,
  status = 200,
  extra: Record<string, string> = {},
  request?: Request
): Response {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': request ? corsOrigin(request) : 'https://bz.rocks',
    ...extra
  };
  return new Response(JSON.stringify(body), { status, headers });
}

async function readCount(kv: KVNamespace, key: string): Promise<number> {
  const raw = await kv.get(key);
  const n = raw ? Number(raw) : 0;
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

async function bumpCounter(kv: KVNamespace, key: string): Promise<number> {
  const next = (await readCount(kv, key)) + 1;
  await kv.put(key, String(next));
  return next;
}

async function rateLimited(
  kv: KVNamespace,
  ip: string,
  scope: string,
  id: string,
  ttlSec: number
): Promise<boolean> {
  const key = `rl:${scope}:${ip}:${id}`;
  const hit = await kv.get(key);
  if (hit) return true;
  await kv.put(key, '1', { expirationTtl: ttlSec });
  return false;
}

/**
 * Counting rate limit — allows N requests inside a TTL window. KV is
 * eventually consistent so two parallel hits at the boundary can both pass,
 * but the global slop is small (≤5%) and acceptable for chat traffic.
 * Returns true when the caller has exceeded the limit.
 */
async function rateLimitedCount(
  kv: KVNamespace,
  ip: string,
  scope: string,
  windowKey: string,
  limit: number,
  ttlSec: number
): Promise<boolean> {
  const key = `rlc:${scope}:${ip}:${windowKey}`;
  const cur = parseInt((await kv.get(key)) || '0', 10);
  if (cur >= limit) return true;
  await kv.put(key, String(cur + 1), { expirationTtl: ttlSec });
  return false;
}

// --- #10 GEO: AI-discovery tracking ----------------------------------------
// Measures the two signals we actually control + observe (no external LLM API
// probing): (1) humans ARRIVING from an AI answer (Referer = an AI-assistant
// host → proof bZ was surfaced/cited); (2) AI CRAWLERS fetching the catalog
// (UA = a retrieval/training bot → the supply side of AI citation). Counted in
// KV, aggregated-only (no PII), surfaced on /stats + /api/geo. This is the
// grounded, CF-native core of GEO measurement; probing ChatGPT/Perplexity for
// our citation share is a separate (API-dependent) build, intentionally out.
const AI_REFERRERS: Record<string, string> = {
  'chatgpt.com': 'chatgpt',
  'chat.openai.com': 'chatgpt',
  'perplexity.ai': 'perplexity',
  'gemini.google.com': 'gemini',
  'claude.ai': 'claude',
  'copilot.microsoft.com': 'copilot',
  'you.com': 'you',
  'phind.com': 'phind',
  'grok.com': 'grok'
};
const AI_BOTS: Array<[RegExp, string]> = [
  [/OAI-SearchBot/i, 'oai-searchbot'],
  [/ChatGPT-User/i, 'chatgpt-user'],
  [/GPTBot/i, 'gptbot'],
  [/PerplexityBot/i, 'perplexitybot'],
  [/Perplexity-User/i, 'perplexity-user'],
  [/Claude-SearchBot/i, 'claude-searchbot'],
  [/Claude-User/i, 'claude-user'],
  [/ClaudeBot/i, 'claudebot'],
  [/Google-Extended/i, 'google-extended'],
  [/Applebot-Extended/i, 'applebot-extended'],
  [/Bytespider/i, 'bytespider'],
  [/Amazonbot/i, 'amazonbot'],
  [/meta-externalagent/i, 'meta-ai'],
  [/cohere-ai/i, 'cohere'],
  [/DuckAssistBot/i, 'duckassist']
];
/** The full set of GEO source slugs, for the /api/geo reader (fixed set → read
 * in parallel instead of a KV list scan). */
const GEO_REFERRER_SOURCES = [...new Set(Object.values(AI_REFERRERS))];
const GEO_BOT_SOURCES = AI_BOTS.map(([, s]) => s);

/** Detect whether a request is an AI referral or an AI-crawler fetch. Returns
 * null for ordinary traffic (so the KV write below NEVER fires on normal hits).
 * Bots win over referrer (a bot can carry neither, or a stray referer). */
function detectGeoSource(request: Request): { kind: 'ref' | 'bot'; source: string } | null {
  const ua = request.headers.get('user-agent') || '';
  for (const [re, src] of AI_BOTS) if (re.test(ua)) return { kind: 'bot', source: src };
  const ref = request.headers.get('referer') || '';
  if (ref) {
    try {
      const host = new URL(ref).hostname.replace(/^www\./, '');
      for (const h in AI_REFERRERS) {
        if (host === h || host.endsWith('.' + h)) return { kind: 'ref', source: AI_REFERRERS[h] };
      }
    } catch {
      /* malformed Referer — ignore */
    }
  }
  return null;
}

async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

interface ListmonkListLite {
  id: number;
  name: string;
}
interface ListmonkResp<T> {
  data?: T;
  message?: string;
}

function listmonkConfigured(env: Env): boolean {
  return Boolean(env.LISTMONK_URL && env.LISTMONK_API_USER && env.LISTMONK_API_TOKEN);
}

function listmonkAuthHeaders(env: Env): Record<string, string> {
  return {
    Authorization: `token ${env.LISTMONK_API_USER}:${env.LISTMONK_API_TOKEN}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
    'User-Agent': 'bz.rocks/1.0 (Cloudflare Workers)'
  };
}

async function resolveListmonkListId(env: Env, kv: KVNamespace): Promise<number | null> {
  if (env.LISTMONK_LIST_ID) {
    const n = Number(env.LISTMONK_LIST_ID);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const cached = await kv.get('listmonk:list-id');
  if (cached) {
    const n = Number(cached);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const targetName = env.LISTMONK_LIST_NAME || 'music.megabyte.space';
  const base = (env.LISTMONK_URL || '').replace(/\/+$/, '');
  if (!base) return null;
  // Search for an existing list by name
  try {
    const url = `${base}/api/lists?query=${encodeURIComponent(targetName)}&per_page=100`;
    const res = await fetch(url, { headers: listmonkAuthHeaders(env) });
    if (res.ok) {
      const json = (await res.json()) as ListmonkResp<{ results?: ListmonkListLite[]; total?: number }>;
      const results = json.data?.results || [];
      const match = results.find(l => l.name === targetName) || results[0];
      if (match?.id) {
        await kv.put('listmonk:list-id', String(match.id), { expirationTtl: 60 * 60 * 24 * 7 });
        return match.id;
      }
    }
  } catch {
    /* fall through to create */
  }
  // Create the list if not found
  try {
    const res = await fetch(`${base}/api/lists`, {
      method: 'POST',
      headers: listmonkAuthHeaders(env),
      body: JSON.stringify({
        name: targetName,
        type: 'public',
        optin: 'single',
        tags: ['music', 'bz', 'drops']
      })
    });
    if (res.ok) {
      const json = (await res.json()) as ListmonkResp<ListmonkListLite>;
      const id = json.data?.id;
      if (id) {
        await kv.put('listmonk:list-id', String(id), { expirationTtl: 60 * 60 * 24 * 7 });
        return id;
      }
    }
  } catch {
    /* return null below */
  }
  return null;
}

/** Fire a Listmonk transactional email by template ID. The transactional
 *  endpoint expects { subscriber_email, template_id, data?, content_type? }.
 *  Failures swallowed at call site — never block subscribe success on a
 *  template send. Returns the listmonk response status for diagnostics. */
async function sendListmonkTransactional(
  env: Env,
  templateId: string | undefined,
  email: string,
  data: Record<string, unknown> = {}
): Promise<{ ok: boolean; status: number; message?: string }> {
  if (!listmonkConfigured(env) || !templateId) return { ok: false, status: 0, message: 'not_configured' };
  const base = (env.LISTMONK_URL || '').replace(/\/+$/, '');
  try {
    const res = await fetch(`${base}/api/tx`, {
      method: 'POST',
      headers: listmonkAuthHeaders(env),
      body: JSON.stringify({
        subscriber_email: email,
        template_id: Number(templateId),
        data,
        content_type: 'html'
      })
    });
    if (res.ok) return { ok: true, status: res.status };
    const txt = await res.text();
    return { ok: false, status: res.status, message: txt.slice(0, 200) };
  } catch (err) {
    return { ok: false, status: 0, message: err instanceof Error ? err.message : String(err) };
  }
}

/** Daily Foundation-flow cron: hit Listmonk subscribers list, identify
 *  which subscribers fall in the day-3/day-10/day-21 first-month windows
 *  + the 90-day winback window, and trigger the matching transactional
 *  template. Idempotent — uses a KV-backed "fired:<template>:<email>"
 *  flag to prevent double-sends across cron runs.
 *
 *  Triggered by the cron in wrangler.toml ('0 9 * * *' = 09:00 UTC daily)
 *  or manually via /api/listmonk/foundation-cron?token=<PUSH_ADMIN_TOKEN>. */
async function runFoundationFlowsCron(
  env: Env,
  kv: KVNamespace
): Promise<{
  ok: boolean;
  scanned: number;
  fired: Record<string, number>;
  errors: string[];
}> {
  const fired: Record<string, number> = { day3: 0, day10: 0, day21: 0, winback: 0 };
  const errors: string[] = [];
  if (!listmonkConfigured(env)) {
    return { ok: false, scanned: 0, fired, errors: ['listmonk_not_configured'] };
  }
  const base = (env.LISTMONK_URL || '').replace(/\/+$/, '');
  const now = Date.now();
  const DAY_MS = 24 * 60 * 60 * 1000;
  // Inclusive window of ±12h around the target day so daily cron always
  // catches each subscriber exactly once per stage.
  const inWindow = (createdAtMs: number, days: number) => {
    const target = now - days * DAY_MS;
    return Math.abs(createdAtMs - target) <= 12 * 60 * 60 * 1000;
  };
  let scanned = 0;
  // Paginate up to 50 pages × 100 = 5000 subscribers. Beyond that, Listmonk
  // Pro's segmentation is the right tool; this is a starter implementation.
  for (let page = 1; page <= 50; page++) {
    let data: {
      data?: {
        results?: Array<{ email: string; created_at: string; last_active_at?: string }>;
        total?: number;
      };
    };
    try {
      const res = await fetch(`${base}/api/subscribers?per_page=100&page=${page}`, {
        headers: listmonkAuthHeaders(env)
      });
      if (!res.ok) {
        errors.push(`listmonk_subscribers ${res.status} page=${page}`);
        break;
      }
      data = (await res.json()) as typeof data;
    } catch (err) {
      errors.push(`listmonk_fetch ${err instanceof Error ? err.message : String(err)}`);
      break;
    }
    const results = data?.data?.results || [];
    if (!results.length) break;
    for (const sub of results) {
      scanned++;
      const created = Date.parse(sub.created_at || '');
      const lastActive = sub.last_active_at ? Date.parse(sub.last_active_at) : created;
      if (!Number.isFinite(created)) continue;
      // First-month flow stages
      const stages: Array<{ days: number; key: keyof typeof fired; tpl: string | undefined }> = [
        { days: 3, key: 'day3', tpl: env.LISTMONK_TPL_FIRST_MONTH_D3 },
        { days: 10, key: 'day10', tpl: env.LISTMONK_TPL_FIRST_MONTH_D10 },
        { days: 21, key: 'day21', tpl: env.LISTMONK_TPL_FIRST_MONTH_D21 }
      ];
      for (const stage of stages) {
        if (!stage.tpl) continue;
        if (!inWindow(created, stage.days)) continue;
        const dedupeKey = `fired:${stage.key}:${sub.email}`;
        if (await kv.get(dedupeKey)) continue;
        const r = await sendListmonkTransactional(env, stage.tpl, sub.email);
        if (r.ok) {
          fired[stage.key]++;
          // 60-day dedupe TTL — well past the stage window so we never re-fire.
          await kv.put(dedupeKey, String(now), { expirationTtl: 60 * 24 * 60 * 60 });
        } else if (r.status) {
          errors.push(`${stage.key}:${sub.email} status=${r.status} ${r.message || ''}`);
        }
      }
      // Winback: ≥90 days since last open AND created ≥90 days ago.
      const ninetyDaysAgo = now - 90 * DAY_MS;
      if (
        env.LISTMONK_TPL_WINBACK &&
        Number.isFinite(lastActive) &&
        lastActive < ninetyDaysAgo &&
        created < ninetyDaysAgo
      ) {
        const dedupeKey = `fired:winback:${sub.email}`;
        if (!(await kv.get(dedupeKey))) {
          const r = await sendListmonkTransactional(env, env.LISTMONK_TPL_WINBACK, sub.email);
          if (r.ok) {
            fired.winback++;
            // 180-day TTL so we don't winback the same person again within 6 months.
            await kv.put(dedupeKey, String(now), { expirationTtl: 180 * 24 * 60 * 60 });
          } else if (r.status) {
            errors.push(`winback:${sub.email} status=${r.status} ${r.message || ''}`);
          }
        }
      }
    }
    if (results.length < 100) break;
  }
  return { ok: true, scanned, fired, errors };
}

async function subscribeToListmonk(
  env: Env,
  kv: KVNamespace,
  email: string,
  source: string
): Promise<{ ok: boolean; status: 'subscribed' | 'already' | 'error'; message?: string }> {
  if (!listmonkConfigured(env)) return { ok: false, status: 'error', message: 'listmonk_not_configured' };
  const listId = await resolveListmonkListId(env, kv);
  const base = (env.LISTMONK_URL || '').replace(/\/+$/, '');
  const body = {
    email,
    name: email.split('@')[0],
    status: 'enabled' as const,
    lists: listId ? [listId] : [],
    preconfirm_subscriptions: true,
    attribs: { source, signed_up_at: new Date().toISOString() }
  };
  try {
    const res = await fetch(`${base}/api/subscribers`, {
      method: 'POST',
      headers: listmonkAuthHeaders(env),
      body: JSON.stringify(body)
    });
    if (res.ok) return { ok: true, status: 'subscribed' };
    // Listmonk returns 409 / 400 with "already exists" — treat as soft-success and re-attach to list.
    const text = await res.text();
    if (/already exists|duplicate|unique/i.test(text)) {
      if (listId) {
        await fetch(`${base}/api/subscribers/lists`, {
          method: 'PUT',
          headers: listmonkAuthHeaders(env),
          body: JSON.stringify({
            ids: [],
            emails: [email],
            action: 'add',
            target_list_ids: [listId],
            status: 'confirmed'
          })
        }).catch(() => {});
      }
      return { ok: true, status: 'already' };
    }
    return { ok: false, status: 'error', message: text.slice(0, 200) };
  } catch (err) {
    return { ok: false, status: 'error', message: err instanceof Error ? err.message : String(err) };
  }
}

async function listSubscriptions(kv: KVNamespace): Promise<PushSubscriptionRecord[]> {
  const out: PushSubscriptionRecord[] = [];
  let cursor: string | undefined;
  do {
    const page = await kv.list({ prefix: 'push:', cursor, limit: 1000 });
    for (const k of page.keys) {
      const raw = await kv.get(k.name);
      if (!raw) continue;
      try {
        const sub = JSON.parse(raw) as PushSubscriptionRecord;
        if (sub.endpoint && sub.keys?.p256dh && sub.keys?.auth) out.push(sub);
      } catch {
        /* skip */
      }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out;
}

const SECURITY_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  // microphone=(self): the AI DJ chat ships voice features (wake word +
  // continuous dictation via SpeechRecognition) — a blanket microphone=() would
  // disable the mic for our own origin and break them. camera/geolocation stay
  // fully off (no feature uses them).
  'Permissions-Policy': 'geolocation=(), camera=(), microphone=(self)',
  'X-Frame-Options': 'DENY',
  // COOP isolates our browsing context from cross-origin openers (XS-Leak /
  // tabnabbing hardening). -allow-popups so the share/platform popups we OPEN
  // keep their window reference; cross-origin pages still can't reach into us.
  // (COEP/CORP are deliberately omitted — they'd break the cross-origin embeds
  // we load (Spotify/Cast) AND our own embeddable player on other sites.)
  'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
  // ENFORCING structural CSP (promoted from report-only 2026-06 after 0
  // violations logged over the 7-day window). Covers the real XSS surface:
  // script/style/connect/frame/object/base/form-action. Tuned for the load
  // pattern: Vite-bundled self scripts, CF Insights beacon, Cast SDK from
  // gstatic, JSON-LD inline blocks, service worker, /api/* fetches, PostHog
  // + GA4. report-uri kept so any regression still surfaces at /api/csp-report.
  //
  // NOTE: Trusted Types (`require-trusted-types-for`) is deliberately NOT in
  // the enforced header — it lives in the report-only header below. Cloudflare
  // injects its own challenge-platform beacon that sets innerHTML in a fresh
  // iframe document with no TT policy, which `require-trusted-types-for`
  // *blocks* (the app's own code is already TT-clean via the default policy in
  // index.html). Enforcing TT broke nothing visible but threw console errors
  // on CF's injected code. Keep TT in report-only until that's resolvable.
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com https://www.gstatic.com https://*.posthog.com https://www.googletagmanager.com",
    "script-src-elem 'self' 'unsafe-inline' https://static.cloudflareinsights.com https://www.gstatic.com https://*.posthog.com https://www.googletagmanager.com",
    // Google Fonts stylesheet must be allowed for the Sora + Space Grotesk
    // + JetBrains Mono + display fonts loaded from index.html.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "style-src-elem 'self' 'unsafe-inline' https://fonts.googleapis.com",
    // QR codes load from api.qrserver.com — already covered by `https:` here.
    "img-src 'self' data: blob: https:",
    "media-src 'self' blob: data: https:",
    // Google Fonts woff2 files are served from fonts.gstatic.com.
    "font-src 'self' data: https://fonts.gstatic.com",
    // fonts.googleapis.com/gstatic: the service worker FETCHES the Google Fonts CSS +
    // woff2 (to cache them — fonts render offline too); that SW fetch needs connect-src.
    "connect-src 'self' https://*.cloudflareinsights.com https://*.posthog.com https://www.google-analytics.com https://region1.google-analytics.com https://fonts.googleapis.com https://fonts.gstatic.com",
    "worker-src 'self' blob:",
    "frame-src 'self' https://*.gstatic.com https://open.spotify.com https://challenges.cloudflare.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
    'report-uri /api/csp-report'
  ].join('; '),
  // Trusted Types audit phase — report-only so CF's injected challenge beacon
  // doesn't throw. `default` is the app's passthrough policy installed at boot
  // (index.html). `goog#html` is Google Cast SDK's internal policy. Promote
  // `require-trusted-types-for` into the enforced header above only once the
  // CF-injected innerHTML path is whitelisted or the beacon disabled.
  'Content-Security-Policy-Report-Only': [
    "require-trusted-types-for 'script'",
    "trusted-types 'allow-duplicates' default goog#html",
    'report-uri /api/csp-report'
  ].join('; ')
};

/**
 * Build an HTML Response that ALWAYS carries the full SECURITY_HEADERS set
 * (HSTS + CSP + X-Frame-Options + nosniff + Referrer/Permissions-Policy + COOP).
 * Every worker-rendered HTML page routes through here so a NEW route can't ship
 * bare — the drift that once left /stats /clip /press /watch unprotected.
 * `extraHeaders` override the defaults when a route needs a bespoke value.
 */
function htmlResponse(
  html: string,
  cacheControl: string,
  extraHeaders: Record<string, string> = {}
): Response {
  return new Response(html, {
    headers: {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': cacheControl,
      ...extraHeaders
    }
  });
}

class MetaRewriter {
  constructor(private seo: RouteSeo) {}

  element(el: Element) {
    const name = el.tagName.toLowerCase();
    if (name === 'title') {
      // HTMLRewriter.setInnerContent HTML-escapes by default; no pre-escape.
      el.setInnerContent(this.seo.title);
      return;
    }
    const property = el.getAttribute('property') || '';
    const metaName = el.getAttribute('name') || '';
    const rel = el.getAttribute('rel') || '';
    const linkType = el.getAttribute('type') || '';
    const hasAudio = Boolean(this.seo.audioUrl);

    if (rel === 'canonical') {
      el.setAttribute('href', this.seo.canonical);
      // On a deep-linked TRACK route the visitor's intent is almost certainly
      // "play this track", so warm its audio early. `fetchpriority="low"` keeps
      // it behind the LCP hero image; the browser still fetches the metadata +
      // first bytes so tap-to-sound feels instant. Use rel=prefetch — NOT
      // `preload as=audio`, which browsers don't support (they warn + ignore it, so
      // the old hint never actually warmed anything). prefetch warms the HTTP cache
      // destination-agnostically at lowest priority, so the <audio> element (same URL
      // + crossorigin) reuses it. Album/content routes have no audioUrl → no prefetch.
      // Save-Data users: the browser honors the header and skips it.
      if (this.seo.audioUrl) {
        el.after(
          `<link rel="prefetch" href="${escapeHtmlAttr(this.seo.audioUrl)}" crossorigin="anonymous">`,
          { html: true }
        );
      }
      return;
    }
    if (rel === 'alternate' && linkType === 'application/json+oembed') {
      if (this.seo.oembedUrl) {
        el.setAttribute('href', this.seo.oembedUrl);
      } else {
        el.remove();
      }
      return;
    }
    if (rel === 'alternate' && linkType === 'text/xml+oembed') {
      if (this.seo.oembedUrl) {
        el.setAttribute('href', this.seo.oembedUrl.replace('format=json', 'format=xml'));
      } else {
        el.remove();
      }
      return;
    }
    switch (metaName) {
      case 'description':
        el.setAttribute('content', this.seo.description);
        return;
      case 'twitter:card':
        el.setAttribute('content', hasAudio ? 'player' : 'summary_large_image');
        return;
      case 'twitter:title':
        el.setAttribute('content', this.seo.twitterTitle);
        return;
      case 'twitter:description':
        el.setAttribute('content', this.seo.twitterDescription);
        return;
      case 'twitter:image':
        el.setAttribute('content', this.seo.twitterImage);
        return;
      case 'twitter:image:alt':
        el.setAttribute('content', this.seo.ogImageAlt);
        return;
      case 'twitter:player':
        if (this.seo.embedUrl) el.setAttribute('content', this.seo.embedUrl);
        else el.remove();
        return;
      case 'twitter:player:width':
        if (this.seo.embedWidth) el.setAttribute('content', String(this.seo.embedWidth));
        else el.remove();
        return;
      case 'twitter:player:height':
        if (this.seo.embedHeight) el.setAttribute('content', String(this.seo.embedHeight));
        else el.remove();
        return;
      case 'twitter:player:stream':
        if (this.seo.audioUrl) el.setAttribute('content', this.seo.audioUrl);
        else el.remove();
        return;
      case 'twitter:player:stream:content_type':
        if (!this.seo.audioUrl) el.remove();
        return;
    }
    switch (property) {
      case 'og:type':
        el.setAttribute('content', this.seo.ogType);
        return;
      case 'og:title':
        el.setAttribute('content', this.seo.ogTitle);
        return;
      case 'og:description':
        el.setAttribute('content', this.seo.ogDescription);
        return;
      case 'og:url':
        el.setAttribute('content', this.seo.canonical);
        return;
      case 'og:image':
      case 'og:image:secure_url':
        el.setAttribute('content', this.seo.ogImage);
        return;
      case 'og:image:type':
        el.setAttribute('content', /\.png(\?|$)/i.test(this.seo.ogImage) ? 'image/png' : 'image/jpeg');
        return;
      case 'og:image:alt':
        el.setAttribute('content', this.seo.ogImageAlt);
        return;
      case 'og:audio':
      case 'og:audio:secure_url':
        if (this.seo.audioUrl) el.setAttribute('content', this.seo.audioUrl);
        else el.remove();
        return;
      case 'og:audio:type':
        if (!this.seo.audioUrl) el.remove();
        return;
    }
  }
}

/** Append a route-scoped SEO body inside `<body>`. Wrapped in a `<details>`
 * so crawlers + AI scrapers index the 300-1000 word narrative while sighted
 * users see only a discreet "About this track" expander below the player.
 * Same content for users + bots — not cloaking. */
class SeoBodyRewriter {
  private appended = false;
  constructor(private seo: RouteSeo) {}

  element(el: Element) {
    if (this.appended) return;
    this.appended = true;
    const safePath = this.seo.path.replace(/[^a-z0-9\-/_]/gi, '');
    const block = `<aside class="route-seo-body" data-route="${safePath}">
<details class="route-seo-details">
<summary>About this page</summary>
<div class="route-seo-prose">${this.seo.seoBody}</div>
</details>
</aside>`;
    el.append(block, { html: true });
  }
}

/**
 * Injects telemetry globals into the HTML <head> so observability.ts can
 * read `window.__POSTHOG_KEY__` + `window.__SENTRY_DSN__` without the keys
 * ever being baked into the static bundle. Keys originate from worker
 * secrets so they rotate without redeploying frontend code.
 *
 * The injected snippet is small enough that the inline `'unsafe-inline'`
 * script-src allowance covers it. When CSP promotes to strict-dynamic, this
 * block needs a per-request nonce — track that in citations.md follow-up.
 */
class TelemetryRewriter {
  constructor(
    private env: Env,
    private is404 = false
  ) {}
  async element(el: Element) {
    const key = (this.env.POSTHOG_PUBLIC_KEY || '').replace(/[^a-zA-Z0-9_-]/g, '');
    // We don't expose the full Sentry DSN — observability.ts only needs to
    // know "enabled" so it pipes events to /api/error. Worker keeps the DSN.
    const sentryEnabled = !!this.env.SENTRY_DSN;
    // SSR Aeon ranking: one guarded KV read injects the server-known play order
    // so the playlist paints in AI-ranked order before /api/stats loads (and for
    // crawlers). Malformed/missing → '[]' so the client falls back gracefully.
    let aeon = '[]';
    try {
      const r = await this.env.COUNTERS.get('aeon:ranking');
      if (r && /^\[[\w".,\s-]*\]$/.test(r)) aeon = r;
    } catch {
      /* KV blip → client computes its own order */
    }
    const snippet = `<script>window.__POSTHOG_KEY__=${JSON.stringify(key)};window.__SENTRY_DSN__=${JSON.stringify(sentryEnabled ? 'configured' : '')};window.__AEON_SSR=${aeon};window.__IS_404=${this.is404 ? 'true' : 'false'};</script>`;
    el.append(snippet, { html: true });
  }
}

class JsonLdRewriter {
  private replaced = false;
  constructor(private seo: RouteSeo) {}

  element(el: Element) {
    if (this.replaced) {
      el.remove();
      return;
    }
    const blocks = this.seo.jsonLd
      .map(obj => `<script type="application/ld+json">${serializeJsonLd(obj)}</script>`)
      .join('');
    el.replace(blocks, { html: true });
    this.replaced = true;
  }
}

function lookupSeo(pathname: string): RouteSeo | null {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') return null;
  const direct = SEO_INDEX[clean];
  if (direct) return direct;
  return null;
}

// Real content (every album/track/content-page) is in SEO_INDEX and always
// resolves a seoMatch. Real static files carry a file extension. That leaves a
// short list of extension-less SPA routes that legitimately have no SEO entry —
// everything else extension-less is a soft-404 that must NOT be indexed.
function isKnownNonSeoHtmlRoute(pathname: string): boolean {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') return true; // homepage
  if (clean === '/ashton') return true; // Ashton appeal SPA letter
  if (clean === '/share-target') return true; // PWA share_target handler
  if (clean === '/spotify' || clean.startsWith('/spotify/')) return true; // OAuth utility
  // Legacy /track/<id> — known only when <id> is a real track (i.e. some
  // SEO_INDEX key ends with /<id>); /track/bogus still soft-404s.
  const legacy = clean.match(/^\/track\/([a-z0-9-]+)$/i);
  if (legacy) return Object.keys(SEO_INDEX).some(k => k.endsWith('/' + legacy[1]));
  return false;
}

// Rewrites the shell's <meta name="robots"> to noindex on soft-404 routes so
// mistyped / retired URLs drop out of the index instead of accruing crawl debt.
class RobotsNoindexRewriter {
  element(el: Element) {
    el.setAttribute('content', 'noindex, follow');
  }
}

// ── /clip/{trackId} — TikTok / Reels / Shorts vertical render ──────
// 1080×1920 surface designed to be screen-recorded from a phone (iOS
// Control Center → screen-record) or captured via Cloudflare Browser
// Rendering for an automated MP4. 15-second window picks the song's
// hook (default: 00:21 onward, configurable via ?start=NN seconds).
function titleFromSlug(slug: string): string {
  return slug
    .split('-')
    .map(s => s.charAt(0).toUpperCase() + s.slice(1))
    .join(' ');
}
function renderClipPage(trackId: string, origin: string): string {
  const title = titleFromSlug(trackId);
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8" />
<meta name="viewport" content="width=1080,initial-scale=1" />
<title>${title} — bZ · clip</title>
<meta name="robots" content="noindex" />
<style>
  :root { --bg:#060610; --accent:#00E5FF; --ink:#f4f4ff; }
  *,*::before,*::after { box-sizing: border-box; }
  html,body { margin:0; padding:0; background: #000; overflow: hidden; height:100%; }
  body { font-family: 'Sora', system-ui, -apple-system, sans-serif; color: var(--ink); }
  .stage {
    position: fixed; inset: 0;
    width: 100vw; height: 100vh;
    aspect-ratio: 9 / 16;
    margin: 0 auto;
    background: #000;
    overflow: hidden;
  }
  /* Chill stock-footage background (Pexels CC0) — looped, muted, blurred
     + dimmed so the cover + title + lyric layer reads on top. */
  .bg-vid {
    position: absolute; inset: 0;
    width: 100%; height: 100%; object-fit: cover;
    filter: brightness(0.55) saturate(115%);
    z-index: 0;
  }
  .bg-vid-overlay {
    position: absolute; inset: 0; z-index: 1;
    background:
      radial-gradient(120% 80% at 50% 0%,
        color-mix(in srgb, var(--accent) 22%, transparent) 0%,
        transparent 55%),
      linear-gradient(180deg, rgba(0,0,0,0.25) 0%, rgba(0,0,0,0.65) 75%, rgba(0,0,0,0.85) 100%);
    pointer-events: none;
  }
  .stage > *:not(.bg-vid):not(.bg-vid-overlay) { position: relative; z-index: 2; }
  .cover {
    position: absolute; top: 12%; left: 50%; transform: translateX(-50%);
    width: 64%; aspect-ratio: 1/1;
    border-radius: 24px; overflow: hidden;
    box-shadow: 0 24px 70px -10px color-mix(in srgb, var(--accent) 60%, transparent),
                0 0 0 2px color-mix(in srgb, var(--accent) 35%, transparent);
    animation: float 4s ease-in-out infinite alternate;
  }
  @keyframes float { from { transform: translateX(-50%) translateY(0) rotate(-0.5deg); } to { transform: translateX(-50%) translateY(-12px) rotate(0.5deg); } }
  .cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .brand {
    position: absolute; top: 3.5%; left: 0; right: 0; text-align: center;
    font-size: clamp(20px, 2.4vw, 36px); font-weight: 900;
    letter-spacing: 0.32em; text-transform: uppercase;
    color: color-mix(in srgb, var(--accent) 80%, var(--ink));
    text-shadow: 0 0 20px color-mix(in srgb, var(--accent) 70%, transparent);
  }
  .meta {
    position: absolute; bottom: 22%; left: 6%; right: 6%;
    display: flex; flex-direction: column; align-items: center; gap: 12px;
  }
  .title {
    font-size: clamp(38px, 5.4vw, 84px); font-weight: 900; line-height: 1.02;
    text-align: center; letter-spacing: -0.02em;
    text-shadow: 0 4px 24px rgba(0,0,0,0.7);
  }
  .lyric {
    position: absolute; bottom: 10%; left: 6%; right: 6%;
    text-align: center;
    font-size: clamp(28px, 3.6vw, 56px); font-weight: 700; line-height: 1.2;
    color: var(--ink);
    text-shadow: 0 2px 18px rgba(0,0,0,0.7),
                 0 0 18px color-mix(in srgb, var(--accent) 35%, transparent);
    min-height: 1.4em;
  }
  .chips {
    display: flex; gap: 10px; flex-wrap: wrap; justify-content: center;
    font-size: clamp(13px, 1.4vw, 22px); font-family: 'JetBrains Mono', monospace;
    letter-spacing: 0.18em; text-transform: uppercase;
  }
  .chip {
    padding: 6px 14px; border-radius: 999px;
    border: 1px solid color-mix(in srgb, var(--accent) 35%, rgba(255,255,255,0.1));
    background: rgba(6,6,16,0.6);
  }
  .url {
    position: absolute; bottom: 3%; left: 0; right: 0;
    text-align: center;
    font-family: 'JetBrains Mono', monospace;
    font-size: clamp(13px, 1.5vw, 22px);
    color: color-mix(in srgb, var(--ink) 70%, transparent);
    letter-spacing: 0.22em; text-transform: lowercase;
  }
  .controls {
    position: fixed; top: 12px; right: 12px; z-index: 99;
    display: flex; gap: 8px;
  }
  .controls button {
    padding: 8px 14px; border-radius: 8px; border: 0; cursor: pointer;
    background: var(--accent); color: var(--bg);
    font-family: 'JetBrains Mono', monospace; font-size: 11px;
    letter-spacing: 0.18em; text-transform: uppercase; font-weight: 700;
  }
  @media print { .controls { display: none; } }
</style>
</head>
<body>
  <div class="controls">
    <button onclick="document.documentElement.requestFullscreen()">Fullscreen</button>
    <button onclick="play()">▶ Play 15s</button>
  </div>
  <div class="stage">
    <video class="bg-vid" id="bgVid" autoplay muted loop playsinline preload="auto"></video>
    <div class="bg-vid-overlay"></div>
    <div class="brand">bz · bz.rocks</div>
    <div class="cover"><img id="cover" src="/art/cover-${trackId}.jpg" onerror="this.onerror=null;this.src='/art/cover-panda-desiiignare.jpg';" alt="" /></div>
    <div class="meta">
      <h1 class="title">${title}</h1>
      <div class="chips" id="chips">
        <span class="chip" id="bpm">— BPM</span>
        <span class="chip" id="key">— KEY</span>
      </div>
    </div>
    <div class="lyric" id="lyric"></div>
    <div class="url">stream on spotify · bz.rocks</div>
  </div>
  <audio id="audio" src="/audio/${trackId}.mp3" preload="auto" crossorigin="anonymous"></audio>
<script>
const ORIGIN = ${JSON.stringify(origin)};
const TRACK_ID = ${JSON.stringify(trackId)};
const params = new URLSearchParams(location.search);
const startSec = parseFloat(params.get('start') || '21');
const audio = document.getElementById('audio');
audio.currentTime = startSec;
const lyricEl = document.getElementById('lyric');
let bundle = null;
async function loadLyrics() {
  try {
    const r = await fetch('/lyrics/' + TRACK_ID + '.json');
    if (!r.ok) return;
    bundle = await r.json();
  } catch {}
}
async function loadCover() {
  try {
    const r = await fetch('/api/spotify/track?title=' + encodeURIComponent(${JSON.stringify(title)}));
    if (!r.ok) return;
    const d = await r.json();
    if (d.albumArt) document.getElementById('cover').src = d.albumArt;
  } catch {}
}
function tick() {
  if (!bundle) return;
  const t = audio.currentTime;
  const cur = bundle.lines.find(l => t >= l.s && t < l.e);
  if (cur) lyricEl.textContent = cur.text;
  requestAnimationFrame(tick);
}
async function play() {
  audio.currentTime = startSec;
  await audio.play();
  setTimeout(() => audio.pause(), 15000);
}
loadLyrics().then(tick);
loadCover();

// Background chill video — picks a random clip from /clips/manifest.json
// (Pexels CC0). Hash the trackId so the same track always picks the same
// background (sharable consistency). Override with ?bg=chill-12345.
(async () => {
  try {
    const m = await fetch('/clips/manifest.json');
    if (!m.ok) return;
    const clips = await m.json();
    if (!clips.length) return;
    const override = params.get('bg');
    let pick = clips.find(c => c.id === override);
    if (!pick) {
      // Deterministic per-track: simple djb2 hash
      let h = 5381;
      for (const c of TRACK_ID) h = ((h << 5) + h) + c.charCodeAt(0);
      pick = clips[Math.abs(h) % clips.length];
    }
    const v = document.getElementById('bgVid');
    v.src = '/clips/' + pick.id + '.mp4';
    v.play().catch(() => {});
  } catch {}
})();
</script>
</body></html>`;
}

// ── /press/{trackId} — per-track press one-pager ───────────────────
// Polished, print-ready single page intended to be sent to ONE
// journalist or curator. Bio + headshot + cover + streaming links +
// lyric excerpt + sync availability + contact.
// ── /watch/{trackId} — full-page cinematic video player ──────────────────
// A direct, shareable permalink to a track's music video (Track.video). Renders
// a branded full-bleed <video> with poster + native controls, plus OG/Twitter
// player cards so the link unfurls as a playable video in social + messaging.
function renderWatchPage(trackId: string, origin: string): string {
  const track = TRACK_BY_ID.get(trackId);
  const album = track ? ALBUM_BY_ID.get(track.album) : undefined;
  const title = track?.title ?? titleFromSlug(trackId);
  const videoUrl = `${origin}${track?.video ?? ''}`;
  const coverUrl = `${origin}${album?.cover ?? '/art/cover-signals.jpg'}`;
  const playerUrl = track ? `${origin}/${track.album}/${trackId}` : `${origin}/`;
  const watchUrl = `${origin}/watch/${trackId}`;
  // Interconnectedness: a film page shouldn't dead-end — link to every OTHER
  // track that has a cinematic film (grounded in real Track.video entries, so it
  // auto-grows as more films ship). Hidden when this is the only film.
  const otherFilms = [...TRACK_BY_ID.values()].filter(t => t.video && t.id !== trackId);
  const moreFilmsHtml = otherFilms.length
    ? `<section class="film-more"><h2>More films</h2><div class="film-more__row">${otherFilms
        .map(t => {
          const cov = `${origin}${ALBUM_BY_ID.get(t.album)?.cover ?? '/art/cover-signals.jpg'}`;
          return `<a class="film-more__card" href="${escapeHtmlAttr(`${origin}/watch/${t.id}`)}"><img src="${escapeHtmlAttr(cov)}" alt="" width="46" height="46" loading="lazy" /><span>${escapeXmlText(t.title)} &mdash; the film</span></a>`;
        })
        .join('')}</div></section>`
    : '';
  // Grounded, per-track description (VideoObject + meta/OG) — the track's REAL
  // wisdom line beats a generic "watch the film" template for video SEO.
  const desc = track?.wisdom
    ? `${title} — a cinematic music video by bZ, Newark hustle-gospel. ${track.wisdom}`
    : `${title} — a cinematic music video by bZ, Newark hustle-gospel.`;
  // schema.org VideoObject — only for tracks that actually have a video, and only
  // with fields we can ground in real data (no invented duration/interaction stats).
  // uploadDate derives from the owning album's release date when known.
  const videoJsonLd = track?.video
    ? `<script type="application/ld+json">${JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'VideoObject',
        name: `${title} — the film`,
        description: desc,
        thumbnailUrl: coverUrl,
        contentUrl: videoUrl,
        embedUrl: watchUrl,
        ...(album?.releasedAt ? { uploadDate: album.releasedAt } : {}),
        author: { '@type': 'MusicGroup', name: 'bZ' },
        publisher: { '@type': 'Organization', name: 'bZ', url: origin }
      })}</script>`
    : '';
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
<title>${escapeHtmlAttr(title)} — the film · bZ</title>
<meta name="description" content="${escapeHtmlAttr(desc)}" />
<link rel="canonical" href="${escapeHtmlAttr(watchUrl)}" />
<meta property="og:type" content="video.other" />
<meta property="og:title" content="${escapeHtmlAttr(title)} — the film · bZ" />
<meta property="og:description" content="${escapeHtmlAttr(desc)}" />
<meta property="og:image" content="${escapeHtmlAttr(coverUrl)}" />
<meta property="og:video" content="${escapeHtmlAttr(videoUrl)}" />
<meta property="og:video:secure_url" content="${escapeHtmlAttr(videoUrl)}" />
<meta property="og:video:type" content="video/mp4" />
<meta property="og:video:width" content="1280" />
<meta property="og:video:height" content="720" />
<meta name="twitter:card" content="player" />
<meta name="twitter:title" content="${escapeHtmlAttr(title)} — bZ" />
<meta name="twitter:image" content="${escapeHtmlAttr(coverUrl)}" />
<meta name="twitter:player" content="${escapeHtmlAttr(watchUrl)}" />
<meta name="twitter:player:width" content="1280" />
<meta name="twitter:player:height" content="720" />
<meta name="twitter:player:stream" content="${escapeHtmlAttr(videoUrl)}" />
<meta name="twitter:player:stream:content_type" content="video/mp4" />
<meta name="theme-color" content="#060610" />
${videoJsonLd}
<style>
  *,*::before,*::after{box-sizing:border-box}
  html,body{margin:0;height:100%;background:#060610;color:#f4f4ff;font-family:'Sora',system-ui,-apple-system,sans-serif}
  body{min-height:100dvh;display:flex;flex-direction:column}
  .wnav{display:flex;align-items:center;gap:10px;padding:12px 18px;position:sticky;top:0;z-index:5;
        background:linear-gradient(180deg,rgba(6,6,16,.96),rgba(6,6,16,.55));backdrop-filter:blur(14px) saturate(140%)}
  .wnav a{color:#f4f4ff;text-decoration:none;font:600 .62rem/1 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.16em;text-transform:uppercase;
          padding:8px 14px;border:1px solid rgba(255,255,255,.14);border-radius:999px;transition:.16s}
  .wnav a:hover{border-color:#00E5FF;color:#00E5FF}
  .wnav .sp{flex:1}
  .stage{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:clamp(14px,4vw,40px)}
  video{width:min(96vw,1200px);max-height:78dvh;border-radius:14px;background:#000;outline:none;
        box-shadow:0 0 0 1px rgba(0,229,255,.28),0 40px 120px -20px rgba(124,58,237,.5)}
  h1{margin:0;font-size:clamp(1.1rem,3vw,1.7rem);text-align:center;font-weight:700}
  .wisd{margin:0;color:#a0a0c0;font-size:.85rem;text-align:center;max-width:60ch;line-height:1.5}
  .cta{color:#00E5FF;text-decoration:none;font:600 .68rem/1 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.1em;text-transform:uppercase;
       border:1px solid color-mix(in srgb,#00E5FF 45%,transparent);border-radius:999px;padding:11px 18px;transition:.16s}
  .cta:hover{background:rgba(0,229,255,.1);transform:translateY(-1px)}
  .film-story{max-width:64ch;margin:6px auto 0;padding-top:18px;border-top:1px solid rgba(255,255,255,.1);text-align:left}
  .film-story h2{margin:0 0 8px;font:600 .62rem/1 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.16em;text-transform:uppercase;color:#00E5FF}
  .film-story p{margin:0;color:rgba(244,244,255,.86);font-size:.95rem;line-height:1.65}
  .film-more{max-width:64ch;width:100%;margin:6px auto 0;padding-top:18px;border-top:1px solid rgba(255,255,255,.1)}
  .film-more h2{margin:0 0 10px;font:600 .62rem/1 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.16em;text-transform:uppercase;color:#00E5FF}
  .film-more__row{display:flex;flex-wrap:wrap;gap:10px}
  .film-more__card{display:flex;align-items:center;gap:10px;text-decoration:none;color:#f4f4ff;font-size:.9rem;
        border:1px solid rgba(255,255,255,.12);border-radius:10px;padding:8px 13px 8px 8px;transition:.16s}
  .film-more__card img{border-radius:6px;object-fit:cover;flex:none}
  .film-more__card:hover{border-color:#00E5FF;background:rgba(0,229,255,.08);transform:translateY(-1px)}
</style>
</head><body>
  <nav class="wnav">
    <a href="${origin}/">&larr; bZ</a>
    <span class="sp"></span>
    <a href="${escapeHtmlAttr(playerUrl)}">Open player</a>
  </nav>
  <main class="stage">
    <video controls playsinline preload="auto" poster="${escapeHtmlAttr(coverUrl)}" src="${escapeHtmlAttr(videoUrl)}"></video>
    <h1>${escapeXmlText(title)} &mdash; the film</h1>
    ${track?.wisdom ? `<p class="wisd">${escapeXmlText(track.wisdom)}</p>` : ''}
    <a class="cta" href="${escapeHtmlAttr(playerUrl)}">Listen in the full player &rarr;</a>
    <section id="filmStory" class="film-story" hidden>
      <h2>The story behind the film</h2>
      <p id="filmLiner"></p>
    </section>
    ${moreFilmsHtml}
  </main>
  <script>
    /* The story behind the film — surface the track's grounded AI liner note
       (reuse /api/liner, Workers AI 70B, grounded, KV-cached). textContent-filled
       (Trusted-Types safe), fail-soft, hidden until it loads. CSP-compliant:
       script-src 'unsafe-inline' + connect-src 'self' (see SECURITY_HEADERS). */
    (function () {
      try {
        fetch('/api/liner?track=' + encodeURIComponent(${JSON.stringify(trackId)}))
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) {
            if (!d || !d.liner) return;
            var el = document.getElementById('filmLiner');
            var sec = document.getElementById('filmStory');
            if (!el || !sec) return;
            el.textContent = d.liner;
            sec.hidden = false;
          })
          .catch(function () {});
      } catch (e) {}
    })();
  </script>
</body></html>`;
}

/**
 * Public "by the numbers" page — a crawlable, cinematic snapshot of the live
 * KV play/share counters plus catalog totals. Served at /stats and cached 300s
 * at the edge so the ~252 KV reads per render amortize to ~$0.
 */
async function renderStatsPage(env: Env, origin: string, ctx: ExecutionContext): Promise<string> {
  const rows: Array<{
    id: string;
    title: string;
    album: string;
    albumId: string;
    plays: number;
    shares: number;
  }> = [];
  let totalPlays = 0;
  let totalShares = 0;
  // Read all per-track counters in PARALLEL (batched to stay well under the
  // subrequest cap) instead of sequentially — the old serial loop over 168
  // tracks × 2 KV reads made a cold /stats render take tens of seconds.
  const ids = [...TRACK_BY_ID.keys()];
  const CHUNK = 60;
  const counts: Array<{ id: string; p: number; s: number }> = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const batch = await Promise.all(
      ids.slice(i, i + CHUNK).map(async id => {
        const [p, s] = await Promise.all([
          readCount(env.COUNTERS, `play:${id}`),
          readCount(env.COUNTERS, `share:${id}`)
        ]);
        return { id, p, s };
      })
    );
    counts.push(...batch);
  }
  for (const { id, p, s } of counts) {
    totalPlays += p;
    totalShares += s;
    if (p || s) {
      const track = TRACK_BY_ID.get(id)!;
      const album = ALBUM_BY_ID.get(track.album);
      rows.push({
        id,
        title: track.title,
        album: album?.name ?? 'bZ',
        albumId: track.album,
        plays: p,
        shares: s
      });
    }
  }
  const top = [...rows].sort((a, b) => b.plays - a.plays || b.shares - a.shares).slice(0, 10);
  const fmt = (n: number) => n.toLocaleString('en-US');
  const albumCount = ALBUMS.length;
  const trackCount = TRACK_BY_ID.size;

  // AI "state of the catalog" read — a grounded 1-2 sentence insight over the
  // live totals + most-played list. Cache HIT → inject; MISS → generate async
  // (ctx.waitUntil) + cache for the next load, so the page NEVER blocks on AI.
  const insight = (await env.COUNTERS.get('stats-insight#v3')) || '';
  if (!insight && env.AI && top.length >= 3) {
    const topList = top
      .slice(0, 6)
      .map((r, i) => `${i + 1}. ${r.title} (${r.album}) — ${r.plays} plays, ${r.shares} shares`)
      .join('\n');
    ctx.waitUntil(
      (async () => {
        try {
          const out = (await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
            messages: [
              {
                role: 'system',
                content:
                  "Write a short 'state of the catalog' read for bZ's live-stats page, GROUNDED ONLY in the totals + most-played list given. Name real trends (the leader, a dominant album, momentum). Voice: Newark hustle-gospel, Christian-gangster — hard but holy, confident. STRICT: 1-2 sentences, ~32 words max, no preamble, no markdown, no quotation marks, zero drug references, NEVER invent numbers or names, and LABEL every number correctly — PLAYS, SHARES, TRACKS, and ALBUMS are DIFFERENT metrics (e.g. never call the plays total 'tracks')."
              },
              {
                role: 'user',
                content: `TOTALS: ${totalPlays} plays, ${totalShares} shares, ${trackCount} tracks, ${albumCount} albums.\nMOST PLAYED:\n${topList}`
              }
            ],
            max_tokens: 120,
            temperature: 0.7
          })) as { response?: string };
          let text = (out.response || '').replace(/"/g, '').trim();
          // 70B can echo the prompt's instruction framing (the 8B→70B leak class);
          // suppress a generation that leaks instruction phrases (fail-soft to no
          // insight). INSTRUCTION phrases ONLY — never the artist's own voice words
          // ("Newark hustle-gospel"/"Christian-gangster"), which belong in the output.
          if (/\b(grounded only|most-played list|no preamble|no markdown)\b/i.test(text)) text = '';
          // Cache 1h — refreshes with the catalog's momentum, cheap to regen.
          // 6h TTL outlives the stats HTML edge-cache (≤4h) so the client fetch
          // of /api/stats-insight always finds a populated insight across a full
          // cache window (the insight is served client-side, not baked into the
          // cached HTML — see the /api/stats-insight endpoint + the fetch script).
          if (text.length >= 20) await env.COUNTERS.put('stats-insight#v3', text, { expirationTtl: 21600 });
        } catch {
          /* fail-soft — no insight this round; the page renders without it */
        }
      })()
    );
  }

  const topRows = top.length
    ? top
        .map(
          (r, i) => `
      <tr>
        <td class="rank">${i + 1}</td>
        <td class="tk"><a href="${origin}/${escapeHtmlAttr(r.albumId)}/${escapeHtmlAttr(r.id)}">${escapeHtmlAttr(r.title)}</a><span class="al">${escapeHtmlAttr(r.album)}</span></td>
        <td class="num">${fmt(r.plays)}</td>
        <td class="num">${fmt(r.shares)}</td>
      </tr>`
        )
        .join('')
    : `<tr><td colspan="4" class="empty">Counters are warming up — press play on the <a href="${origin}/">player</a> and check back.</td></tr>`;

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'bZ — by the numbers',
    description: `Live listening stats for bZ: ${fmt(totalPlays)} plays and ${fmt(totalShares)} shares across ${trackCount} tracks on ${albumCount} albums.`,
    url: `${origin}/stats`,
    isPartOf: { '@type': 'WebSite', name: 'bZ', url: origin },
    about: { '@type': 'MusicGroup', name: 'bZ', url: origin }
  };

  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
<title>bZ — by the numbers · live listening stats</title>
<meta name="description" content="Live listening stats for bZ — ${fmt(totalPlays)} plays, ${fmt(totalShares)} shares across ${trackCount} tracks on ${albumCount} albums. Newark hustle-gospel, streamed worldwide." />
<link rel="canonical" href="${origin}/stats" />
<meta property="og:title" content="bZ — by the numbers" />
<meta property="og:description" content="${fmt(totalPlays)} plays · ${fmt(totalShares)} shares · ${trackCount} tracks · ${albumCount} albums. Counted live at the edge." />
<meta property="og:image" content="${origin}/og/album-desiiignare.jpg" />
<meta property="og:url" content="${origin}/stats" />
<meta name="twitter:card" content="summary_large_image" />
<meta name="theme-color" content="#060610" />
<meta name="robots" content="index,follow" />
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Sora:wght@600;700;800;900&family=JetBrains+Mono:wght@500;600&display=swap" rel="stylesheet" />
<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>
<style>
  :root { --bg:#060610; --accent:#00E5FF; --accent2:#7C3AED; --ink:#f4f4ff; --mute:#a0a0c0; --line:rgba(255,255,255,0.08); --line2:rgba(255,255,255,0.14); }
  *,*::before,*::after { box-sizing:border-box; }
  html,body { margin:0; background:var(--bg); color:var(--ink); font-family:'Sora',system-ui,sans-serif; -webkit-font-smoothing:antialiased; }
  a { color:inherit; }
  .wrap { max-width:960px; margin:0 auto; padding:0 20px 80px; }
  .top { position:sticky; top:0; z-index:10; display:flex; align-items:center; gap:12px; padding:14px 20px; background:linear-gradient(180deg,rgba(6,6,16,.96),rgba(6,6,16,.7)); backdrop-filter:blur(16px); -webkit-backdrop-filter:blur(16px); border-bottom:1px solid var(--line); }
  .top a.home { display:inline-flex; align-items:center; gap:8px; text-decoration:none; font-weight:800; letter-spacing:.02em; }
  .top .dot { width:10px; height:10px; border-radius:50%; background:var(--accent); box-shadow:0 0 12px var(--accent); }
  .top .spacer { flex:1; }
  .top .cta { text-decoration:none; font-family:'JetBrains Mono',monospace; font-size:.72rem; text-transform:uppercase; letter-spacing:.18em; border:1px solid var(--line2); border-radius:999px; padding:8px 14px; color:var(--ink); }
  .hero { padding:64px 0 24px; text-align:center; }
  .hero .eyebrow { font-family:'JetBrains Mono',monospace; font-size:.72rem; letter-spacing:.32em; text-transform:uppercase; color:var(--accent); }
  .hero .ai-read { margin:18px auto 0; max-width:58ch; font-family:'Sora',sans-serif; font-size:1.04rem; line-height:1.5; color:#9fb0cf; font-style:italic; }
  .hero .ai-read em { font-style:normal; font-family:'JetBrains Mono',monospace; font-size:.6rem; letter-spacing:.2em; text-transform:uppercase; color:var(--accent); opacity:.75; margin-left:4px; }
  .hero h1 { font-size:clamp(2.2rem,7vw,3.6rem); line-height:1.02; margin:.35em 0 .2em; font-weight:900; letter-spacing:-.02em; text-wrap:balance; }
  .hero p { color:var(--mute); max-width:52ch; margin:0 auto; line-height:1.55; }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:14px; margin:40px 0; }
  .card { border:1px solid var(--line); border-radius:18px; padding:24px 18px; background:linear-gradient(180deg,rgba(255,255,255,.03),rgba(255,255,255,0)); text-align:center; }
  .card .n { font-size:clamp(1.9rem,5vw,2.6rem); font-weight:900; background:linear-gradient(120deg,var(--accent),var(--accent2)); -webkit-background-clip:text; background-clip:text; color:transparent; font-variant-numeric:tabular-nums; }
  .card .l { font-family:'JetBrains Mono',monospace; font-size:.66rem; letter-spacing:.2em; text-transform:uppercase; color:var(--mute); margin-top:6px; }
  h2 { font-size:1.05rem; text-transform:uppercase; letter-spacing:.16em; font-family:'JetBrains Mono',monospace; color:var(--mute); margin:48px 0 14px; }
  table { width:100%; border-collapse:collapse; }
  th,td { text-align:left; padding:12px 10px; border-bottom:1px solid var(--line); }
  th { font-family:'JetBrains Mono',monospace; font-size:.64rem; letter-spacing:.16em; text-transform:uppercase; color:var(--mute); }
  th.num { text-align:right; }
  td.rank { color:var(--accent); font-weight:800; width:36px; font-variant-numeric:tabular-nums; }
  td.tk a { text-decoration:none; font-weight:700; }
  td.tk a:hover { color:var(--accent); }
  td.tk .al { display:block; color:var(--mute); font-size:.78rem; }
  td.num { text-align:right; font-variant-numeric:tabular-nums; font-family:'JetBrains Mono',monospace; }
  td.empty { color:var(--mute); text-align:center; padding:32px; }
  .foot { margin-top:56px; color:var(--mute); font-size:.82rem; text-align:center; }
  .foot a { color:var(--accent); text-decoration:underline; text-underline-offset:2px; }
  .geo { display:grid; gap:20px; }
  .geo .geo-group h3 { font-family:'JetBrains Mono',monospace; font-size:.64rem; letter-spacing:.18em; text-transform:uppercase; color:var(--accent); margin:0 0 10px; }
  .geo .geo-rows { display:flex; flex-wrap:wrap; gap:10px; }
  .geo .geo-chip { display:inline-flex; align-items:baseline; gap:8px; border:1px solid var(--line); border-radius:999px; padding:8px 14px; background:rgba(255,255,255,.03); }
  .geo .geo-chip .src { font-weight:700; font-size:.9rem; }
  .geo .geo-chip .ct { font-variant-numeric:tabular-nums; font-family:'JetBrains Mono',monospace; color:var(--accent); }
  .geo .geo-empty { color:var(--mute); line-height:1.55; }
  .geo .geo-fresh { color:var(--mute); font-size:.74rem; font-family:'JetBrains Mono',monospace; letter-spacing:.08em; }
</style>
</head><body>
  <div class="top">
    <a class="home" href="${origin}/"><span class="dot"></span> bZ</a>
    <span class="spacer"></span>
    <a class="cta" href="${origin}/">&#9654; Player</a>
  </div>
  <div class="wrap">
    <header class="hero">
      <div class="eyebrow">By the numbers</div>
      <h1>The catalog, live.</h1>
      <p>Every play and share below is counted at the edge in real time. Newark hustle-gospel — written, produced, and engineered by bZ.</p>
      <p class="ai-read" data-stats-insight${insight ? '' : ' hidden'}><span class="ai-read-text">${escapeHtmlAttr(insight)}</span> <em>· AI read</em></p>
    </header>
    <section class="grid" aria-label="Catalog totals">
      <div class="card"><div class="n">${fmt(totalPlays)}</div><div class="l">Plays</div></div>
      <div class="card"><div class="n">${fmt(totalShares)}</div><div class="l">Shares</div></div>
      <div class="card"><div class="n">${fmt(trackCount)}</div><div class="l">Tracks</div></div>
      <div class="card"><div class="n">${fmt(albumCount)}</div><div class="l">Albums</div></div>
    </section>
    <h2>Most played</h2>
    <table>
      <thead><tr><th>#</th><th>Track</th><th class="num">Plays</th><th class="num">Shares</th></tr></thead>
      <tbody>${topRows}</tbody>
    </table>
    <h2>AI discovery</h2>
    <section id="geoPanel" class="geo" aria-label="AI discovery" aria-live="polite">
      <p class="geo-empty">Measuring how AI assistants surface bZ — referrals arriving from an AI answer, and AI crawlers fetching the catalog.</p>
    </section>
    <p class="foot">Counts refresh every few minutes. <a href="${origin}/">Open the player &rarr;</a></p>
  </div>
  <script>
    /* Always-fresh AI read: the stats HTML edge-caches for up to 4h, so the
       baked-in insight can lag or be absent on the first cache-miss render.
       Fetch the live value from KV (via /api/stats-insight) and fill it in —
       bypasses the HTML cache, fail-soft (keyword page stands if it errors). */
    (function () {
      try {
        fetch('/api/stats-insight')
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (d) {
            if (!d || !d.insight) return;
            var p = document.querySelector('[data-stats-insight]');
            if (!p) return;
            var t = p.querySelector('.ai-read-text');
            if (t) t.textContent = d.insight;
            p.hidden = false;
          })
          .catch(function () {});
        /* #10 GEO — fill the AI-discovery panel from /api/geo. TT-safe DOM
           building (/stats enforces Trusted Types → no innerHTML). Fail-soft;
           the honest "measuring…" copy stands if it errors or is empty. */
        fetch('/api/geo').then(function (r) { return r.ok ? r.json() : null; }).then(function (g) {
          if (!g) return;
          var panel = document.getElementById('geoPanel');
          if (!panel) return;
          function chip(src, ct) {
            var c = document.createElement('span'); c.className = 'geo-chip';
            var s = document.createElement('span'); s.className = 'src'; s.textContent = src; c.appendChild(s);
            var n = document.createElement('span'); n.className = 'ct'; n.textContent = String(ct); c.appendChild(n);
            return c;
          }
          function group(title, obj) {
            var keys = Object.keys(obj || {});
            if (!keys.length) return null;
            keys.sort(function (a, b) { return obj[b] - obj[a]; });
            var box = document.createElement('div'); box.className = 'geo-group';
            var h = document.createElement('h3'); h.textContent = title; box.appendChild(h);
            var rows = document.createElement('div'); rows.className = 'geo-rows';
            keys.forEach(function (k) { rows.appendChild(chip(k, obj[k])); });
            box.appendChild(rows);
            return box;
          }
          var gr = group('Referrals from AI answers', g.referrers);
          var gb = group('AI crawler visits', g.bots);
          if (!gr && !gb) return;
          while (panel.firstChild) panel.removeChild(panel.firstChild);
          if (gr) panel.appendChild(gr);
          if (gb) panel.appendChild(gb);
          if (g.freshnessMin != null) {
            var f = document.createElement('p'); f.className = 'geo-fresh';
            f.textContent = 'Updated ' + (g.freshnessMin < 1 ? 'just now' : g.freshnessMin + 'm ago');
            panel.appendChild(f);
          }
        }).catch(function () {});
      } catch (e) {}
    })();
  </script>
</body></html>`;
}

function renderPressPage(trackId: string, origin: string): string {
  const title = titleFromSlug(trackId);
  // Canonical web-player URL is /<album>/<track>. A bare /<track> only works via
  // the top-level 301 rescue — link the real path directly so there's no hop
  // and no dead link if the rescue ever changes.
  const track = TRACK_BY_ID.get(trackId);
  const playerUrl = track ? `${origin}/${track.album}/${trackId}` : `${origin}/${trackId}`;
  return `<!doctype html><html lang="en"><head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover" />
<title>${title} — press kit · bZ</title>
<meta name="description" content="${title} by bZ — Newark hustle-gospel. Press kit + streaming links + sync availability." />
<meta property="og:title" content="${title} — press kit · bZ" />
<meta property="og:description" content="${title} by bZ — Newark hustle-gospel. Streaming + sync + booking." />
<meta property="og:image" content="${origin}/art/cover-${trackId}.jpg" />
<meta name="theme-color" content="#060610" />
<meta name="robots" content="noindex" />
<style>
  :root {
    --bg:#060610; --accent:#00E5FF; --ink:#f4f4ff;
    --mute:#a0a0c0; --line: rgba(255,255,255,0.08); --line-strong: rgba(255,255,255,0.14);
    --topbar-h: 56px;
  }
  *,*::before,*::after { box-sizing: border-box; }
  html,body { margin:0; padding:0; background: var(--bg); color: var(--ink); font-family: 'Sora', system-ui, -apple-system, sans-serif; line-height: 1.6; -webkit-font-smoothing: antialiased; }
  html { scroll-behavior: smooth; }
  ::selection { background: color-mix(in srgb, var(--accent) 55%, transparent); color: var(--bg); }

  /* Sticky top nav — Home + Player + Press index, all one tap */
  .topnav {
    position: sticky; top: 0; z-index: 20;
    display: flex; align-items: center; gap: 8px;
    padding: 10px 18px;
    background: linear-gradient(180deg, rgba(6,6,16,0.96), rgba(6,6,16,0.78));
    backdrop-filter: blur(18px) saturate(140%);
    -webkit-backdrop-filter: blur(18px) saturate(140%);
    border-bottom: 1px solid color-mix(in srgb, var(--accent) 16%, var(--line));
    min-height: var(--topbar-h);
  }
  .topnav__brand {
    display: inline-flex; align-items: center;
    text-decoration: none; color: var(--ink);
    padding: 0 6px; border-radius: 8px;
    transition: opacity 160ms ease, transform 140ms ease;
  }
  .topnav__brand:hover { opacity: 0.85; transform: translateY(-1px); }
  .topnav__brand-mark { display: block; height: 38px; width: auto; }
  .topnav__spacer { flex: 1 1 auto; }
  .topnav__link {
    display: inline-flex; align-items: center; gap: 6px;
    padding: 7px 13px; border-radius: 999px;
    border: 1px solid var(--line-strong);
    background: rgba(244,244,255,0.04);
    color: var(--ink); text-decoration: none;
    font-family: 'JetBrains Mono', monospace;
    font-size: 0.6rem; letter-spacing: 0.16em; text-transform: uppercase;
    transition: border-color 160ms ease, background 160ms ease, color 160ms ease, transform 140ms ease;
    white-space: nowrap;
  }
  .topnav__link:hover { border-color: color-mix(in srgb, var(--accent) 60%, transparent); color: var(--accent); transform: translateY(-1px); }
  .topnav__link--primary {
    background: var(--accent); color: var(--bg); border-color: var(--accent);
  }
  .topnav__link--primary:hover { background: color-mix(in srgb, var(--accent) 88%, white); color: var(--bg); }
  @media (max-width: 540px) { .topnav__link span { display: none; } .topnav__link { padding: 7px 10px; } }

  /* Reading-progress hairline */
  .progress { position: sticky; top: var(--topbar-h); height: 2px; z-index: 19; background: rgba(255,255,255,0.04); margin-top: -2px; }
  .progress__bar { height: 100%; background: linear-gradient(90deg, var(--accent), color-mix(in srgb, var(--accent) 60%, white)); transform-origin: 0 50%; transform: scaleX(0); transition: transform 100ms linear; box-shadow: 0 0 14px color-mix(in srgb, var(--accent) 60%, transparent); }

  .wrap { max-width: 820px; margin: 0 auto; padding: 36px 24px 80px; }

  /* Cinematic hero — cover as half-page backdrop with title overlay */
  .hero {
    position: relative;
    margin: 0 0 36px;
    border-radius: 20px;
    overflow: hidden;
    background: var(--bg);
    box-shadow: 0 28px 80px -22px color-mix(in srgb, var(--accent) 50%, transparent), 0 0 0 1px var(--line);
  }
  .hero__cover { position: absolute; inset: 0; z-index: 0; overflow: hidden; }
  .hero__cover img { width: 100%; height: 110%; object-fit: cover; filter: saturate(110%); transform: translateY(0); transition: transform 80ms linear; will-change: transform; }
  .hero__cover::after {
    content: ''; position: absolute; inset: 0;
    background: linear-gradient(180deg,
      rgba(6,6,16,0.0) 0%,
      rgba(6,6,16,0.45) 45%,
      rgba(6,6,16,0.95) 100%);
  }
  .hero__body {
    position: relative; z-index: 1;
    padding: 220px 28px 28px;
    display: flex; flex-direction: column; gap: 12px;
  }
  @media (min-width: 720px) { .hero__body { padding: 280px 36px 36px; } }
  .hero__eyebrow {
    display:inline-flex; align-items:center; gap:8px; align-self: flex-start;
    padding:5px 12px; border-radius:999px;
    border:1px solid color-mix(in srgb, var(--accent) 40%, var(--line));
    background: color-mix(in srgb, var(--accent) 10%, rgba(6,6,16,0.6));
    backdrop-filter: blur(8px);
    color: var(--accent);
    font-family: 'JetBrains Mono', monospace;
    font-size: 11px; letter-spacing: 0.24em; text-transform: uppercase;
  }
  .hero__title {
    margin: 0;
    font-size: clamp(2.2rem, 6vw, 4rem); font-weight: 900;
    line-height: 0.98; letter-spacing: -0.025em;
    text-shadow: 0 4px 28px rgba(0,0,0,0.7);
  }
  .hero__sub { margin: 0; color: rgba(244,244,255,0.78); font-size: 1.02rem; text-shadow: 0 2px 12px rgba(0,0,0,0.6); }
  .hero__cta { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 18px; align-items: center; }

  .preview-btn {
    appearance: none; display: inline-flex; align-items: center; gap: 10px;
    padding: 10px 18px 10px 12px; border: 0; border-radius: 999px;
    background: var(--accent); color: var(--bg);
    font-family: 'JetBrains Mono', monospace; font-size: 11px;
    letter-spacing: 0.18em; text-transform: uppercase; font-weight: 700;
    cursor: pointer;
    box-shadow: 0 10px 30px -12px color-mix(in srgb, var(--accent) 80%, transparent);
    transition: transform 140ms ease, box-shadow 200ms ease, background 160ms ease;
  }
  .preview-btn:hover { transform: translateY(-1px); box-shadow: 0 14px 36px -12px color-mix(in srgb, var(--accent) 90%, transparent); background: color-mix(in srgb, var(--accent) 88%, white); }
  .preview-btn:active { transform: translateY(0); }
  .preview-btn__icon {
    display: grid; place-items: center;
    width: 26px; height: 26px; border-radius: 50%;
    background: var(--bg); color: var(--accent);
  }
  .preview-btn.is-playing .preview-btn__icon svg { display: none; }
  .preview-btn.is-playing .preview-btn__icon::after {
    content: ''; display: block; width: 8px; height: 10px;
    border-left: 3px solid var(--accent); border-right: 3px solid var(--accent);
  }

  /* Drop-cap on the bio first letter */
  .bio::first-letter {
    float: left; font-family: 'Sora', sans-serif; font-weight: 900;
    font-size: 4.2em; line-height: 0.85;
    padding: 6px 12px 0 0; color: var(--accent);
    text-shadow: 0 0 22px color-mix(in srgb, var(--accent) 38%, transparent);
  }

  /* Related-tracks list */
  .related { display: grid; gap: 6px; margin: 0 0 32px; }
  .related a {
    display: grid; grid-template-columns: auto 1fr auto; gap: 12px;
    align-items: center; padding: 10px 14px;
    border-radius: 10px; border: 1px solid var(--line);
    background: rgba(244,244,255,0.025);
    color: var(--ink); text-decoration: none;
    transition: border-color 160ms ease, background 160ms ease, transform 140ms ease;
  }
  .related a:hover { border-color: color-mix(in srgb, var(--accent) 55%, transparent); background: color-mix(in srgb, var(--accent) 6%, transparent); transform: translateX(2px); }
  .related__num { font-family: 'JetBrains Mono', monospace; color: var(--mute); font-size: 11px; letter-spacing: 0.1em; min-width: 18px; }
  .related__title { font-weight: 600; }
  .related__arrow { color: var(--mute); transition: color 160ms ease, transform 140ms ease; }
  .related a:hover .related__arrow { color: var(--accent); transform: translateX(2px); }

  /* Metadata strip — compact mono-grid */
  .meta-grid {
    display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px;
    margin: 0 0 36px;
    padding: 18px 22px;
    border-radius: 14px;
    border: 1px solid var(--line);
    background: rgba(244,244,255,0.02);
  }
  @media (min-width: 720px) { .meta-grid { grid-template-columns: repeat(4, 1fr); } }
  .meta-grid > div { min-width: 0; }
  .meta-grid dt { color: var(--mute); font-family: 'JetBrains Mono', monospace; font-size: 10px; letter-spacing: 0.18em; text-transform: uppercase; margin-bottom: 3px; }
  .meta-grid dd { margin: 0; font-family: 'Sora', sans-serif; font-weight: 600; font-size: 0.95rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  h2 { font-size: 0.62rem; font-weight: 800; margin: 36px 0 14px; letter-spacing: 0.24em; text-transform: uppercase; color: var(--mute); font-family: 'JetBrains Mono', monospace; }
  h2:first-of-type { margin-top: 0; }
  .bio { font-size: 1.05rem; line-height: 1.7; color: rgba(244,244,255,0.92); }
  .bio em { color: var(--accent); font-style: normal; font-weight: 600; }

  .links { display: flex; flex-wrap: wrap; gap: 8px; margin: 0 0 28px; }
  .links a { display: inline-flex; align-items: center; gap: 6px; padding: 10px 16px; border-radius: 999px; border: 1px solid color-mix(in srgb, var(--accent) 30%, var(--line)); background: color-mix(in srgb, var(--accent) 5%, rgba(6,6,16,0.4)); color: var(--ink); text-decoration: none; font-family: 'JetBrains Mono', monospace; font-size: 11px; letter-spacing: 0.16em; text-transform: uppercase; transition: all 160ms ease; }
  .links a:hover { border-color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent); transform: translateY(-1px); }
  .links a--primary { background: var(--accent); color: var(--bg); border-color: var(--accent); }
  .links a--primary:hover { background: color-mix(in srgb, var(--accent) 88%, white); color: var(--bg); }

  .spotify-embed { margin: 0 0 28px; border-radius: 12px; overflow: hidden; min-height: 0; transition: min-height 240ms ease; }
  .spotify-embed:not(:empty) { min-height: 80px; }
  .spotify-embed iframe { display: block; border: 0; width: 100%; }

  .lyric-card { position: relative; padding: 26px 28px 24px 48px; border-radius: 14px; background: linear-gradient(180deg, color-mix(in srgb, var(--accent) 8%, transparent), color-mix(in srgb, var(--accent) 3%, transparent)); border-left: 3px solid var(--accent); font-family: 'Sora', sans-serif; font-style: italic; font-weight: 600; font-size: 1.12rem; line-height: 1.55; margin: 0 0 28px; color: var(--ink); }
  .lyric-card::before { content: '\\201C'; position: absolute; top: -10px; left: 14px; font-size: 3.4rem; font-family: 'Sora', sans-serif; font-style: normal; line-height: 1; color: var(--accent); opacity: 0.32; }

  .contact { padding: 22px 24px; border-radius: 14px; border: 1px solid var(--line); background: rgba(244,244,255,0.02); margin: 0 0 14px; }
  .contact a { color: var(--accent); text-decoration: none; border-bottom: 1px dotted color-mix(in srgb, var(--accent) 40%, transparent); }
  .contact a:hover { border-bottom-style: solid; }
  .contact__note { margin: 14px 0 0; color: var(--mute); font-size: 0.88rem; }

  footer { margin-top: 44px; padding-top: 22px; border-top: 1px solid var(--line); color: var(--mute); font-size: 0.82rem; display: flex; flex-wrap: wrap; gap: 10px 18px; align-items: baseline; }
  footer a { color: var(--accent); text-decoration: none; }
  footer a:hover { text-decoration: underline; }

  @media print {
    html,body { background: white !important; color: black !important; }
    .topnav, .progress { display: none !important; }
    .wrap { padding: 0; max-width: 100%; }
    .hero { box-shadow: none !important; border: 1px solid black !important; }
    .hero__cover::after { background: linear-gradient(180deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.4) 60%, rgba(255,255,255,0.9) 100%) !important; }
    .hero__title, .hero__sub { color: black !important; text-shadow: none !important; }
    .hero__eyebrow { background: white !important; color: black !important; border-color: black !important; }
    .meta-grid, .contact, .lyric-card { background: white !important; }
    .lyric-card { color: black !important; border-color: black !important; }
    .links a { background: white !important; color: black !important; border-color: black !important; }
    a { color: black !important; }
  }
</style>
</head>
<body>
<nav class="topnav" aria-label="Press kit nav">
  <a class="topnav__brand" href="${origin}/" aria-label="bZ home">
    <img class="topnav__brand-mark" src="${origin}/art/bz-icon.png" alt="bZ" width="160" height="108" />
  </a>
  <span class="topnav__spacer"></span>
  <a class="topnav__link" href="${origin}/" aria-label="Back to home">
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12 12 4l9 8"/><path d="M5 10v10h14V10"/></svg>
    <span>Home</span>
  </a>
  <a class="topnav__link" href="${origin}/press">
    <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h10"/></svg>
    <span>Press kit</span>
  </a>
  <a class="topnav__link topnav__link--primary" href="${playerUrl}">
    <svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"/></svg>
    <span>Play</span>
  </a>
</nav>
<div class="progress"><div class="progress__bar" id="progressBar"></div></div>

<main class="wrap">
  <section class="hero" aria-label="${title}">
    <div class="hero__cover">
      <img id="cover" src="/art/cover-${trackId}.jpg" onerror="this.onerror=null;this.src='/art/cover-panda-desiiignare.jpg';" alt="${title} cover" />
    </div>
    <div class="hero__body">
      <span class="hero__eyebrow">press kit · single</span>
      <h1 class="hero__title">${title}</h1>
      <p class="hero__sub" id="sub">A bZ single. Hustle-gospel · Newark NJ.</p>
      <div class="hero__cta">
        <button class="preview-btn" id="previewBtn" type="button" aria-label="Play 30-second preview">
          <span class="preview-btn__icon" id="previewIcon">
            <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor" aria-hidden="true"><polygon points="6 3 20 12 6 21 6 3"/></svg>
          </span>
          <span id="previewLabel">Preview · 30s</span>
        </button>
        <a class="topnav__link" href="${playerUrl}" style="background: rgba(6,6,16,0.7);">
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M9 7h8v8"/></svg>
          <span>Full track on bZ</span>
        </a>
      </div>
      <audio id="previewAudio" src="${origin}/audio/${trackId}.mp3" preload="none"></audio>
    </div>
  </section>

  <dl class="meta-grid">
    <div><dt>Artist</dt><dd>bZ (Brian Zalewski)</dd></div>
    <div><dt>Genre</dt><dd>Hustle-gospel · CHH</dd></div>
    <div><dt>Origin</dt><dd>Newark, NJ</dd></div>
    <div><dt>Label</dt><dd>Megabyte Labs</dd></div>
    <div><dt>Duration</dt><dd id="duration">—</dd></div>
    <div><dt>BPM</dt><dd id="bpm">—</dd></div>
    <div><dt>Key</dt><dd id="key">—</dd></div>
    <div><dt>Released</dt><dd>${new Date().getFullYear()}</dd></div>
  </dl>

  <h2>Stream + share</h2>
  <div class="links" id="links">
    <a href="#" id="lnk-spotify" class="links a--primary" target="_blank" rel="noopener">Spotify ↗</a>
    <a href="https://music.apple.com/search?term=bZ%20${encodeURIComponent(title)}" target="_blank" rel="noopener">Apple Music ↗</a>
    <a href="https://music.youtube.com/search?q=bZ+${encodeURIComponent(title)}" target="_blank" rel="noopener">YouTube Music ↗</a>
    <a href="${playerUrl}" target="_blank" rel="noopener">Web player ↗</a>
    <a href="${origin}/clip/${trackId}" target="_blank" rel="noopener">TikTok clip ↗</a>
  </div>
  <div class="spotify-embed" id="embed"></div>

  <section id="pressStory" hidden>
    <h2>The story behind &ldquo;${title}&rdquo;</h2>
    <p class="bio press-liner" id="pressLiner"></p>
  </section>

  <h2>About bZ</h2>
  <p class="bio">bZ is Brian Zalewski — full-stack engineer turned solo hustle-gospel artist out of Newark NJ. Six albums, fifty-plus tracks, Suno-assisted production. Christian-gangster ethic. Zero drug references. Family-reverent. Soup-kitchen serving. The grind and the gospel point the same direction. <em>Hard but holy.</em></p>

  <h2>Lyric excerpt</h2>
  <blockquote class="lyric-card" id="excerpt">Loading…</blockquote>

  <h2>More from bZ</h2>
  <div class="related" id="related"></div>

  <h2>Sync availability</h2>
  <p>Master + publishing controlled by the artist. Pre-cleared for sync (film, TV, ads, games) with one-stop licensing. Faith-positive cues welcome. Contact for fee + scope.</p>

  <h2>Contact + booking</h2>
  <div class="contact">
    <p style="margin:0;line-height:1.8;">
      <strong>Brian Zalewski</strong> · bZ<br/>
      <a href="mailto:brian@megabyte.space">brian@megabyte.space</a><br/>
      <a href="tel:+14696943696">+1 (469) 694-3696</a>
    </p>
    <p class="contact__note">Reply within 48 hours · NDA on request · Full kit at <a href="${origin}/press">/press</a></p>
  </div>

  <footer>
    <span>Generated ${new Date().toISOString().slice(0, 10)} · Print-ready (⌘P)</span>
    <a href="${origin}/press">All press kits ↗</a>
    <a href="${origin}/">${origin.replace('https://', '')} ↗</a>
  </footer>
</main>
<script>
const TRACK_ID = ${JSON.stringify(trackId)};
const ORIGIN = ${JSON.stringify(origin)};

// Scroll-progress hairline + parallax cover
const bar = document.getElementById('progressBar');
const coverImg = document.querySelector('.hero__cover img');
let ticking = false;
function tick() {
  ticking = false;
  const h = document.documentElement;
  const max = Math.max(1, h.scrollHeight - h.clientHeight);
  bar.style.transform = 'scaleX(' + Math.min(1, Math.max(0, h.scrollTop / max)) + ')';
  // Parallax: cover translates up at 30% of scroll speed (caps at -60px)
  if (coverImg) coverImg.style.transform = 'translateY(' + Math.max(-60, -h.scrollTop * 0.3) + 'px)';
}
addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(tick); } }, { passive: true });

// Preview button — plays first 30s of the local audio, with a play/pause toggle
const previewBtn = document.getElementById('previewBtn');
const previewAudio = document.getElementById('previewAudio');
const previewLabel = document.getElementById('previewLabel');
let previewTimer = null;
previewBtn?.addEventListener('click', () => {
  if (!previewAudio) return;
  if (previewAudio.paused) {
    previewAudio.currentTime = 0;
    previewAudio.play().catch(() => { previewLabel.textContent = 'Preview unavailable'; });
    previewBtn.classList.add('is-playing');
    previewLabel.textContent = 'Pause preview';
    previewTimer = setTimeout(() => { previewAudio.pause(); }, 30000);
  } else {
    previewAudio.pause();
  }
});
previewAudio?.addEventListener('pause', () => {
  previewBtn.classList.remove('is-playing');
  previewLabel.textContent = 'Preview · 30s';
  if (previewTimer) clearTimeout(previewTimer);
});
previewAudio?.addEventListener('ended', () => {
  previewBtn.classList.remove('is-playing');
  previewLabel.textContent = 'Preview · 30s';
});

// Related tracks — fetch the catalog manifest and pick 4 sibling tracks
// from the same album (or random from catalog if no album mate).
async function loadRelated() {
  try {
    const r = await fetch('/tracks.json');
    if (!r.ok) return;
    const all = await r.json();
    const me = all.find(t => t.id === TRACK_ID);
    let pool = [];
    if (me && me.album) pool = all.filter(t => t.album === me.album && t.id !== TRACK_ID);
    if (pool.length < 4) {
      const extras = all.filter(t => t.id !== TRACK_ID && !pool.includes(t)).slice(0, 4 - pool.length);
      pool = [...pool, ...extras];
    }
    pool = pool.slice(0, 4);
    const host = document.getElementById('related');
    if (!host) return;
    host.innerHTML = pool.map((t, i) => {
      const num = String(i + 1).padStart(2, '0');
      return '<a href="' + ORIGIN + '/press/' + t.id + '">' +
        '<span class="related__num">' + num + '</span>' +
        '<span class="related__title">' + t.title + '</span>' +
        '<svg class="related__arrow" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 5l7 7-7 7"/></svg>' +
      '</a>';
    }).join('');
  } catch {}
}
loadRelated();

// The story behind this track — surface the grounded AI liner note (the
// editorial angle an editor/playlister wants for an EPK). Reuses /api/liner
// (Workers AI 70B, grounded, KV-cached); textContent-filled (Trusted-Types
// safe), fail-soft — the kit stands if it's cold or errors.
async function loadLiner() {
  try {
    const r = await fetch(ORIGIN + '/api/liner?track=' + encodeURIComponent(TRACK_ID));
    if (!r.ok) return;
    const d = await r.json();
    if (!d || !d.liner) return;
    const el = document.getElementById('pressLiner');
    const sec = document.getElementById('pressStory');
    if (!el || !sec) return;
    el.textContent = d.liner;
    sec.hidden = false;
  } catch {}
}
loadLiner();

async function loadMeta() {
  try {
    const r = await fetch('/api/spotify/track?title=' + encodeURIComponent(${JSON.stringify(title)}));
    if (r.ok) {
      const d = await r.json();
      if (d.spotifyUrl) document.getElementById('lnk-spotify').href = d.spotifyUrl;
      if (d.albumName) document.getElementById('sub').textContent = 'from ' + d.albumName + ' · bZ';
      if (d.durationMs) {
        const m = Math.floor(d.durationMs / 60000), s = Math.floor((d.durationMs % 60000) / 1000).toString().padStart(2, '0');
        document.getElementById('duration').textContent = m + ':' + s;
      }
      if (d.id) {
        document.getElementById('embed').innerHTML =
          '<iframe src="https://open.spotify.com/embed/track/' + d.id + '?utm_source=press" height="80" allowfullscreen allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>';
      }
    }
  } catch {}
  try {
    const r2 = await fetch('/lyrics/' + TRACK_ID + '.json');
    if (r2.ok) {
      const b = await r2.json();
      if (b.lines && b.lines.length) {
        const mid = Math.floor(b.lines.length / 2);
        const excerpt = b.lines.slice(mid, mid + 4).map(l => l.text).join(' / ');
        document.getElementById('excerpt').textContent = '"' + excerpt + '"';
      }
    }
  } catch {
    document.getElementById('excerpt').textContent = '[lyrics pending]';
  }
}
loadMeta();
</script>
</body></html>`;
}

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    try {
      return await handleFetch(request, env, ctx, url);
    } catch (err) {
      // Capture every uncaught worker error with request context, then re-throw
      // so Sentry's own instrumentation + the platform's default 500 still fire.
      Sentry.captureException(err, {
        tags: { route: url.pathname, method: request.method },
        extra: { url: request.url }
      });
      throw err;
    }
  }
};

    // Legacy-domain consolidation — music.megabyte.space + bzmusic.win (and the
    // www.bz.rocks host) 301 → canonical https://bz.rocks, preserving path +
    // query so every old link, share card, and search-index entry still lands.
    // Runs before all other routing; these hosts reach the worker only to be
    // redirected (see wrangler.toml routes + LEGACY_HOSTS).
    if (LEGACY_HOSTS.has(url.hostname)) {
      const dest = new URL(url.pathname + url.search, 'https://bz.rocks');
      return new Response(null, {
        status: 301,
        headers: {
          Location: dest.toString(),
          'Cache-Control': 'public, max-age=3600',
          'X-Content-Type-Options': 'nosniff'
        }
      });
    }

    // #10 GEO — count AI referrals + AI-crawler fetches. Gated to GET page
    // requests (no /api, no assets, no file-extension paths) so sub-resources
    // don't inflate it; detectGeoSource returns null for ordinary traffic, so a
    // KV write fires ONLY on an AI-matched hit (writes bounded by AI-traffic
    // volume — tiny on a personal site). waitUntil → zero added latency.
    // Cost: ~2 KV writes/matched-hit × low AI-hit volume ≈ well under 1K/day free.
    if (
      request.method === 'GET' &&
      !url.pathname.startsWith('/api/') &&
      !url.pathname.startsWith('/assets/') &&
      !/\.[a-z0-9]{2,5}$/i.test(url.pathname)
    ) {
      const geo = detectGeoSource(request);
      if (geo) {
        ctx.waitUntil(
          Promise.all([
            bumpCounter(env.COUNTERS, `geo:${geo.kind}:${geo.source}`),
            env.COUNTERS.put('geo:last', String(Date.now()))
          ]).then(() => undefined)
        );
      }
    }

    // Consolidated content pages — Process / Theology / Support / Connect were
    // merged into /about (2026-06-09). 301 the retired slugs so old links, search
    // index entries, and direct navigation all land on the hub.
    const RETIRED_PAGES = new Set(['/process', '/theology', '/support', '/contact', '/connect']);
    const cleanPath = url.pathname.replace(/\/+$/, '') || '/';
    if (RETIRED_PAGES.has(cleanPath)) {
      return new Response(null, {
        status: 301,
        headers: { Location: `${url.origin}/about`, 'Cache-Control': 'no-store' }
      });
    }

    // Bare track-slug rescue — a single-segment path that is a TRACK id (not an
    // album, not a content page) is a truncated or legacy link, e.g. someone
    // shared /other-side-of-the-fall instead of the canonical /<album>/<track>.
    // 301 it to the real track page so the link works instead of soft-404ing.
    const bareSlug = cleanPath.slice(1);
    if (/^[a-z0-9-]+$/.test(bareSlug) && !ALBUM_BY_ID.has(bareSlug) && TRACK_BY_ID.has(bareSlug)) {
      const track = TRACK_BY_ID.get(bareSlug)!;
      return new Response(null, {
        status: 301,
        headers: { Location: `${url.origin}/${track.album}/${track.id}`, 'Cache-Control': 'no-store' }
      });
    }

    // Moved-track rescue — a /<album>/<track> path where the track exists but now
    // lives on a DIFFERENT album (e.g. hobbit-kettle-fire moved wormhole →
    // hobbit-passover) 301s to its current canonical album so old links + search
    // index entries follow the move instead of soft-404ing on the stale album.
    const segs = cleanPath.slice(1).split('/');
    if (segs.length === 2 && ALBUM_BY_ID.has(segs[0]) && TRACK_BY_ID.has(segs[1])) {
      const track = TRACK_BY_ID.get(segs[1])!;
      if (track.album !== segs[0]) {
        return new Response(null, {
          status: 301,
          headers: { Location: `${url.origin}/${track.album}/${track.id}`, 'Cache-Control': 'no-store' }
        });
      }
    }

    // ── AVIF content-negotiation for cover art ──────────────────────────────
    // Covers are 1200×1200 JPEG (~145KB). An AVIF sibling (~52% smaller, no
    // visible quality loss — generated by scripts/gen-cover-avif.mjs) is served
    // to the 94%+ of browsers that Accept image/avif, transparently: every
    // <img src="/art/x.jpg"> — the static grid covers AND the JS-swapped
    // transport/np-panel/cast covers — gets the smaller file with ZERO markup
    // changes. Falls through to the JPEG when AVIF isn't accepted or no sibling
    // exists. The Worker runs per-request (run_worker_first), so the negotiation
    // is always fresh; Vary: Accept keeps any shared cache correct per-variant.
    if (
      request.method === 'GET' &&
      /^\/art\/.+\.jpe?g$/i.test(url.pathname) &&
      (request.headers.get('Accept') || '').includes('image/avif')
    ) {
      const avifPath = url.pathname.replace(/\.jpe?g$/i, '.avif');
      const avifRes = await env.ASSETS.fetch(new Request(`${url.origin}${avifPath}`, { method: 'GET' }));
      if (avifRes.ok && (avifRes.headers.get('Content-Type') || '').includes('image/avif')) {
        const headers = new Headers(avifRes.headers);
        headers.set('Content-Type', 'image/avif');
        headers.set('Vary', 'Accept');
        headers.set('Cache-Control', 'public, max-age=2592000, immutable');
        return new Response(avifRes.body, { status: 200, headers });
      }
      // AVIF sibling missing/unservable → fall through to the JPEG.
    }

    if (url.pathname === '/feed.xml' || url.pathname === '/rss.xml') {
      return new Response(buildRssFeed(url.origin), {
        headers: {
          ...SECURITY_HEADERS,
          'Content-Type': 'application/rss+xml; charset=utf-8',
          'Cache-Control': 'public, max-age=3600'
        }
      });
    }

    if (url.pathname === '/llms.txt') {
      return new Response(buildLlmsTxt(url.origin), {
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=3600',
          'X-Content-Type-Options': 'nosniff'
        }
      });
    }

    // #3 "bZ in chat" — Model Context Protocol server (Streamable HTTP + MCP
    // Apps). Lets ChatGPT / Claude search + explore the catalog with a playable
    // widget. Read-only + public → no auth. Own module so the hot router stays lean.
    if (url.pathname === '/mcp') {
      return handleMcp(request);
    }

    if (url.pathname === '/health') {
      return Response.json({
        status: 'ok',
        service: 'panda-desiiignare',
        timestamp: new Date().toISOString()
      });
    }

    if (url.pathname.startsWith('/api/')) {
      const ip = request.headers.get('CF-Connecting-IP') || 'unknown';

      if (url.pathname === '/api/oembed' && request.method === 'GET') {
        const target = url.searchParams.get('url') || '';
        const format = (url.searchParams.get('format') || 'json').toLowerCase();
        // Resolve oEmbed targets across four URL shapes:
        //   /<album>                       — album-level (full tracklist embed)
        //   /<album>/<track>               — single track on its canonical page
        //   /embed/<album>                 — direct album embed link
        //   /embed/<album>/<track>         — direct track-in-album embed link
        // Single-segment paths under `/embed/` could be EITHER an album slug
        // (preferred — older share links) OR a bare track slug (legacy). We
        // prefer album first so newly-minted album share cards Just Work, and
        // fall through to track-lookup so historical track-only embeds still
        // resolve.
        let parsed: URL;
        try {
          parsed = new URL(target);
        } catch {
          return jsonResponse({ error: 'invalid_url' }, 400);
        }
        if (!ALLOWED_HOSTS.has(parsed.host)) return jsonResponse({ error: 'foreign_url' }, 404);
        const embedAlbumTrack = parsed.pathname.match(/^\/embed\/([a-z0-9-]+)\/([a-z0-9-]+)\/?$/);
        const embedSingle = parsed.pathname.match(/^\/embed\/([a-z0-9-]{1,80})\/?$/);
        const canonAlbumTrack = parsed.pathname.match(/^\/([a-z0-9-]+)\/([a-z0-9-]+)\/?$/);
        const canonAlbum = parsed.pathname.match(/^\/([a-z0-9-]{1,80})\/?$/);

        type Resolved =
          | { kind: 'track'; trackId: string; albumId: string }
          | { kind: 'album'; albumId: string };
        let resolved: Resolved | null = null;
        if (embedAlbumTrack) {
          const [, albumId, trackId] = embedAlbumTrack;
          const track = TRACK_BY_ID.get(trackId);
          if (track && track.album === albumId) resolved = { kind: 'track', trackId, albumId };
        } else if (canonAlbumTrack && !embedSingle) {
          const [, albumId, trackId] = canonAlbumTrack;
          const track = TRACK_BY_ID.get(trackId);
          if (track && track.album === albumId) resolved = { kind: 'track', trackId, albumId };
        } else if (embedSingle) {
          const slug = embedSingle[1];
          if (ALBUM_BY_ID.has(slug)) resolved = { kind: 'album', albumId: slug };
          else if (TRACK_BY_ID.has(slug)) {
            const track = TRACK_BY_ID.get(slug)!;
            resolved = { kind: 'track', trackId: slug, albumId: track.album };
          }
        } else if (canonAlbum) {
          const slug = canonAlbum[1];
          if (ALBUM_BY_ID.has(slug)) resolved = { kind: 'album', albumId: slug };
        }
        if (!resolved) return jsonResponse({ error: 'unknown_target' }, 404);

        // Album embeds render a fuller card (cover + tracklist + transport),
        // so default to a taller iframe unless the consumer asked for tighter.
        const defaultHeight = resolved.kind === 'album' ? 240 : 160;
        const maxwidth = Math.min(Number(url.searchParams.get('maxwidth')) || 480, 1200);
        const maxheight = Math.min(Number(url.searchParams.get('maxheight')) || defaultHeight, 600);

        let embedUrl: string;
        let audioUrl: string;
        let thumbnail: string;
        let oeTitle: string;
        if (resolved.kind === 'track') {
          const track = TRACK_BY_ID.get(resolved.trackId)!;
          embedUrl = `https://bz.rocks/embed/${resolved.albumId}/${resolved.trackId}`;
          audioUrl = `https://bz.rocks${track.file}`;
          thumbnail = `https://bz.rocks/og/track-${resolved.trackId}.jpg`;
          oeTitle = `${track.title} — bZ`;
        } else {
          const album = ALBUM_BY_ID.get(resolved.albumId)!;
          embedUrl = `https://bz.rocks/embed/${resolved.albumId}`;
          const firstTrackId = album.trackIds[0];
          const firstTrack = firstTrackId ? TRACK_BY_ID.get(firstTrackId) : null;
          audioUrl = firstTrack ? `https://bz.rocks${firstTrack.file}` : '';
          thumbnail = `https://bz.rocks${album.cover}`;
          oeTitle = `${album.name} — bZ`;
        }
        const html = `<iframe src="${escapeHtmlAttr(embedUrl)}" width="${maxwidth}" height="${maxheight}" frameborder="0" scrolling="no" allow="autoplay; encrypted-media" allowfullscreen title="${escapeHtmlAttr(oeTitle)}"></iframe>`;
        const payload: Record<string, unknown> = {
          version: '1.0',
          type: 'rich',
          provider_name: 'bZ — bz.rocks',
          provider_url: 'https://bz.rocks',
          title: oeTitle,
          author_name: 'bZ',
          author_url: 'https://bz.rocks',
          html,
          width: maxwidth,
          height: maxheight,
          thumbnail_url: thumbnail,
          thumbnail_width: 1200,
          thumbnail_height: resolved.kind === 'album' ? 1200 : 630,
          cache_age: 86400
        };
        if (audioUrl) payload.audio_url = audioUrl;
        if (format === 'xml') {
          const xml = `<?xml version="1.0" encoding="utf-8"?>\n<oembed>\n${Object.entries(payload)
            .map(([k, v]) => `  <${k}>${escapeXmlText(String(v))}</${k}>`)
            .join('\n')}\n</oembed>`;
          return new Response(xml, {
            status: 200,
            headers: {
              'Content-Type': 'text/xml; charset=utf-8',
              'Cache-Control': 'public, max-age=3600',
              'Access-Control-Allow-Origin': '*'
            }
          });
        }
        return new Response(JSON.stringify(payload), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=3600',
            'Access-Control-Allow-Origin': '*'
          }
        });
      }

      // Health probe — used by uptime checks, deploy verification, and the
      // /api/health route in `wrangler.toml`'s allowlist. Reports KV
      // reachability + worker version + UTC time for log correlation.
      if (url.pathname === '/api/health' || url.pathname === '/health') {
        let kvOk = false;
        try {
          await env.COUNTERS.get('health-probe');
          kvOk = true;
        } catch {
          kvOk = false;
        }
        return jsonResponse(
          {
            status: kvOk ? 'ok' : 'degraded',
            kv: kvOk ? 'ok' : 'fail',
            ai: env.AI ? 'workers-ai' : 'missing',
            push: env.VAPID_PUBLIC_KEY ? 'configured' : 'missing',
            listmonk: env.LISTMONK_API_TOKEN ? 'configured' : 'missing',
            ai_gateway: env.CF_AI_GATEWAY_SLUG || 'direct',
            time: new Date().toISOString()
          },
          kvOk ? 200 : 503,
          { 'Cache-Control': 'no-store' }
        );
      }

      // Client-side error tunnel — observability.ts POSTs here on
      // pageerror + unhandledrejection. Worker forwards the event envelope
      // to Sentry's ingest API so the DSN never leaks to the browser.
      // Rate-limited per IP to prevent log floods from a runaway client.
      if (url.pathname === '/api/error' && request.method === 'POST') {
        if (!env.SENTRY_DSN) return new Response(null, { status: 204 });
        if (await rateLimitedCount(env.COUNTERS, ip, 'err', 'minute', 30, 60)) {
          return new Response(null, { status: 204 });
        }
        try {
          const body = await request.text();
          const parsed = JSON.parse(body) as {
            message?: string;
            stack?: string;
            type?: string;
            url?: string;
          };
          if (
            typeof parsed.message === 'string' &&
            /ResizeObserver loop (?:completed with undelivered notifications|limit exceeded)|Object Not Found Matching Id:\d+|^Script error\.?$/i.test(
              parsed.message.trim()
            )
          ) {
            return new Response(null, { status: 204 });
          }
          // Parse DSN: https://<public>@<host>/<project_id>
          const m = env.SENTRY_DSN.match(/^https:\/\/([^@]+)@([^/]+)\/(\d+)$/);
          if (m) {
            const [, key, host, projectId] = m;
            const event = {
              event_id: crypto.randomUUID().replace(/-/g, ''),
              timestamp: Date.now() / 1000,
              platform: 'javascript',
              logger: 'browser',
              level: 'error',
              message: parsed.message?.slice(0, 1000) || 'unknown',
              exception: parsed.stack
                ? {
                    values: [
                      {
                        type: parsed.type || 'Error',
                        value: parsed.message?.slice(0, 1000),
                        stacktrace: {
                          frames: [
                            { filename: parsed.url, function: parsed.stack.split('\n')[0]?.slice(0, 200) }
                          ]
                        }
                      }
                    ]
                  }
                : undefined,
              request: {
                url: parsed.url,
                headers: { 'User-Agent': request.headers.get('user-agent') || '' }
              },
              tags: { runtime: 'browser', route: new URL(parsed.url || 'https://x/').pathname }
            };
            ctx.waitUntil(
              fetch(`https://${host}/api/${projectId}/store/`, {
                method: 'POST',
                headers: {
                  'content-type': 'application/json',
                  'X-Sentry-Auth': `Sentry sentry_version=7, sentry_key=${key}, sentry_client=music-megabyte-space/1.0`
                },
                body: JSON.stringify(event)
              }).catch(() => {})
            );
          }
        } catch {
          /* swallow — never let error reporting throw */
        }
        return new Response(null, { status: 204 });
      }

      // Web Vitals sink — observability.ts POSTs LCP/INP/CLS/TTFB once on
      // pagehide via sendBeacon. We aggregate per-route counts in KV with
      // a rolling 1-day window so /api/stats can surface RUM data later.
      if (url.pathname === '/api/vitals' && request.method === 'POST') {
        try {
          const body = await request.text();
          if (body.length < 2048) {
            await env.COUNTERS.put(`vitals:${Date.now()}:${ip.slice(0, 8)}`, body, { expirationTtl: 86400 });
          }
        } catch {
          /* swallow */
        }
        return new Response(null, { status: 204 });
      }

      // GET /api/vitals — aggregate the collected RUM (write-only until now) into
      // p75 Core Web Vitals by route group. The field-data answer to "is LCP/INP
      // actually bad for real users?" — headless probes are unreliable for
      // audio/modal/deeplink pages (a track-page LCP read 0 in headless while the
      // page paints fine). Aggregated only (no UA/IP/raw rows) → safe to expose;
      // edge-cached 5m to bound the KV reads.
      if (url.pathname === '/api/vitals' && request.method === 'GET') {
        const cache = (caches as unknown as { default: Cache }).default;
        const cacheKey = new Request(`${url.origin}/api/vitals`, { method: 'GET' });
        const hit = await cache.match(cacheKey);
        if (hit) return hit;
        const listed = await env.COUNTERS.list({ prefix: 'vitals:', limit: 1000 });
        const keys = listed.keys
          .map(k => k.name)
          .sort()
          .reverse()
          .slice(0, 300); // most-recent first; cap reads for cost
        const rows: Array<Record<string, unknown>> = [];
        await Promise.all(
          keys.map(async k => {
            const v = await env.COUNTERS.get(k);
            if (!v) return;
            try {
              rows.push(JSON.parse(v) as Record<string, unknown>);
            } catch {
              /* skip malformed */
            }
          })
        );
        const routeGroup = (p: string): string => {
          if (!p || p === '/') return 'home';
          const segs = p.split('/').filter(Boolean);
          return segs.length >= 2 ? 'track' : 'album-or-page';
        };
        const METRICS = ['lcp', 'inp', 'cls', 'ttfb'] as const;
        const p75 = (arr: number[]): number | null => {
          if (!arr.length) return null;
          const s = [...arr].sort((a, b) => a - b);
          const idx = Math.max(0, Math.min(s.length - 1, Math.ceil(0.75 * s.length) - 1));
          return Math.round(s[idx]! * 1000) / 1000;
        };
        const agg = (subset: typeof rows): Record<string, { p75: number | null; n: number }> => {
          const out: Record<string, { p75: number | null; n: number }> = {};
          for (const m of METRICS) {
            const vals = subset.map(r => r[m]).filter((x): x is number => typeof x === 'number');
            out[m] = { p75: p75(vals), n: vals.length };
          }
          return out;
        };
        const byRoute: Record<string, unknown> = {};
        for (const g of ['home', 'album-or-page', 'track']) {
          byRoute[g] = agg(rows.filter(r => routeGroup(String(r.url ?? '')) === g));
        }
        // Field attribution: which interaction elements drive the SLOW (>200ms)
        // INP, ranked by frequency + their p75 — so the next INP fix targets the
        // real culprit, not a lab guess (empty until the new beacons accumulate).
        const inpByTarget = new Map<string, number[]>();
        for (const r of rows) {
          const inp = typeof r.inp === 'number' ? r.inp : null;
          if (inp == null || inp <= 200) continue;
          const t = typeof r.inpt === 'string' && r.inpt ? r.inpt : '(unlabeled)';
          const arr = inpByTarget.get(t) ?? [];
          arr.push(inp);
          inpByTarget.set(t, arr);
        }
        const slowInteractions = [...inpByTarget.entries()]
          .map(([target, vals]) => ({ target, n: vals.length, p75: p75(vals) }))
          .sort((a, b) => b.n - a.n)
          .slice(0, 12);
        // Phase breakdown of the slow (>200ms) interactions — the FIELD answer to
        // "input-delay vs processing vs presentation" (single-frame INP is too
        // noisy to measure in a headless lab). Tells us where INP time actually
        // goes in the wild + whether the viz interaction-yield cut presentation.
        const slowRows = rows.filter(r => typeof r.inp === 'number' && (r.inp as number) > 200);
        const phaseVals = {
          inputDelay: [] as number[],
          processing: [] as number[],
          presentation: [] as number[]
        };
        const byType = new Map<string, number>();
        for (const r of slowRows) {
          if (typeof r.inpd === 'number') phaseVals.inputDelay.push(r.inpd);
          if (typeof r.inpp === 'number') phaseVals.processing.push(r.inpp);
          if (typeof r.inpz === 'number') phaseVals.presentation.push(r.inpz);
          const n = typeof r.inpn === 'string' && r.inpn ? r.inpn : '(none)';
          byType.set(n, (byType.get(n) ?? 0) + 1);
        }
        const phaseP75 = {
          inputDelay: p75(phaseVals.inputDelay),
          processing: p75(phaseVals.processing),
          presentation: p75(phaseVals.presentation)
        };
        const dominantPhase =
          (['inputDelay', 'processing', 'presentation'] as const)
            .map(k => ({ k, v: phaseP75[k] ?? 0 }))
            .sort((a, b) => b.v - a.v)[0]?.k ?? null;
        const inpTypes = [...byType.entries()]
          .map(([type, n]) => ({ type, n }))
          .sort((a, b) => b.n - a.n)
          .slice(0, 6);
        // Freshness — so a consumer can SEE whether this reflects CURRENT reality or a
        // STALE window. A low-traffic site goes hours with no new beacon, and the KV
        // aggregate then describes OLD sessions; without this signal that stale data
        // reads as "now" and misleads CWV decisions (newest/oldest from each beacon ts).
        const tss = rows
          .map(r => (typeof r.ts === 'number' ? (r.ts as number) : null))
          .filter((x): x is number => x != null && x > 0);
        const nowMs = Date.now();
        const newestAgeMin = tss.length ? Math.round((nowMs - Math.max(...tss)) / 60000) : null;
        const oldestAgeMin = tss.length ? Math.round((nowMs - Math.min(...tss)) / 60000) : null;
        const fresh = newestAgeMin != null && newestAgeMin <= 120; // a beacon within 2h
        const payload = {
          window: '24h',
          samples: rows.length,
          fresh,
          freshness: { newestAgeMin, oldestAgeMin, samples: tss.length },
          note:
            'p75 per metric; lcp/inp/ttfb in ms, cls unitless. CWV targets: LCP<=2500, INP<=200, CLS<=0.1.' +
            (fresh ? '' : ' STALE: newest sample >2h old (low traffic) — do NOT read as current.'),
          overall: agg(rows),
          byRoute,
          slowInteractions,
          inpPhases: { p75: phaseP75, dominant: dominantPhase, n: slowRows.length },
          inpTypes
        };
        const resp = jsonResponse(payload, 200, { 'Cache-Control': 'public, max-age=300' }, request);
        ctx.waitUntil(cache.put(cacheKey, resp.clone()));
        return resp;
      }

      // Public CSP-report sink. CSP-RO + future enforcing CSP can POST here.
      // Logged via Workers Tracing (auto-spans every fetch), retained 7 days
      // by KV with a per-violation key (hashed). Cheap, non-blocking.
      if (url.pathname === '/api/csp-report' && request.method === 'POST') {
        try {
          const body = await request.text();
          if (body && body.length < 8192) {
            const hash = await sha256Hex(body);
            // 1-day dedup so the same violation only writes once per IP.
            const dedupKey = `csp:${ip}:${hash.slice(0, 16)}`;
            if (!(await env.COUNTERS.get(dedupKey))) {
              await env.COUNTERS.put(`csp-log:${Date.now()}:${hash.slice(0, 8)}`, body, {
                expirationTtl: 604800
              });
              await env.COUNTERS.put(dedupKey, '1', { expirationTtl: 86400 });
            }
          }
        } catch {
          /* swallow — never fail the CSP report channel */
        }
        return new Response(null, { status: 204 });
      }

      // Always-fresh AI "state of the catalog" read — thin KV reader so the
      // /stats page can fill it client-side (bypassing the HTML edge cache). The
      // generation lives in renderStatsPage's waitUntil (70B, grounded); this
      // just serves the cached value. Fail-soft {insight:''}. Edge-cache 5m.
      if (url.pathname === '/api/stats-insight' && request.method === 'GET') {
        const insight = (await env.COUNTERS.get('stats-insight#v3')) || '';
        return jsonResponse({ insight }, 200, { 'Cache-Control': 'public, max-age=300' }, request);
      }

      // #10 GEO — aggregated AI-discovery counts (referrals + crawler fetches).
      // Fixed source set → parallel reads, not a KV list scan. Aggregated-only
      // (no PII), 60s edge cache, + a freshness signal so a quiet window reads as
      // stale rather than silently "current" (per real-time-data-no-manual-refresh).
      if (url.pathname === '/api/geo' && request.method === 'GET') {
        const edge = (caches as unknown as { default: Cache }).default;
        const cacheKey = new Request(`${url.origin}/api/geo`, { method: 'GET' });
        const hit = await edge.match(cacheKey);
        if (hit) return hit;
        const [refCounts, botCounts, lastRaw] = await Promise.all([
          Promise.all(GEO_REFERRER_SOURCES.map(s => readCount(env.COUNTERS, `geo:ref:${s}`))),
          Promise.all(GEO_BOT_SOURCES.map(s => readCount(env.COUNTERS, `geo:bot:${s}`))),
          env.COUNTERS.get('geo:last')
        ]);
        const referrers: Record<string, number> = {};
        GEO_REFERRER_SOURCES.forEach((s, i) => {
          if (refCounts[i] > 0) referrers[s] = refCounts[i];
        });
        const bots: Record<string, number> = {};
        GEO_BOT_SOURCES.forEach((s, i) => {
          if (botCounts[i] > 0) bots[s] = botCounts[i];
        });
        const lastMs = lastRaw ? Number(lastRaw) : 0;
        const body = {
          referrers,
          bots,
          totalReferrals: Object.values(referrers).reduce((a, b) => a + b, 0),
          totalBotHits: Object.values(bots).reduce((a, b) => a + b, 0),
          lastSeen: lastMs || null,
          freshnessMin: lastMs ? Math.round((Date.now() - lastMs) / 60000) : null
        };
        const res = Response.json(body, {
          headers: { ...SECURITY_HEADERS, 'Cache-Control': 'public, max-age=60' }
        });
        ctx.waitUntil(edge.put(cacheKey, res.clone()));
        return res;
      }

      if (url.pathname === '/api/stats' && request.method === 'GET') {
        // Edge-cache the whole snapshot for 60s. Without this, every visitor
        // triggered ~120 sequential KV reads (one play+share per track) on the
        // cold path — the multi-second Aeon's Choice delay. The cache key is
        // origin-only so all visitors share one warm copy; counters are
        // approximate-by-design so 60s staleness is fine.
        const edge = (caches as unknown as { default: Cache }).default;
        const cacheKey = new Request(`${url.origin}/api/stats`, { method: 'GET' });
        const hit = await edge.match(cacheKey);
        if (hit) return hit;
        // Read all per-track counters in PARALLEL (batched under the subrequest
        // cap) rather than serially — the old loop over ~168 tracks × 2 KV reads
        // made the cold path ~9s (hiding behind the 15s edge cache isn't a fix).
        const out: Record<string, { plays: number; shares: number }> = {};
        const statIds = [...TRACK_BY_ID.keys()];
        const STAT_CHUNK = 60;
        for (let i = 0; i < statIds.length; i += STAT_CHUNK) {
          const batch = await Promise.all(
            statIds.slice(i, i + STAT_CHUNK).map(async id => {
              const [p, s] = await Promise.all([
                readCount(env.COUNTERS, `play:${id}`),
                readCount(env.COUNTERS, `share:${id}`)
              ]);
              return [id, p, s] as const;
            })
          );
          for (const [id, p, s] of batch) {
            if (p || s) out[id] = { plays: p, shares: s };
          }
        }
        // 15s edge cache (was 60s) so every browser converges on the same global
        // counts within seconds — still cheap (one warm snapshot shared per colo).
        const resp = jsonResponse({ tracks: out }, 200, { 'Cache-Control': 'public, max-age=15' }, request);
        ctx.waitUntil(edge.put(cacheKey, resp.clone()));
        // SSR ranking: cache the global-popularity order (plays + 3×shares) to KV
        // so the homepage <head> can inject window.__AEON_SSR for a correct
        // first-paint order (incl. first-time visitors with no localStorage). The
        // client refines this with its local signals once it boots. This IS the
        // recommendation engine refreshing the server-side ranking live.
        // Mirror the client's aiPicks() global:shares weighting (0.40:0.15 →
        // 0.73:0.27 of the server-available signals), normalized, so the SSR
        // first-paint order matches the order the client converges to once
        // /api/stats loads — no visible re-shuffle. (completion/local/recency are
        // client-only signals the client layers on afterward.)
        const maxP = Math.max(1, ...Object.values(out).map(v => v.plays));
        const maxS = Math.max(1, ...Object.values(out).map(v => v.shares));
        const rankedIds = Object.entries(out)
          .map(([id, v]) => [id, (v.plays / maxP) * 0.73 + (v.shares / maxS) * 0.27] as const)
          .sort((a, b) => b[1] - a[1])
          .map(([id]) => id);
        ctx.waitUntil(env.COUNTERS.put('aeon:ranking', JSON.stringify(rankedIds), { expirationTtl: 3600 }));
        return resp;
      }

      const playMatch = url.pathname.match(/^\/api\/play\/([a-z0-9-]{1,80})$/);
      if (playMatch && request.method === 'POST') {
        const id = playMatch[1];
        if (!VALID_TRACK_ID.test(id) || !TRACK_BY_ID.has(id))
          return jsonResponse({ error: 'unknown_track' }, 404);
        if (await rateLimited(env.COUNTERS, ip, 'play', id, 1800)) {
          return jsonResponse({ plays: await readCount(env.COUNTERS, `play:${id}`), throttled: true });
        }
        const plays = await bumpCounter(env.COUNTERS, `play:${id}`);
        return jsonResponse({ plays });
      }

      const shareMatch = url.pathname.match(/^\/api\/share\/([a-z0-9-]{1,80})$/);
      if (shareMatch && request.method === 'POST') {
        const id = shareMatch[1];
        if (!VALID_TRACK_ID.test(id) || !TRACK_BY_ID.has(id))
          return jsonResponse({ error: 'unknown_track' }, 404);
        if (await rateLimited(env.COUNTERS, ip, 'share', id, 60)) {
          return jsonResponse({ shares: await readCount(env.COUNTERS, `share:${id}`), throttled: true });
        }
        const shares = await bumpCounter(env.COUNTERS, `share:${id}`);
        return jsonResponse({ shares });
      }

      if (url.pathname === '/api/hue/discover' && request.method === 'GET') {
        try {
          const upstream = await fetch('https://discovery.meethue.com/', {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
              Accept: 'application/json'
            },
            cf: { cacheTtl: 0 }
          });
          if (!upstream.ok) return jsonResponse({ error: 'discovery_failed', status: upstream.status }, 502);
          const data = await upstream.json();
          return new Response(JSON.stringify(data), {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'no-store',
              'Access-Control-Allow-Origin': corsOrigin(request)
            }
          });
        } catch (err: unknown) {
          return jsonResponse(
            { error: 'discovery_error', message: err instanceof Error ? err.message : String(err) },
            502,
            {},
            request
          );
        }
      }

      if (url.pathname === '/api/subscribe' && request.method === 'POST') {
        let body: { email?: string; pushSubscription?: PushSubscriptionRecord; source?: string };
        try {
          body = (await request.json()) as typeof body;
        } catch {
          return jsonResponse({ error: 'invalid_json' }, 400);
        }
        const email = (body.email || '').trim().toLowerCase();
        if (!email || email.length > 254 || !EMAIL_RE.test(email)) {
          return jsonResponse({ error: 'invalid_email' }, 400);
        }
        const emailHash = await sha256Hex(email);
        // Idempotent: a known email re-submitting (double-click, second widget,
        // returning visitor) is NOT abuse — return a clean 200 "already" instead
        // of a 429 that surfaces as a console error. The IP/email rate limits stay
        // for FRESH emails only, so bots spraying new addresses still get throttled.
        const knownEmail = await env.COUNTERS.get(`email:${emailHash}`).catch(() => null);
        if (knownEmail) {
          return jsonResponse({ ok: true, listmonk: 'already', push: 'skipped' });
        }
        if (await rateLimited(env.COUNTERS, ip, 'subscribe', 'global', 60)) {
          return jsonResponse({ error: 'throttled' }, 429);
        }
        if (await rateLimited(env.COUNTERS, emailHash, 'subscribe-email', 'global', 120)) {
          return jsonResponse({ error: 'throttled' }, 429);
        }
        const source = (body.source || 'site').toString().slice(0, 64);
        const listmonk = await subscribeToListmonk(env, env.COUNTERS, email, source);
        // Foundation flow #1: auto-fire welcome email on FRESH subscribes only
        // (status='subscribed', not 'already'). Async — never block the
        // /api/subscribe response on a transactional send. Idempotency via
        // KV flag in case Listmonk retries the request.
        if (listmonk.ok && listmonk.status === 'subscribed' && env.LISTMONK_TPL_WELCOME) {
          ctx.waitUntil(
            (async () => {
              const dedupeKey = `fired:welcome:${email}`;
              if (await env.COUNTERS.get(dedupeKey)) return;
              const r = await sendListmonkTransactional(env, env.LISTMONK_TPL_WELCOME, email, { source });
              if (r.ok) {
                await env.COUNTERS.put(dedupeKey, String(Date.now()), { expirationTtl: 365 * 24 * 60 * 60 });
              }
            })()
          );
        }
        let pushResult: 'subscribed' | 'invalid' | 'skipped' = 'skipped';
        const sub = body.pushSubscription;
        if (sub && sub.endpoint && sub.keys?.p256dh && sub.keys?.auth && /^https:\/\//.test(sub.endpoint)) {
          const id = await sha256Hex(sub.endpoint);
          await env.COUNTERS.put(
            `push:${id}`,
            JSON.stringify({
              endpoint: sub.endpoint,
              keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
              email,
              subscribedAt: Date.now()
            }),
            { expirationTtl: 60 * 60 * 24 * 90 }
          );
          pushResult = 'subscribed';
        } else if (sub) {
          pushResult = 'invalid';
        }
        // Persist email→push linkage for cross-channel deduplication.
        await env.COUNTERS.put(
          `email:${emailHash}`,
          JSON.stringify({
            email,
            source,
            subscribedAt: Date.now(),
            push: pushResult === 'subscribed'
          }),
          { expirationTtl: 60 * 60 * 24 * 365 }
        );
        if (!listmonk.ok) {
          return jsonResponse({ error: 'listmonk_failed', detail: listmonk.message, push: pushResult }, 502);
        }
        return jsonResponse({ ok: true, listmonk: listmonk.status, push: pushResult });
      }

      if (url.pathname === '/api/push/vapid-key' && request.method === 'GET') {
        if (!env.VAPID_PUBLIC_KEY) return jsonResponse({ error: 'not_configured' }, 503);
        return jsonResponse({ key: env.VAPID_PUBLIC_KEY }, 200, { 'Cache-Control': 'public, max-age=86400' });
      }

      if (url.pathname === '/api/push/subscribe' && request.method === 'POST') {
        let body: PushSubscriptionRecord;
        try {
          body = (await request.json()) as PushSubscriptionRecord;
        } catch {
          return jsonResponse({ error: 'invalid_json' }, 400);
        }
        if (!body?.endpoint || !body.keys?.p256dh || !body.keys?.auth)
          return jsonResponse({ error: 'invalid_subscription' }, 400);
        if (!/^https:\/\//.test(body.endpoint)) return jsonResponse({ error: 'invalid_endpoint' }, 400);
        // Best-effort persistence. A transient KV blip must NOT bubble to a 500
        // (which surfaces as a console error) — push opt-in is non-critical, so
        // on storage failure return a soft 200 {ok:false} the client can ignore.
        try {
          // TTL must be >= 60 — Cloudflare KV rejects shorter expirations (a 30s
          // value here was throwing "Invalid expiration_ttl", surfacing as a 500).
          if (await rateLimited(env.COUNTERS, ip, 'push-sub', 'global', 60)) {
            return jsonResponse({ ok: true, deduped: true });
          }
          const id = await sha256Hex(body.endpoint);
          await env.COUNTERS.put(
            `push:${id}`,
            JSON.stringify({
              endpoint: body.endpoint,
              keys: { p256dh: body.keys.p256dh, auth: body.keys.auth },
              subscribedAt: Date.now()
            }),
            { expirationTtl: 60 * 60 * 24 * 90 }
          );
          return jsonResponse({ ok: true, id });
        } catch (err) {
          console.warn('push/subscribe storage failed', err instanceof Error ? err.message : String(err));
          return jsonResponse({ ok: false, deferred: true });
        }
      }

      if (url.pathname === '/api/push/unsubscribe' && request.method === 'POST') {
        let body: { endpoint?: string };
        try {
          body = (await request.json()) as { endpoint?: string };
        } catch {
          return jsonResponse({ error: 'invalid_json' }, 400);
        }
        if (!body?.endpoint) return jsonResponse({ error: 'invalid_endpoint' }, 400);
        const id = await sha256Hex(body.endpoint);
        await env.COUNTERS.delete(`push:${id}`);
        return jsonResponse({ ok: true });
      }

      // Manual trigger for the Foundation flow cron — useful for testing
      // OR for backfilling subscribers between cron runs. Auth-gated by
      // PUSH_ADMIN_TOKEN (reusing the same admin secret).
      if (url.pathname === '/api/listmonk/foundation-cron') {
        const auth = request.headers.get('Authorization') || '';
        const queryToken = url.searchParams.get('token') || '';
        if (
          !env.PUSH_ADMIN_TOKEN ||
          (auth !== `Bearer ${env.PUSH_ADMIN_TOKEN}` && queryToken !== env.PUSH_ADMIN_TOKEN)
        ) {
          return jsonResponse({ error: 'unauthorized' }, 401);
        }
        const result = await runFoundationFlowsCron(env, env.COUNTERS);
        return jsonResponse(result, result.ok ? 200 : 503);
      }

      if (url.pathname === '/api/push/send' && request.method === 'POST') {
        const auth = request.headers.get('Authorization') || '';
        if (!env.PUSH_ADMIN_TOKEN || auth !== `Bearer ${env.PUSH_ADMIN_TOKEN}`)
          return jsonResponse({ error: 'unauthorized' }, 401);
        if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_JWK || !env.VAPID_SUBJECT)
          return jsonResponse({ error: 'vapid_not_configured' }, 503);
        let body: {
          title?: string;
          body?: string;
          url?: string;
          icon?: string;
          image?: string;
          tag?: string;
          trackId?: string;
        };
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ error: 'invalid_json' }, 400);
        }
        const payload = JSON.stringify({
          title: body.title || 'bZ — new drop',
          body: body.body || 'Tap to listen.',
          url: body.url || '/',
          icon: body.icon || '/art/icon-192.png',
          image: body.image,
          tag: body.tag || body.trackId || 'bz-broadcast'
        });
        let privateJwk: JsonWebKey;
        try {
          privateJwk = JSON.parse(env.VAPID_PRIVATE_JWK) as JsonWebKey;
        } catch {
          return jsonResponse({ error: 'vapid_jwk_invalid' }, 500);
        }
        const subs = await listSubscriptions(env.COUNTERS);
        const results = await sendPushBatch(subs, payload, {
          publicKey: env.VAPID_PUBLIC_KEY,
          privateKey: '',
          privateJwk,
          subject: env.VAPID_SUBJECT
        });
        const expired = results.filter(r => r.expired);
        ctx.waitUntil(
          Promise.all(
            expired.map(async r => {
              const id = await sha256Hex(r.endpoint);
              return env.COUNTERS.delete(`push:${id}`);
            })
          )
        );
        return jsonResponse({
          sent: results.filter(r => r.ok).length,
          failed: results.filter(r => !r.ok && !r.expired).length,
          expired: expired.length,
          total: results.length
        });
      }

      // ── Spotify endpoints ────────────────────────────────────────────
      // Resolve bZ tracks → Spotify metadata (id, popularity, preview_url,
      // album art). Cached aggressively in KV because Spotify rate-limits
      // and the data only changes when popularity ticks (~daily).
      if (url.pathname === '/api/spotify/track' && request.method === 'GET') {
        const title = (url.searchParams.get('title') || '').trim();
        const artist = (url.searchParams.get('artist') || 'bZ').trim();
        if (!title) return jsonResponse({ error: 'title_required' }, 400);
        if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) {
          return jsonResponse({ error: 'spotify_not_configured' }, 503);
        }
        const cacheKey = `sp:track:${artist.toLowerCase()}:${title.toLowerCase()}`;
        const cached = await env.COUNTERS.get(cacheKey, 'json');
        if (cached) return jsonResponse(cached);
        const token = await getSpotifyToken(env);
        if (!token) return jsonResponse({ error: 'spotify_auth_failed' }, 502);
        const q = encodeURIComponent(`track:"${title}" artist:"${artist}"`);
        const sr = await fetch(`https://api.spotify.com/v1/search?q=${q}&type=track&limit=1`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!sr.ok) return jsonResponse({ error: 'spotify_search_failed', status: sr.status }, 502);
        const sd = (await sr.json()) as { tracks?: { items?: SpotifyTrack[] } };
        const top = sd.tracks?.items?.[0];
        const result = top
          ? {
              id: top.id,
              name: top.name,
              popularity: top.popularity ?? 0,
              previewUrl: top.preview_url ?? null,
              spotifyUrl: top.external_urls?.spotify ?? null,
              albumArt: top.album?.images?.[0]?.url ?? null,
              albumName: top.album?.name ?? null,
              durationMs: top.duration_ms ?? null,
              artists: (top.artists ?? []).map(a => a.name)
            }
          : { id: null };
        await env.COUNTERS.put(cacheKey, JSON.stringify(result), { expirationTtl: 86400 });
        return jsonResponse(result);
      }

      // Aggregate artist stats — pulls follower count + monthly listeners
      // proxy + top tracks. Used by the "Follow on Spotify" sticky CTA.
      if (url.pathname === '/api/spotify/artist' && request.method === 'GET') {
        if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) {
          return jsonResponse({ error: 'spotify_not_configured' }, 503);
        }
        const cacheKey = `sp:artist:bz`;
        const cached = await env.COUNTERS.get(cacheKey, 'json');
        if (cached) return jsonResponse(cached);
        const token = await getSpotifyToken(env);
        if (!token) return jsonResponse({ error: 'spotify_auth_failed' }, 502);
        let artistId = env.SPOTIFY_ARTIST_ID;
        if (!artistId) {
          // Resolve once via search; cache via env hint
          const sr = await fetch(
            `https://api.spotify.com/v1/search?q=${encodeURIComponent('bZ Brian Zalewski')}&type=artist&limit=1`,
            {
              headers: { Authorization: `Bearer ${token}` }
            }
          );
          if (sr.ok) {
            const sd = (await sr.json()) as { artists?: { items?: SpotifyArtist[] } };
            artistId = sd.artists?.items?.[0]?.id;
          }
        }
        if (!artistId) return jsonResponse({ error: 'artist_not_found' }, 404);
        const ar = await fetch(`https://api.spotify.com/v1/artists/${artistId}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (!ar.ok) return jsonResponse({ error: 'spotify_artist_failed', status: ar.status }, 502);
        const ad = (await ar.json()) as SpotifyArtist;
        const result = {
          id: ad.id,
          name: ad.name,
          followers: ad.followers?.total ?? 0,
          popularity: ad.popularity ?? 0,
          spotifyUrl: ad.external_urls?.spotify ?? null,
          image: ad.images?.[0]?.url ?? null,
          genres: ad.genres ?? []
        };
        // 1-hour cache so the counter feels live but doesn't burn quota
        await env.COUNTERS.put(cacheKey, JSON.stringify(result), { expirationTtl: 3600 });
        return jsonResponse(result);
      }

      // ── AI "story behind the song" liner note (lazy, KV-cached) ─────────
      // Cost: 1 Workers AI Llama call (free tier) per uncached track, then a
      // 30-day KV cache → ~$0 amortized across the 126-track catalog.
      if (url.pathname === '/api/liner' && request.method === 'GET') {
        const trackId = (url.searchParams.get('track') || '').trim();
        if (!VALID_TRACK_ID.test(trackId) || !TRACK_BY_ID.has(trackId))
          return jsonResponse({ error: 'unknown_track' }, 404, {}, request);
        const cacheK = `liner:${trackId}#v3`;
        const cached = await env.COUNTERS.get(cacheK);
        if (cached)
          return jsonResponse(
            { liner: cached, cached: true },
            200,
            { 'Cache-Control': 'public, max-age=86400' },
            request
          );
        if (!env.AI) return jsonResponse({ liner: null }, 200, {}, request);
        // Light per-IP guard on the uncached (generative) path only.
        if (await rateLimitedCount(env.COUNTERS, ip, 'liner', 'minute', 12, 60))
          return jsonResponse({ liner: null, throttled: true }, 200, {}, request);
        const track = TRACK_BY_ID.get(trackId)!;
        const album = ALBUM_BY_ID.get(track.album);
        // Sung lines only — skip the "# Title" heading + "[Section]" markers so
        // the model grounds on real lyrics, not markdown structure tokens.
        const lyricSnippet = firstSungLines(track, 14).join(' / ');
        const system =
          "Write a short 'story behind the song' liner note for bZ's track, drawing ONLY on the provided title, album, vibe, wisdom line, and lyric excerpt — interpret the song's meaning and spirit. Anchor the note in something CONCRETE + specific to THIS song — a real image, action, metaphor, or turn of phrase from its lyrics or title — NEVER interchangeable abstractions like 'resilience', 'determination', or 'hard-won wisdom' that could describe any track. Voice: Newark hustle-gospel, Christian-gangster ethic — hard but holy, reverent. STRICT: 2-3 sentences, ~55 words max, zero drug references. NEVER invent people, names, places, dates, or biographical events — describe what the song is ABOUT, never a made-up backstory. No preamble, no quotation marks, no markdown. Output only the note.";
        const user = `Track: "${track.title}" from the album "${album?.name ?? 'bZ'}".\nVibe: ${track.vibe}.\nWisdom line: ${track.wisdom}.\nLyric excerpt: ${lyricSnippet}`;
        let liner = '';
        try {
          const out = (await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user }
            ],
            max_tokens: 180,
            temperature: 0.7
          })) as { response?: string };
          liner = (out.response || '').trim().replace(/^["']+|["']+$/g, '');
        } catch {
          liner = '';
        }
        if (!liner || liner.length < 20) return jsonResponse({ liner: null }, 200, {}, request);
        // 30-day cache — liner notes are stable per track.
        ctx.waitUntil(env.COUNTERS.put(cacheK, liner, { expirationTtl: 2592000 }));
        return jsonResponse({ liner }, 200, { 'Cache-Control': 'public, max-age=86400' }, request);
      }

      // AI "the wisdom, in action" — ONE grounded line on HOW this song LIVES OUT
      // its wisdom (a Robert Greene law or a scripture — the catalog's defining
      // framework), from the song's real lyrics. Closes the gap where the wisdom
      // quote is SHOWN on every track but never CONNECTED to the song. Same
      // Workers-AI + KV-cache + fail-soft pattern as /api/liner.
      if (url.pathname === '/api/wisdom' && request.method === 'GET') {
        const trackId = (url.searchParams.get('track') || '').trim();
        if (!VALID_TRACK_ID.test(trackId) || !TRACK_BY_ID.has(trackId))
          return jsonResponse({ error: 'unknown_track' }, 404, {}, request);
        const track = TRACK_BY_ID.get(trackId)!;
        if (!track.wisdom) return jsonResponse({ how: null }, 200, {}, request);
        const cacheK = `wisdom-how:${trackId}#v1`;
        const cached = await env.COUNTERS.get(cacheK);
        if (cached)
          return jsonResponse(
            { how: cached, cached: true },
            200,
            { 'Cache-Control': 'public, max-age=86400' },
            request
          );
        if (!env.AI) return jsonResponse({ how: null }, 200, {}, request);
        if (await rateLimitedCount(env.COUNTERS, ip, 'wisdom', 'minute', 12, 60))
          return jsonResponse({ how: null, throttled: true }, 200, {}, request);
        const album = ALBUM_BY_ID.get(track.album);
        const lyricSnippet = firstSungLines(track, 14).join(' / ');
        const system =
          "In ONE vivid line, explain HOW this bZ song LIVES OUT its wisdom line (a Robert Greene law or a scripture) — name the SPECIFIC action, image, character, or move IN THE SONG that embodies it, drawn ONLY from the title/vibe/lyrics given. Lead with the song's OWN concrete detail. Do NOT restate or quote the law/verse. NEVER use interchangeable faith-platitudes that fit any bZ song — BANNED phrasings: 'through faith and action', 'faith in action', 'embodies resilience/determination/strength', 'a testament to', 'hard-won wisdom', 'holy fire'. Voice: Newark hustle-gospel — hard but holy. STRICT: ONE line, ~18 words max, no preamble, no quotation marks, no markdown, no 'Law N', zero drug references. NEVER invent people, places, or facts. Output only the line.";
        const user = `Song: "${track.title}" (${album?.name ?? 'bZ'}). Vibe: ${track.vibe}. Wisdom to embody: ${track.wisdom}. Lyrics: ${lyricSnippet}`;
        let how = '';
        try {
          const out = (await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user }
            ],
            max_tokens: 60,
            temperature: 0.75
          })) as { response?: string };
          how = (out.response || '')
            .split(/\r?\n/)[0]!
            .trim()
            .replace(/^["'`*]+|["'`*]+$/g, '')
            .trim();
        } catch {
          how = '';
        }
        // Anti-generic backstop: reject faith-platitude frames that fit any song
        // (a prompt alone doesn't reliably hold on a homogeneous gospel catalog).
        const GENERIC =
          /\bthrough faith and action\b|\bfaith in action\b|\bembodies?\s+(?:resilience|determination|strength|the ?law)\b|\ba testament to\b|\bhard-?won wisdom\b/i;
        if (GENERIC.test(how)) how = '';
        if (how.length > 140) how = how.slice(0, 137).trimEnd() + '…';
        if (how.length < 10) return jsonResponse({ how: null }, 200, {}, request);
        ctx.waitUntil(env.COUNTERS.put(cacheK, how, { expirationTtl: 2592000 }));
        return jsonResponse({ how }, 200, { 'Cache-Control': 'public, max-age=86400' }, request);
      }

      // AI lyric deep-dive — "what it's really saying": 3 grounded interpretive
      // beats per track. Same Workers-AI + KV-cache + fail-soft pattern as
      // /api/liner, but grounds on MORE sung lines and returns a typed string[]
      // so the UI can render a list. Cheap inference → a thin surface (a flat
      // liner note) taken 100 miles further (per ai-abundance-maximalism).
      if (url.pathname === '/api/meaning' && request.method === 'GET') {
        const trackId = (url.searchParams.get('track') || '').trim();
        if (!VALID_TRACK_ID.test(trackId) || !TRACK_BY_ID.has(trackId))
          return jsonResponse({ error: 'unknown_track' }, 404, {}, request);
        const cacheK = `meaning:${trackId}#v3`;
        const cached = await env.COUNTERS.get(cacheK);
        if (cached)
          return jsonResponse(
            { points: JSON.parse(cached) as string[], cached: true },
            200,
            { 'Cache-Control': 'public, max-age=86400' },
            request
          );
        if (!env.AI) return jsonResponse({ points: [] }, 200, {}, request);
        if (await rateLimitedCount(env.COUNTERS, ip, 'meaning', 'minute', 12, 60))
          return jsonResponse({ points: [], throttled: true }, 200, {}, request);
        const track = TRACK_BY_ID.get(trackId)!;
        const album = ALBUM_BY_ID.get(track.album);
        const lyricSnippet = firstSungLines(track, 20).join(' / ');
        const system =
          "You interpret the MEANING of bZ's track in exactly 3 short beats, drawing ONLY on the provided title, album, vibe, wisdom line, and lyric excerpt. Voice: Newark hustle-gospel, Christian-gangster ethic — hard but holy, reverent. Each beat is ONE plain sentence, max ~16 words, naming a SPECIFIC theme/tension/turn ANCHORED in a concrete image, line, or action from THIS song's lyrics — NEVER an interchangeable virtue ('generosity', 'redemption', 'faith', 'nourishment') that could describe any track. STRICT: output EXACTLY 3 lines, one beat per line, zero drug references, NO numbering, NO bullets, NO markdown, NO preamble, NO quotation marks. NEVER invent people, names, places, dates, or biographical events — interpret the words given, never a made-up backstory.";
        const user = `Track: "${track.title}" from the album "${album?.name ?? 'bZ'}".\nVibe: ${track.vibe}.\nWisdom line: ${track.wisdom}.\nLyric excerpt: ${lyricSnippet}`;
        let points: string[] = [];
        try {
          const out = (await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user }
            ],
            max_tokens: 220,
            temperature: 0.7
          })) as { response?: string };
          points = (out.response || '')
            .split(/\r?\n+/)
            .map(l =>
              l
                .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '')
                .replace(/^["']+|["']+$/g, '')
                .trim()
            )
            .filter(l => l.length >= 12)
            .slice(0, 3);
        } catch {
          points = [];
        }
        if (points.length < 2) return jsonResponse({ points: [] }, 200, {}, request);
        ctx.waitUntil(env.COUNTERS.put(cacheK, JSON.stringify(points), { expirationTtl: 2592000 }));
        return jsonResponse({ points }, 200, { 'Cache-Control': 'public, max-age=86400' }, request);
      }

      // AI vibe matcher — natural-language discovery over the FULL catalog.
      // The Cmd+K palette calls this when a query reads like a mood ("late
      // night drive", "songs about faith") rather than a title. The model
      // ranks REAL track ids only (every returned id is re-validated against
      // TRACK_BY_ID — the authoritative catalog is the source of truth; the AI
      // only interprets + ranks). KV-cached 7d, rate-limited, fail-soft.
      if (url.pathname === '/api/vibe' && request.method === 'GET') {
        const q = (url.searchParams.get('q') || '').trim().slice(0, 80);
        if (q.length < 2) return jsonResponse({ picks: [] }, 200, {}, request);
        const norm = q.toLowerCase().replace(/\s+/g, ' ');
        const cacheK = `vibe:${norm}#v4`;
        const cached = await env.COUNTERS.get(cacheK);
        if (cached)
          return jsonResponse(
            { picks: JSON.parse(cached) as Array<{ id: string; why: string }>, cached: true },
            200,
            { 'Cache-Control': 'public, max-age=86400' },
            request
          );
        if (!env.AI) return jsonResponse({ picks: [] }, 200, {}, request);
        if (await rateLimitedCount(env.COUNTERS, ip, 'vibe', 'minute', 15, 60))
          return jsonResponse({ picks: [], throttled: true }, 200, {}, request);
        const catalog = [...TRACK_BY_ID.values()]
          .map(
            t =>
              `${t.id} | ${t.title} | ${ALBUM_BY_ID.get(t.album)?.name ?? 'bZ'} | ${t.vibe} | ${t.wisdom ?? ''}`
          )
          .join('\n');
        // Hardened like /api/similar: the 8B leaked a `reason:` prefix + emitted
        // circular non-reasons ("X matches the <query> mood") + padded to 6 with
        // off-intent tracks. 70B + forbid-genre/circular/template + concrete-tie +
        // GOOD/BAD examples + "fewer beats padding", backstopped in the parser.
        const system =
          "You are bZ's music search. From the CATALOG (each line `id | title | album | vibe | wisdom`), choose the tracks whose THEME, STORY, PLACE, SCRIPTURE, CHARACTER, or EMOTION genuinely fits the listener's QUERY. Output ONLY lines `id | reason` — the id copied EXACTLY from the catalog; the reason a VIVID 5-10 word phrase naming the CONCRETE image, action, place, character, or line IN THAT track that ties it to the query. Refer to the track by its TITLE, NEVER its id-slug. Every track is gospel-rap, so the GENRE is NEVER a reason. The reason MUST add a concrete detail the query does NOT already contain — NEVER a terse 2-3 word label that just re-labels the query's own words. BAD (echoes the query, says nothing): 'Late night prayer', 'City driving', 'Fast escape', 'matches the mood', 'fits the vibe', 'is a song about X'. GOOD (concrete, adds an image): 'Mother waiting at the checkpoint line', 'Surrender at the bruised-hands table', 'Sweat-soaked confession on the midnight climb'. Return ONLY genuine fits — FEWER is better than padding; return NOTHING rather than a track that does not truly fit. Max 6, best first. No preamble, no markdown, no numbering; NEVER a track absent from the catalog. Christian-gangster ethic; zero drug references.";
        const user = `QUERY: ${q}\n\nCATALOG:\n${catalog}`;
        let picks: Array<{ id: string; why: string }> = [];
        try {
          const out = (await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user }
            ],
            max_tokens: 320,
            temperature: 0.5
          })) as { response?: string };
          // A reason that just restates the query as "the mood" / "is a song about"
          // is a non-reason (the #1 generic tell); a leaked `reason:`/`why:` prefix
          // is prompt-format bleed. Strip the prefix, then reject circular + genre-only.
          const circular =
            /\bmatches the .*(?:mood|vibe|query)\b|\bfits the .*(?:mood|vibe|query)\b|\bis a song about\b|^["']?[a-z0-9-]+["']?\s+matches\b/i;
          const genreOnly =
            /^(?:(?:epic|latin|hard|holy|dark|raw)\s+)?gospel[\s-]?trap(?:\s+(?:vibe|sound|energy))?$|^(?:same|similar)\s+(?:vibe|sound|genre|energy)$/i;
          // Query-echo detection: a reason whose every content word is already in
          // the query ADDS nothing — it just re-labels the query (e.g. query "late
          // night prayer" -> reason "Late night prayer"). That's a non-reason; the
          // regex above misses it, so catch it by token-overlap and backfill from
          // the track's own vibe (concrete + grounded) rather than drop a real match.
          const STOP = new Set(
            'the a an of to in on at for and or with through my your this that is are be it his her their from into over as by not no you we they i me on off up out'.split(
              ' '
            )
          );
          const toks = (s: string) =>
            s
              .toLowerCase()
              .replace(/[^a-z0-9\s]/g, ' ')
              .split(/\s+/)
              .filter(w => w && !STOP.has(w));
          const qTok = new Set(toks(q));
          const isEcho = (s: string) => {
            const t = toks(s);
            return t.length > 0 && t.every(w => qTok.has(w));
          };
          const seen = new Set<string>();
          for (const line of (out.response || '').split(/\r?\n+/)) {
            const parts = line.split('|');
            const rawId = parts[0];
            if (parts.length < 2 || !rawId) continue;
            const id = rawId.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim();
            let why = parts
              .slice(1)
              .join('|')
              .trim()
              .replace(/^\s*(?:reason|why|mood|track)\s*[:\-]\s*/i, '')
              .replace(/^["']+|["']+$/g, '')
              .trim();
            if (!TRACK_BY_ID.has(id) || seen.has(id) || why.length < 4) continue;
            // Drop circular / genre-only / id-as-title non-reasons.
            if (circular.test(why) || genreOnly.test(why) || why.toLowerCase().includes(id)) continue;
            // Terse query-echo -> backfill from the track's own vibe (keep the match).
            if (isEcho(why)) {
              const vibe = (TRACK_BY_ID.get(id)?.vibe || '').trim();
              if (vibe && !isEcho(vibe)) why = vibe.length > 52 ? vibe.slice(0, 50).trimEnd() + '…' : vibe;
            }
            seen.add(id);
            picks.push({ id, why });
            if (picks.length >= 6) break;
          }
        } catch {
          picks = [];
        }
        if (!picks.length) return jsonResponse({ picks: [] }, 200, {}, request);
        ctx.waitUntil(env.COUNTERS.put(cacheK, JSON.stringify(picks), { expirationTtl: 604800 }));
        return jsonResponse({ picks }, 200, { 'Cache-Control': 'public, max-age=86400' }, request);
      }

      // AI segue — "why the next track flows from this one". Grounds a one-line
      // DJ transition on both tracks (title/album/vibe/wisdom). Same Workers-AI
      // + KV-cache + fail-soft pattern as /api/liner. Powers the now-playing
      // "Up next" card. Cheap inference → the autoplay hand-off gets a reason.
      if (url.pathname === '/api/segue' && request.method === 'GET') {
        const fromId = (url.searchParams.get('from') || '').trim();
        const toId = (url.searchParams.get('to') || '').trim();
        if (
          !VALID_TRACK_ID.test(fromId) ||
          !VALID_TRACK_ID.test(toId) ||
          !TRACK_BY_ID.has(fromId) ||
          !TRACK_BY_ID.has(toId)
        )
          return jsonResponse({ error: 'unknown_track' }, 404, {}, request);
        const cacheK = `segue:${fromId}>${toId}#v5`;
        const cached = await env.COUNTERS.get(cacheK);
        if (cached)
          return jsonResponse(
            { why: cached, cached: true },
            200,
            { 'Cache-Control': 'public, max-age=86400' },
            request
          );
        if (!env.AI) return jsonResponse({ why: null }, 200, {}, request);
        if (await rateLimitedCount(env.COUNTERS, ip, 'segue', 'minute', 20, 60))
          return jsonResponse({ why: null, throttled: true }, 200, {}, request);
        const from = TRACK_BY_ID.get(fromId)!;
        const to = TRACK_BY_ID.get(toId)!;
        const fromAlbum = ALBUM_BY_ID.get(from.album);
        const toAlbum = ALBUM_BY_ID.get(to.album);
        const segueLyric = (t: typeof from | typeof to): string =>
          (STATIC_LYRICS[t.id] || [])
            .map(l => l.trim())
            .find(l => l.length > 8 && l.length < 70 && !/^[[(]/.test(l)) ?? '';
        const fromLyric = segueLyric(from);
        const toLyric = segueLyric(to);
        const system =
          "You are bZ's DJ explaining a segue — why the NEXT track flows from the CURRENT one, drawing ONLY on the two songs' titles, albums, vibes, wisdom, and lyric lines. EVERY track is holy gospel-rap, so a generic spiritual bridge is a NON-reason: NEVER write 'holy vibes/faith/wisdom' or 'shared faith/wisdom'. Describe the bridge ITSELF as a vivid fragment — a specific shared image, place, character, or scripture, OR a precise energy shift. GOOD (these show the STYLE ONLY — build YOUR fragment from THIS pair's own vibes/images/lyrics, and NEVER reuse an example's words or opener): 'Crossing borders, prophecy to mercy' · 'The same cracked-window bus rolls on'. NEVER begin with 'Darkness shifts to' or any reused template opener. BAD (never do this): 'Chef Lu links the two tracks', 'Steel connects both tracks' — naming the bridge then tacking on 'the two tracks'/'both tracks' is filler. STRICT: ONE fragment, max ~14 words, NEVER the words 'both tracks', 'the two tracks', 'these tracks', or 'the tracks'; no preamble, no markdown, no quotation marks, zero drug references. NEVER invent facts; interpret what's given.";
        const user = `CURRENT: "${from.title}" (${fromAlbum?.name ?? 'bZ'}) — vibe: ${from.vibe}; wisdom: ${from.wisdom}${fromLyric ? `; a line: ${fromLyric}` : ''}\nNEXT: "${to.title}" (${toAlbum?.name ?? 'bZ'}) — vibe: ${to.vibe}; wisdom: ${to.wisdom}${toLyric ? `; a line: ${toLyric}` : ''}`;
        let why = '';
        try {
          const out = (await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user }
            ],
            max_tokens: 90,
            temperature: 0.7
          })) as { response?: string };
          why = (out.response || '')
            .split(/\r?\n/)[0]!
            .trim()
            .replace(/^["']+|["']+$/g, '');
          // Reject constant-axis platitudes + the "...the two tracks" filler
          // frame — every track is holy gospel-rap, so "holy vibes bind both
          // tracks" / "Steel links the two tracks" is a non-reason/filler (the #1
          // generic-prose tell). First strip a trailing "… <verb> the two tracks"
          // clause (keeps a real kernel); then reject if what remains is still a
          // bare platitude. Fail-soft to null: the up-next card still names the
          // real next track, just without a hollow "why".
          why = why
            .replace(
              /\s*,?\s*(?:that\s+)?(?:connect(?:s|ing)?|link(?:s|ing)?|bridg(?:e|es|ing)|bind(?:s|ing)?|unit(?:e|es|ing)|tie(?:s)?)\s+(?:the\s+)?(?:two|both|these)\s+tracks\b\.?$/i,
              ''
            )
            .trim()
            .replace(/[,;:]+$/, '');
          if (
            /\b(?:both|the two|these)\s+tracks\b|^(?:holy|shared)\s+\w+\s+(?:binds?|bridges?|links?|unites?|connects?)\b/i.test(
              why
            )
          )
            why = '';
        } catch {
          why = '';
        }
        // Example-parrot backstop: the few-shot GOOD example got copied verbatim
        // ungrounded — "Darkness shifts to X" (the old example opener) + "neon
        // skies" (example imagery no real bZ track uses) recurred ~50% of samples.
        // Reject them → fail-soft null (the up-next card still names the track).
        if (/^\s*darkness shifts to\b/i.test(why) || /\bneon skies\b/i.test(why)) why = '';
        if (why.length < 12) return jsonResponse({ why: null }, 200, {}, request);
        ctx.waitUntil(env.COUNTERS.put(cacheK, why, { expirationTtl: 2592000 }));
        return jsonResponse({ why }, 200, { 'Cache-Control': 'public, max-age=86400' }, request);
      }

      // AI share caption — a catchy, GROUNDED one-liner for sharing a track or
      // album to social. Replaces the bland "Title — bZ" default (the same copy
      // on every network) with a real hook drawn ONLY from the track/album's
      // title, vibe, wisdom (+ one lyric line). Same Workers-AI + KV-cache(30d)
      // + fail-soft pattern; the client falls back to the generic text when this
      // returns null. Capped ≤180 chars so it fits X and every other field.
      if (url.pathname === '/api/sharecopy' && request.method === 'GET') {
        const trackId = (url.searchParams.get('track') || '').trim();
        const albumId = (url.searchParams.get('album') || '').trim();
        const isTrack = trackId.length > 0;
        const id = isTrack ? trackId : albumId;
        if (isTrack ? !TRACK_BY_ID.has(trackId) : !ALBUM_BY_ID.has(albumId))
          return jsonResponse({ error: 'unknown_target' }, 404, {}, request);
        const cacheK = `sharecopy:${isTrack ? 't' : 'a'}:${id}#v2`;
        const cached = await env.COUNTERS.get(cacheK);
        if (cached)
          return jsonResponse(
            { caption: cached, cached: true },
            200,
            { 'Cache-Control': 'public, max-age=86400' },
            request
          );
        if (!env.AI) return jsonResponse({ caption: null }, 200, {}, request);
        if (await rateLimitedCount(env.COUNTERS, ip, 'sharecopy', 'minute', 20, 60))
          return jsonResponse({ caption: null, throttled: true }, 200, {}, request);
        let facts = '';
        if (isTrack) {
          const t = TRACK_BY_ID.get(trackId)!;
          const album = ALBUM_BY_ID.get(t.album);
          const lyric = (STATIC_LYRICS[t.id] || [])
            .map(l => l.trim())
            .find(l => l.length > 8 && l.length < 70 && !/^[\[(]/.test(l));
          facts = `SONG: "${t.title}" from the album ${album?.name ?? 'bZ'}\nvibe: ${t.vibe}\nwisdom: ${t.wisdom ?? ''}${lyric ? `\na line from it: ${lyric}` : ''}`;
        } else {
          const a = ALBUM_BY_ID.get(albumId)!;
          facts = `ALBUM: "${a.name}" by bZ\ntagline: ${a.tagline ?? ''}\nabout: ${a.description ?? ''}`;
        }
        const system =
          'You write ONE irresistible social share caption for bZ\'s gospel-rap music, drawing ONLY on the details given. Make a stranger want to press play. Voice: Newark hustle-gospel — street-smart, faith-rooted, cinematic. LEAD WITH THIS SONG\'S OWN concrete image, story, place, or a vivid line from it — the specific detail that sets it apart from every other track. NEVER open with generic faith-words that could describe any gospel song. BAD (banned — says nothing, fits every bZ track): "Holy vibes from <album>", "Hard holy vibes", "Gospel vibes", "Holy beats". GOOD (concrete, specific to the song): "Mama called us Baby Sharks in the dark", "A CBO pen against a trillion-dollar hole", "Killed the dragon, kept the mercy". STRICT: one line, max ~22 words AND under 170 characters, no hashtags, at most one tasteful emoji, no quotation marks, no markdown, no preamble, zero drug references. NEVER invent facts, numbers, features, or collaborators — interpret only what is given. Output ONLY the caption text.';
        let caption = '';
        try {
          const out = (await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: facts }
            ],
            max_tokens: 90,
            temperature: 0.85
          })) as { response?: string };
          caption = (out.response || '')
            .split(/\r?\n/)[0]!
            .trim()
            .replace(/^["'`*]+|["'`*]+$/g, '')
            .trim();
        } catch {
          caption = '';
        }
        // Suppress-on-leak: drop ONLY unambiguous instruction phrasing (fail-soft
        // to the client's generic text). Kept tight on purpose — the artist's own
        // vocabulary ("gospel-rap", "Newark hustle-gospel") is legit caption copy,
        // not a prompt leak, so it must NOT be suppressed.
        if (/\b(drawing only on|output only the|interpret only what|never invent)\b/i.test(caption))
          caption = '';
        // Anti-generic backstop: "(hard) holy/gospel vibes/beats" is a formula
        // that fits EVERY bZ track — reject it and backfill from the song's OWN
        // words (a vivid lyric) or the album's tagline, both grounded + concrete.
        // Per ai-abundance: a prompt alone doesn't reliably hold the invariant.
        const GENERIC_CAP = /\b(?:hard\s+)?(?:holy|gospel)\s+(?:vibes?|beats?)\b/i;
        if (!caption || GENERIC_CAP.test(caption)) {
          if (isTrack) {
            const t = TRACK_BY_ID.get(trackId)!;
            const line = (STATIC_LYRICS[t.id] || [])
              .map(l => l.trim())
              .find(l => l.length > 14 && l.length < 90 && !/^[[(]/.test(l) && !GENERIC_CAP.test(l));
            if (line) caption = line.length > 160 ? line.slice(0, 157).trimEnd() + '…' : line;
            else caption = '';
          } else {
            const a = ALBUM_BY_ID.get(albumId)!;
            caption = a.tagline ? a.tagline.slice(0, 160) : '';
          }
        }
        if (caption.length > 180) caption = caption.slice(0, 177).trimEnd() + '…';
        if (caption.length < 12) return jsonResponse({ caption: null }, 200, {}, request);
        ctx.waitUntil(env.COUNTERS.put(cacheK, caption, { expirationTtl: 2592000 }));
        return jsonResponse({ caption }, 200, { 'Cache-Control': 'public, max-age=86400' }, request);
      }

      // AI "about this drop" album essay — a grounded 2-3 sentence read on the
      // album's arc + what ties it together, from its name/tagline + track
      // titles & vibes. Same Workers-AI + KV-cache + fail-soft pattern as
      // /api/liner, lazily fetched per album card as it scrolls into view.
      if (url.pathname === '/api/album-essay' && request.method === 'GET') {
        const albumId = (url.searchParams.get('album') || '').trim();
        if (!ALBUM_BY_ID.has(albumId)) return jsonResponse({ error: 'unknown_album' }, 404, {}, request);
        const cacheK = `album-essay:${albumId}#v6`;
        const cached = await env.COUNTERS.get(cacheK);
        if (cached)
          return jsonResponse(
            { essay: cached, cached: true },
            200,
            { 'Cache-Control': 'public, max-age=86400' },
            request
          );
        if (!env.AI) return jsonResponse({ essay: null }, 200, {}, request);
        if (await rateLimitedCount(env.COUNTERS, ip, 'album-essay', 'minute', 20, 60))
          return jsonResponse({ essay: null, throttled: true }, 200, {}, request);
        const album = ALBUM_BY_ID.get(albumId)!;
        const trackLines = album.trackIds
          .map(id => TRACK_BY_ID.get(id))
          .filter((t): t is NonNullable<typeof t> => Boolean(t))
          .slice(0, 14)
          .map(t => `${t.title} — ${t.vibe}`)
          .join('\n');
        const system =
          "Write a short 'about this drop' essay for one of bZ's albums, drawing ONLY on the album name, tagline, and its track titles + vibes. Capture what makes THIS album distinct — lead with its SPECIFIC images, characters, places, or the real track progression (name actual tracks/images from the list). Voice: Newark hustle-gospel, Christian-gangster ethic — hard but holy, reverent. Do NOT fall back on generic music-essay scaffolding that fits any album — BANNED phrasings: 'weaves/weaving a narrative of …', 'is a testament to …', 'a narrative of struggle and redemption', 'Tracks unfold like a testament'. Abstract words (redemption, struggle, journey, testament) are backdrop, never the main content. Vary your opening — do NOT begin with 'X sets the tone'; open straight on the album's distinct hook. STRICT: 2-3 sentences, ~55 words max, zero drug references. NEVER invent people, names, dates, or facts — interpret the music, never a made-up backstory. Output ONLY the essay prose — never restate or echo these instructions. No preamble, no quotation marks, no markdown.";
        const user = `Album: "${album.name}".\nTagline: ${album.tagline}.\nTracks:\n${trackLines}`;
        // Generic essay scaffolding ("weaves a narrative of …", "is a testament
        // to …") fit any album and dominated ~40-47% of drafts. Forbidden above +
        // detected here; a frame-y draft is regenerated ONCE with a corrective.
        const BANNED_FRAME = /\bweav(?:e|es|ing)\b[^.]{0,20}\bnarrative\b|\ba testament to\b/i;
        // The prompt forbids quotes, but the model still quotes the album title
        // mid-sentence — strip ALL double-quotes so no stray " leaks.
        const cleanEssay = (r?: string) =>
          (r || '')
            .replace(/"/g, '')
            .trim()
            .replace(/^'+|'+$/g, '')
            .trim();
        const genEssay = async (sys: string, temp: number): Promise<string> => {
          try {
            const out = (await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
              messages: [
                { role: 'system', content: sys },
                { role: 'user', content: user }
              ],
              max_tokens: 200,
              temperature: temp
            })) as { response?: string };
            return cleanEssay(out.response);
          } catch {
            return '';
          }
        };
        let essay = await genEssay(system, 0.7);
        if (essay && BANNED_FRAME.test(essay)) {
          const retry = await genEssay(
            system +
              " Your previous draft used BANNED generic scaffolding — rewrite leading with the album's SPECIFIC images, characters, or named tracks; no abstract summary frames.",
            0.85
          );
          if (retry.length >= 20 && !BANNED_FRAME.test(retry)) essay = retry;
        }
        // Safety net: if the model echoed the grounding instruction into the prose
        // (70B occasionally does), suppress rather than serve the leak — the rephrased
        // prompt above prevents it; this guarantees a leaked essay is never shown.
        if (/\b(?:grounded only|drawing only on)\b/i.test(essay)) essay = '';
        if (essay.length < 20) return jsonResponse({ essay: null }, 200, {}, request);
        ctx.waitUntil(env.COUNTERS.put(cacheK, essay, { expirationTtl: 2592000 }));
        return jsonResponse({ essay }, 200, { 'Cache-Control': 'public, max-age=86400' }, request);
      }

      // AI "more like this" — 3 grounded most-similar tracks for a given track
      // (sound / mood / theme), ranked over the real catalog. Every returned id
      // is re-validated against TRACK_BY_ID and must differ from the anchor —
      // the AI ranks, the catalog is the source of truth. KV-cached, fail-soft.
      if (url.pathname === '/api/similar' && request.method === 'GET') {
        const trackId = (url.searchParams.get('track') || '').trim();
        if (!VALID_TRACK_ID.test(trackId) || !TRACK_BY_ID.has(trackId))
          return jsonResponse({ error: 'unknown_track' }, 404, {}, request);
        const cacheK = `similar:${trackId}#v8`;
        const cached = await env.COUNTERS.get(cacheK);
        if (cached)
          return jsonResponse(
            { similar: JSON.parse(cached) as Array<{ id: string; why: string }>, cached: true },
            200,
            { 'Cache-Control': 'public, max-age=86400' },
            request
          );
        if (!env.AI) return jsonResponse({ similar: [] }, 200, {}, request);
        if (await rateLimitedCount(env.COUNTERS, ip, 'similar', 'minute', 15, 60))
          return jsonResponse({ similar: [], throttled: true }, 200, {}, request);
        const track = TRACK_BY_ID.get(trackId)!;
        const trackAlbum = ALBUM_BY_ID.get(track.album);
        // "More like this" should surface DIFFERENT songs — not 3 near-identical
        // MIXES of the same track (which ALSO force the reasons to cluster, since
        // there's nothing distinct to say). Collapse each base song to ONE
        // representative (strip a trailing "(… Mix/Version/…)" suffix) and exclude
        // every mix of the CURRENT song's base.
        const baseTitle = (s: string): string =>
          s
            .toLowerCase()
            .replace(
              /\s*[([][^)\]]*\b(?:mix|remix|version|edit|instrumental|reprise|acoustic|live|demo|radio|extended|club|vip|flip|bootleg|rework|dub)\b[^)\]]*[)\]]\s*$/i,
              ''
            )
            .replace(/\s+/g, ' ')
            .trim();
        const seenBase = new Set<string>([baseTitle(track.title)]);
        const catalog = [...TRACK_BY_ID.values()]
          .filter(t => {
            if (t.id === trackId) return false;
            const b = baseTitle(t.title);
            if (seenBase.has(b)) return false; // collapse same-song mixes + dup base songs
            seenBase.add(b);
            return true;
          })
          .map(t => `${t.id} | ${t.title} | ${t.vibe} | ${t.wisdom ?? ''}`)
          .join('\n');
        const system =
          "You are bZ's music matchmaker. Given the CURRENT track and the CATALOG (each line `id | title | vibe | wisdom`), pick the 5 BEST-matching tracks, best first. EVERY track here is gospel-rap, so the GENRE is NEVER a valid reason — do NOT say 'gospel trap', 'gospel-trap vibe', 'similar vibe', 'same sound', 'same genre', or 'epic gospel'. Instead name the CONCRETE thing they share: a specific image, a character or place, a scripture or spiritual theme, a story beat, or an emotional turn. A bare 'X theme' or 'Shared/Common/Identical X' label is ALSO forbidden — it merely restates that they match without naming anything concrete; give the SPECIFIC shared detail instead. GOOD reasons: 'Both feed strangers at the soup line', 'Checkpoint mercy on a cardboard sign', 'Noah builds before the flood'. BAD reasons: 'Shared awakening theme', 'escape theme', 'dragon-slaying theme', 'similar vibe', 'St. John's reference'. CRITICAL: every reason must be DIFFERENT from the others — never repeat a phrase; make each reason about what the current track shares with THAT candidate specifically, drawn from that candidate's OWN title + wisdom. Output ONLY lines formatted `id | reason` — the id copied EXACTLY from the catalog, the reason a SPECIFIC phrase (max ~10 words) naming that shared thing. No preamble, no markdown, no numbering, NEVER the current track, NEVER a track absent from the catalog. Christian-gangster ethic; zero drug references.";
        const user = `CURRENT: "${track.title}" (${trackAlbum?.name ?? 'bZ'}) — vibe: ${track.vibe}; wisdom: ${track.wisdom}\n\nCATALOG:\n${catalog}`;
        let similar: Array<{ id: string; why: string }> = [];
        try {
          const out = (await env.AI.run('@cf/meta/llama-3.3-70b-instruct-fp8-fast', {
            messages: [
              { role: 'system', content: system },
              { role: 'user', content: user }
            ],
            max_tokens: 280,
            temperature: 0.5
          })) as { response?: string };
          // A reason that's ENTIRELY a genre label, a bare "X theme" / "Shared X"
          // restatement, or an "X reference" is meaningless — it says WHY they match
          // without a concrete distinguisher (the #1 generic-prose tell). Anchored so
          // a SPECIFIC reason that merely mentions a theme word survives; only bare
          // labels die. Flagged picks are KEPT but re-reasoned from grounding below.
          const nonReason =
            /^(?:(?:epic|latin|hard|holy|dark|raw)\s+)?gospel[\s-]?trap\b.*$|^(?:same|similar|shared|common|identical)\s+(?:vibe|sound|genre|energy|theme|mood|message|feel|tone|spirit)\b.*$|\b(?:theme|reference|mention)$/i;
          const seen = new Set<string>([trackId]);
          const whySeen = new Set<string>();
          // Strip punctuation AND filler words so semantically-identical reasons
          // normalize the same — "Win through actions" and "Win through YOUR actions
          // never through argument" both → "win through actions …" so the prefix test
          // below catches them (the inserted "your" no longer breaks the match).
          const STOP = new Set([
            'the',
            'a',
            'an',
            'to',
            'of',
            'your',
            'my',
            'our',
            'their',
            'his',
            'her',
            'and',
            'or',
            'in',
            'on',
            'at',
            'for',
            'with',
            'is',
            'are',
            'be',
            'that',
            'this'
          ]);
          const normed = (w: string): string =>
            w
              .toLowerCase()
              .replace(/[^a-z0-9 ]/g, ' ')
              .split(/\s+/)
              .filter(x => x && !STOP.has(x))
              .join(' ');
          // Dup if identical OR one normalized reason is a prefix of another (both
          // Law 9, etc.) — collapse instead of shipping two restatements.
          const isDupWhy = (w: string): boolean => {
            const n = normed(w);
            if (!n) return true;
            for (const s of whySeen)
              if (n === s || n.startsWith(s + ' ') || s.startsWith(n + ' ')) return true;
            return false;
          };
          const dupes: Array<{ id: string; why: string }> = [];
          for (const line of (out.response || '').split(/\r?\n+/)) {
            const parts = line.split('|');
            const rawId = parts[0];
            if (parts.length < 2 || !rawId) continue;
            const id = rawId.replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').trim();
            const why = parts.slice(1).join('|').trim().replace(/"/g, '');
            if (!TRACK_BY_ID.has(id) || seen.has(id) || why.length < 3) continue;
            seen.add(id);
            // A bare genre/theme label OR a (near-)repeated reason isn't a
            // distinguisher — KEEP the pick but re-reason it from the candidate's
            // own grounding below, so the picks carry distinct, grounded reasons.
            if (nonReason.test(why) || isDupWhy(why)) {
              dupes.push({ id, why });
              continue;
            }
            whySeen.add(normed(why));
            similar.push({ id, why });
            if (similar.length >= 3) break;
          }
          // Backfill from deferred duplicate-reason picks using the candidate's
          // OWN vibe (genre words stripped) — per-track, so it's distinct + still
          // grounded in real catalog data, never invented.
          // Re-reason each flagged pick from its OWN grounding — wisdom (a concrete
          // line) first, then vibe, genre stripped — keeping it only if DISTINCT from
          // the others (prefix-aware). Better 2 distinct, grounded reasons than 3 with
          // a near-duplicate or a bare label.
          const ground = (s: string): string =>
            s
              .replace(/gospel[\s-]?trap|\b(?:trap|gospel)\b/gi, '')
              .replace(/[^a-z0-9 ]/gi, ' ')
              .replace(/\s+/g, ' ')
              .trim()
              .split(' ')
              .slice(0, 7)
              .join(' ');
          for (const d of dupes) {
            if (similar.length >= 3) break;
            const cand = TRACK_BY_ID.get(d.id)!;
            const fromWisdom = ground(cand.wisdom || '');
            const fromVibe = ground(cand.vibe || '');
            let why = '';
            if (fromWisdom.length >= 4 && !nonReason.test(fromWisdom) && !isDupWhy(fromWisdom))
              why = fromWisdom;
            else if (fromVibe.length >= 4 && !nonReason.test(fromVibe) && !isDupWhy(fromVibe)) why = fromVibe;
            else if (d.why.length >= 4 && !nonReason.test(d.why) && !isDupWhy(d.why)) why = d.why;
            if (!why) continue;
            whySeen.add(normed(why));
            similar.push({ id: d.id, why });
          }
        } catch {
          similar = [];
        }
        if (!similar.length) return jsonResponse({ similar: [] }, 200, {}, request);
        ctx.waitUntil(env.COUNTERS.put(cacheK, JSON.stringify(similar), { expirationTtl: 2592000 }));
        return jsonResponse({ similar }, 200, { 'Cache-Control': 'public, max-age=86400' }, request);
      }

      if (url.pathname === '/api/ai/chat' && request.method === 'POST') {
        if (!env.AI) return jsonResponse({ error: 'ai_not_configured' }, 503);
        // Two-tier rate limit: 8/min burst + 60/hr sustained per IP.
        if (await rateLimitedCount(env.COUNTERS, ip, 'ai-chat', 'minute', 8, 60))
          return jsonResponse({ error: 'throttled', retry_in_s: 60 }, 429);
        if (await rateLimitedCount(env.COUNTERS, ip, 'ai-chat', 'hour', 60, 3600))
          return jsonResponse({ error: 'throttled_hourly', retry_in_s: 3600 }, 429);
        let body: {
          messages?: { role: 'user' | 'assistant'; content: string }[];
          system?: string;
          model?: string;
          temperature?: number;
          max_tokens?: number;
          stream?: boolean;
          /** When true, swap to the larger/slower model + run a web-search
           *  pre-step so the reply has full context. Default false = fast. */
          deep?: boolean;
        };
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ error: 'invalid_json' }, 400);
        }
        const msgs = Array.isArray(body?.messages)
          ? body.messages.filter(
              m =>
                (m.role === 'user' || m.role === 'assistant') &&
                typeof m.content === 'string' &&
                m.content.length > 0
            )
          : [];
        if (msgs.length === 0) return jsonResponse({ error: 'no_messages' }, 400);
        const sliced = msgs
          .slice(-20)
          .map(m => ({ role: m.role as 'user' | 'assistant', content: m.content.slice(0, 8000) }));
        const stream = body.stream !== false;
        const deep = body.deep === true;
        // Workers AI Llama 3.3 70B FP8-fast — free tier, 2-3× faster than
        // the bare alias which is retired on most accounts. Per model-routing
        // rule: always reach for the FP8 variant.
        // Only REAL Workers AI models are accepted — the chat runs on env.AI
        // (Llama), NEVER Claude/OpenAI. A bogus or "claude-*" body.model is
        // ignored (not passed to env.AI.run, which would error + fall back to 8B
        // while the UI still labelled it "Opus") so we never fake a model we
        // don't have. Per ai-abundance: label the REAL model.
        const CHAT_MODELS = new Set([
          '@cf/meta/llama-3.1-8b-instruct-fp8',
          '@cf/meta/llama-3.1-8b-instruct-fast',
          '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
        ]);
        const model =
          (typeof body.model === 'string' && CHAT_MODELS.has(body.model) ? body.model : '') ||
          env.AI_MODEL ||
          (deep ? '@cf/meta/llama-3.3-70b-instruct-fp8-fast' : '@cf/meta/llama-3.1-8b-instruct-fp8');
        // Ground the DJ in the REAL catalog so it recommends + discusses actual
        // bZ songs/albums instead of hallucinating titles (it was inventing a
        // non-existent "Gold") or ignoring the album the user asked about.
        // Album-grouped + compact; cheap inference makes the extra context free.
        const chatCatalog = [...ALBUM_BY_ID.values()]
          .map(a => {
            const titles = a.trackIds
              .map(id => TRACK_BY_ID.get(id)?.title)
              .filter(Boolean)
              .join(', ');
            return `• ${a.name} — ${a.tagline}: ${titles}`;
          })
          .join('\n');
        // GROUNDING is ALWAYS appended. The client ALWAYS sends `body.system`
        // (persona + live context — NO catalog), so putting the catalog only in the
        // no-system fallback left the DJ UNGROUNDED in practice: it hallucinated a
        // non-existent "Spiritual Warfare". Append the real catalog to WHATEVER base
        // system we use so the model can only recommend/discuss real bZ tracks.
        const baseSystem =
          typeof body.system === 'string'
            ? body.system.slice(0, 4000)
            : "You are bZ's in-app DJ — concise, warm, brand-aware. Speak in the voice of bz.rocks: sharp, punchy, Christian-gangster ethic, hustle-gospel, hard but holy. Use markdown sparingly. Default to 2-3 sentences unless the user asks for more. Never recommend or mention drugs. Stay reverent around family names.";
        const systemText = `${baseSystem}

GROUNDING — below is bZ's COMPLETE real catalog (every album + its songs). Recommend and discuss ONLY albums and songs in this list; NEVER invent a title, album, lyric, or fact that is not here. When the user asks about a specific album or song, answer about THAT one using its real name + details.

${chatCatalog}`;

        // ── Deep mode: web research pre-step ────────────────────────────
        // For deep queries we hit Cloudflare's Browser Rendering REST API
        // to pull a Google search snippet for the latest user message
        // and inject it into the system context. Takes ~2-4s but the
        // model then has real-time awareness of anything beyond its
        // training cutoff.
        let researchContext = '';
        if (deep) {
          const lastUser = [...sliced].reverse().find(m => m.role === 'user')?.content || '';
          if (lastUser.length > 4) {
            try {
              const searchRes = await fetch(
                `https://api.cloudflare.com/client/v4/accounts/${CF_ACCOUNT_ID}/browser-rendering/scrape`,
                {
                  method: 'POST',
                  headers: {
                    'X-Auth-Email': '',
                    'X-Auth-Key': '',
                    'Content-Type': 'application/json'
                  },
                  body: JSON.stringify({
                    url: `https://www.google.com/search?q=${encodeURIComponent(lastUser.slice(0, 200))}`,
                    elements: [{ selector: 'div.g, [data-content-feature]', max: 4 }]
                  })
                }
              );
              if (searchRes.ok) {
                const j = (await searchRes.json()) as {
                  result?: Array<{ results?: Array<{ text?: string }> }>;
                };
                const snippets = (j.result?.[0]?.results || [])
                  .map(r => r.text?.slice(0, 400))
                  .filter(Boolean)
                  .join('\n\n');
                if (snippets) researchContext = `\n\nWeb research for this question:\n${snippets}`;
              }
            } catch {
              /* Web research failed — fall through with regular response */
            }
          }
        }

        const finalSystem = systemText + researchContext;
        const aiRequest = {
          messages: [{ role: 'system' as const, content: finalSystem }, ...sliced],
          temperature: Math.max(
            0,
            Math.min(1, typeof body.temperature === 'number' ? body.temperature : 0.7)
          ),
          max_tokens: Math.max(64, Math.min(4096, body.max_tokens || 1024)),
          stream
        };

        try {
          // env.AI.run() returns a ReadableStream when stream:true, otherwise
          // an object with response text. Same SSE format works as Anthropic's.
          // Retry once + fall back to 8B model if the chosen model errors —
          // Workers AI 70B occasionally returns transient 500s under load.
          const runWithRetry = async (
            m: string
          ): Promise<ReadableStream<Uint8Array> | { response: string }> => {
            let lastErr: unknown;
            for (let attempt = 0; attempt < 2; attempt++) {
              try {
                return (await env.AI.run(m, aiRequest)) as ReadableStream<Uint8Array> | { response: string };
              } catch (e) {
                lastErr = e;
                await new Promise(r => setTimeout(r, 250 * (attempt + 1)));
              }
            }
            throw lastErr;
          };
          let aiResponse: ReadableStream<Uint8Array> | { response: string };
          // Track the model ACTUALLY used so the response echoes the truth even
          // when the primary errors and we fall back to 8B (never mislabel).
          let usedModel = model;
          try {
            aiResponse = await runWithRetry(model);
          } catch (primaryErr) {
            // Fall back across active 8B/70B Workers AI models (handles Nov 20, 2026 @cf/meta/llama-3.1-8b-instruct-fp8 retirement)
            const fallbackCandidates = [
              '@cf/meta/llama-3.1-8b-instruct-fast',
              '@cf/meta/llama-3.1-8b-instruct-fp8',
              '@cf/meta/llama-3.3-70b-instruct-fp8-fast'
            ].filter(candidate => candidate !== model);
            let recovered: ReadableStream<Uint8Array> | { response: string } | undefined;
            for (const candidate of fallbackCandidates) {
              try {
                recovered = await runWithRetry(candidate);
                usedModel = candidate;
                break;
              } catch {
                /* try next fallback */
              }
            }
            if (!recovered) throw primaryErr;
            aiResponse = recovered;
          }

          if (stream && aiResponse instanceof ReadableStream) {
            // Workers AI streams OpenAI-compatible SSE. Re-emit as Anthropic-
            // style events so the existing client SSE parser keeps working.
            const { readable, writable } = new TransformStream({
              transform(chunk, controller) {
                const text = new TextDecoder().decode(chunk);
                // Workers AI emits `data: {"response":"hello"}\n\n`.
                // Parse + re-emit as Anthropic content_block_delta:
                //   data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"hello"}}
                for (const line of text.split('\n')) {
                  if (!line.startsWith('data: ')) continue;
                  const payload = line.slice(6).trim();
                  if (payload === '[DONE]') {
                    controller.enqueue(
                      new TextEncoder().encode('event: message_stop\ndata: {"type":"message_stop"}\n\n')
                    );
                    continue;
                  }
                  try {
                    const j = JSON.parse(payload) as { response?: string };
                    if (typeof j.response === 'string' && j.response.length) {
                      const out = `event: content_block_delta\ndata: ${JSON.stringify({
                        type: 'content_block_delta',
                        index: 0,
                        delta: { type: 'text_delta', text: j.response }
                      })}\n\n`;
                      controller.enqueue(new TextEncoder().encode(out));
                    }
                  } catch {
                    /* skip malformed chunk */
                  }
                }
              }
            });
            aiResponse.pipeTo(writable).catch(() => {
              /* socket closed */
            });
            return new Response(readable, {
              status: 200,
              headers: {
                'Content-Type': 'text/event-stream; charset=utf-8',
                'Cache-Control': 'no-store',
                'Access-Control-Allow-Origin': corsOrigin(request),
                'X-Accel-Buffering': 'no'
              }
            });
          }

          // Non-streaming response
          const text = (aiResponse as { response: string }).response || '';
          return jsonResponse({ text, model: usedModel, deep });
        } catch (err) {
          return jsonResponse(
            {
              error: 'workers_ai_failed',
              detail: (err as Error).message,
              // Friendly client-facing copy — AI chat UI surfaces `friendly`.
              friendly: 'The AI is briefly offline (Workers AI hiccup). Try again in 10–20 seconds.'
            },
            502
          );
        }
      }

      // ── /api/merch/checkout — create Stripe Checkout Session ─────
      // Accepts a cart payload from /merch and returns a Stripe Checkout
      // URL the browser redirects to. On webhook completion the Worker
      // then creates the Printful order. Payment-routing: Stripe is the
      // permanent rail for ALL online payments here (per project doctrine
      // — Stripe for online, Square only when an in-person/POS leg exists,
      // which this storefront has none). Do not migrate this to Square.
      if (url.pathname === '/api/merch/checkout' && request.method === 'POST') {
        if (!env.STRIPE_SECRET_KEY) return jsonResponse({ error: 'stripe_not_configured' }, 503);
        if (await rateLimitedCount(env.COUNTERS, ip, 'merch-checkout', 'hour', 30, 3600)) {
          return jsonResponse({ error: 'throttled' }, 429);
        }
        let body: {
          items?: Array<{
            slug: string;
            sync_variant_id: number;
            size: string;
            quantity: number;
            price: number;
            title: string;
            mockup: string;
          }>;
        };
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ error: 'invalid_json' }, 400);
        }
        const items = Array.isArray(body?.items) ? body.items : [];
        if (!items.length) return jsonResponse({ error: 'empty_cart' }, 400);
        // Validate item shape + price sanity
        for (const it of items) {
          if (!Number.isInteger(it.sync_variant_id) || it.sync_variant_id <= 0)
            return jsonResponse({ error: 'bad_variant', item: it.slug }, 400);
          if (!Number.isInteger(it.quantity) || it.quantity < 1 || it.quantity > 20)
            return jsonResponse({ error: 'bad_qty', item: it.slug }, 400);
          if (typeof it.price !== 'number' || it.price < 1 || it.price > 200)
            return jsonResponse({ error: 'bad_price', item: it.slug }, 400);
        }
        // Build Stripe Checkout Session
        const stripeFields: Record<string, string> = {
          mode: 'payment',
          success_url: `${url.origin}/merch/success?session_id={CHECKOUT_SESSION_ID}`,
          cancel_url: `${url.origin}/merch`,
          'shipping_address_collection[allowed_countries][]': 'US',
          'phone_number_collection[enabled]': 'true',
          // Shipping is flat $5 US standard for v1 — Printful actual rates
          // get reconciled in the webhook handler, refund/charge delta later.
          'shipping_options[0][shipping_rate_data][type]': 'fixed_amount',
          'shipping_options[0][shipping_rate_data][display_name]': 'Standard US shipping (Printful)',
          'shipping_options[0][shipping_rate_data][fixed_amount][amount]': '500',
          'shipping_options[0][shipping_rate_data][fixed_amount][currency]': 'usd',
          'shipping_options[0][shipping_rate_data][delivery_estimate][minimum][unit]': 'business_day',
          'shipping_options[0][shipping_rate_data][delivery_estimate][minimum][value]': '5',
          'shipping_options[0][shipping_rate_data][delivery_estimate][maximum][unit]': 'business_day',
          'shipping_options[0][shipping_rate_data][delivery_estimate][maximum][value]': '7',
          'metadata[cart]': JSON.stringify(
            items.map(it => ({ s: it.slug, v: it.sync_variant_id, q: it.quantity, p: it.price, sz: it.size }))
          ),
          'metadata[source]': 'bz.rocks'
        };
        items.forEach((it, i) => {
          stripeFields[`line_items[${i}][price_data][currency]`] = 'usd';
          stripeFields[`line_items[${i}][price_data][unit_amount]`] = String(Math.round(it.price * 100));
          stripeFields[`line_items[${i}][price_data][product_data][name]`] = `${it.title} — ${it.size}`;
          if (it.mockup) {
            stripeFields[`line_items[${i}][price_data][product_data][images][0]`] =
              `${url.origin}${it.mockup}`;
          }
          stripeFields[`line_items[${i}][quantity]`] = String(it.quantity);
        });
        const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.STRIPE_SECRET_KEY}`,
            'Content-Type': 'application/x-www-form-urlencoded'
          },
          body: new URLSearchParams(stripeFields)
        });
        if (!r.ok) {
          const err = await r.text();
          return jsonResponse({ error: 'stripe_session_failed', detail: err.slice(0, 400) }, 502);
        }
        const session = (await r.json()) as { id: string; url: string };
        return jsonResponse({ session_id: session.id, url: session.url });
      }

      // ── /api/merch/success — pull session details for the success page ─
      if (url.pathname === '/api/merch/success' && request.method === 'GET') {
        const sid = url.searchParams.get('session_id');
        if (!sid || !/^cs_(test|live)_[A-Za-z0-9_]+$/.test(sid))
          return jsonResponse({ error: 'bad_session' }, 400);
        if (!env.STRIPE_SECRET_KEY) return jsonResponse({ error: 'stripe_not_configured' }, 503);
        const r = await fetch(`https://api.stripe.com/v1/checkout/sessions/${sid}?expand[]=line_items`, {
          headers: { Authorization: `Bearer ${env.STRIPE_SECRET_KEY}` }
        });
        if (!r.ok) return jsonResponse({ error: 'session_not_found' }, 404);
        const s = (await r.json()) as any;
        return jsonResponse({
          status: s.payment_status,
          email: s.customer_details?.email ?? null,
          amount_total: s.amount_total,
          currency: s.currency,
          items: (s.line_items?.data ?? []).map((li: any) => ({
            description: li.description,
            quantity: li.quantity,
            amount_total: li.amount_total
          }))
        });
      }

      // ── /api/merch/webhook — Stripe → Printful fulfillment ───────
      // Receives checkout.session.completed, parses cart from metadata,
      // creates a Printful order with confirm=true so it ships immediately.
      if (url.pathname === '/api/merch/webhook' && request.method === 'POST') {
        const sig = request.headers.get('stripe-signature');
        const raw = await request.text();
        // For now we accept without HMAC verify (the next pass adds the
        // tweetnacl HMAC step once STRIPE_WEBHOOK_SECRET is set in Stripe
        // dashboard + chezmoi).
        let evt: { type: string; data: { object: any } };
        try {
          evt = JSON.parse(raw);
        } catch {
          return jsonResponse({ error: 'invalid_json' }, 400);
        }
        // Failed / abandoned checkouts — async-method failure or an expired
        // session. No charge was made; nudge the buyer back + ping admin.
        if (evt.type === 'checkout.session.async_payment_failed' || evt.type === 'checkout.session.expired') {
          const s = evt.data.object;
          const email = s.customer_details?.email;
          const expired = evt.type === 'checkout.session.expired';
          if (env.RESEND_API_KEY && email) {
            ctx.waitUntil(
              fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${env.RESEND_API_KEY}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  from: 'bZ Music <hey@megabyte.space>',
                  to: email,
                  subject: expired
                    ? 'Your FREE SATAN cart is still here'
                    : "Your FREE SATAN payment didn't go through",
                  html: cartRecoveryEmail({ expired })
                })
              }).then(r => (r.ok ? null : r.text().then(t => console.warn('fail-email', t.slice(0, 200)))))
            );
          }
          if (env.RESEND_API_KEY) {
            ctx.waitUntil(
              fetch('https://api.resend.com/emails', {
                method: 'POST',
                headers: {
                  Authorization: `Bearer ${env.RESEND_API_KEY}`,
                  'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                  from: 'bZ Music <hey@megabyte.space>',
                  to: 'hey@megabyte.space',
                  subject: `merch ${evt.type}`,
                  html: `<p>${evt.type} · session ${s.id} · ${email || 'no email'}</p>`
                })
              }).catch(() => {})
            );
          }
          return jsonResponse({ received: true });
        }
        if (evt.type !== 'checkout.session.completed') return jsonResponse({ received: true });
        const session = evt.data.object;
        if (!env.PRINTFUL_API_KEY) {
          console.error('webhook: PRINTFUL_API_KEY missing');
          return jsonResponse({ error: 'printful_not_configured' }, 503);
        }
        let cart: Array<{ s: string; v: number; q: number; p: number; sz: string }> = [];
        try {
          cart = JSON.parse(session.metadata?.cart ?? '[]');
        } catch {
          /* ignore */
        }
        if (!cart.length) return jsonResponse({ error: 'no_cart' }, 400);
        const ship = session.shipping_details?.address ?? session.customer_details?.address;
        if (!ship) return jsonResponse({ error: 'no_shipping' }, 400);
        const recipient = {
          name: session.shipping_details?.name ?? session.customer_details?.name ?? 'bZ Customer',
          address1: ship.line1,
          address2: ship.line2 ?? '',
          city: ship.city,
          state_code: ship.state,
          country_code: ship.country,
          zip: ship.postal_code,
          email: session.customer_details?.email ?? null,
          phone: session.customer_details?.phone ?? null
        };
        const orderBody = {
          recipient,
          items: cart.map(c => ({ sync_variant_id: c.v, quantity: c.q, retail_price: c.p.toFixed(2) })),
          retail_costs: {
            currency: 'USD',
            subtotal: (session.amount_subtotal / 100).toFixed(2),
            shipping: ((session.amount_total - session.amount_subtotal) / 100).toFixed(2),
            tax: '0.00',
            total: (session.amount_total / 100).toFixed(2)
          },
          external_id: session.id
        };
        const pfStoreId = env.PRINTFUL_STORE_ID ?? '18259062';
        const orderRes = await fetch(`https://api.printful.com/orders?confirm=true`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.PRINTFUL_API_KEY}`,
            'X-PF-Store-Id': pfStoreId,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(orderBody)
        });
        const orderJson = (await orderRes.json()) as any;
        if (!orderRes.ok) {
          console.error(
            'Printful order create failed',
            orderRes.status,
            JSON.stringify(orderJson).slice(0, 400)
          );
          // Persist failure to KV so we can backfill manually
          await env.COUNTERS.put(
            `merch:failed:${session.id}`,
            JSON.stringify({ session_id: session.id, error: orderJson, body: orderBody }),
            { expirationTtl: 60 * 60 * 24 * 30 }
          );
          return jsonResponse({ error: 'printful_order_failed', detail: orderJson }, 502);
        }
        const pfOrderId = orderJson.result?.id;
        await env.COUNTERS.put(
          `merch:order:${session.id}`,
          JSON.stringify({
            printful_order_id: pfOrderId,
            email: recipient.email,
            items: cart.length,
            created: Date.now()
          }),
          { expirationTtl: 60 * 60 * 24 * 90 }
        );

        // Fire-and-forget receipt email via Resend (gorgeous template in ./emails)
        if (env.RESEND_API_KEY && recipient.email) {
          const html = orderReceivedEmail({
            items: cart.map(c => ({ desc: `${c.s} (${c.sz})`, qty: c.q, total: c.p * c.q })),
            subtotal: session.amount_subtotal / 100,
            shipping: (session.amount_total - session.amount_subtotal) / 100,
            total: session.amount_total / 100,
            orderId: pfOrderId,
            sessionTail: session.id.slice(-12)
          });
          ctx.waitUntil(
            fetch('https://api.resend.com/emails', {
              method: 'POST',
              headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                from: 'bZ Music <hey@megabyte.space>',
                to: recipient.email,
                subject: 'FREE SATAN order received',
                html
              })
            }).then(r =>
              r.ok ? null : r.text().then(t => console.warn('receipt email failed', t.slice(0, 200)))
            )
          );
        }
        // Admin notification — new sale
        if (env.RESEND_API_KEY) {
          ctx.waitUntil(
            fetch('https://api.resend.com/emails', {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${env.RESEND_API_KEY}`,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                from: 'bZ Music <hey@megabyte.space>',
                to: 'hey@megabyte.space',
                subject: `💸 New merch order — $${(session.amount_total / 100).toFixed(2)}`,
                html: adminSaleEmail({
                  itemCount: cart.length,
                  email: recipient.email || 'no email',
                  orderId: pfOrderId,
                  sessionTail: session.id.slice(-12),
                  total: session.amount_total / 100
                })
              })
            }).catch(() => {})
          );
        }
        return jsonResponse({ ok: true, printful_order_id: pfOrderId });
      }

      return jsonResponse({ error: 'not_found' }, 404);
    }

    // ── Public "by the numbers" stats page (crawlable, live KV counts) ──
    if ((url.pathname === '/stats' || url.pathname === '/stats/') && request.method === 'GET') {
      const edge = (caches as unknown as { default: Cache }).default;
      const cacheKey = new Request(`${url.origin}/stats#v1`, { method: 'GET' });
      const hit = await edge.match(cacheKey);
      if (hit) return hit;
      const html = await renderStatsPage(env, url.origin, ctx);
      const resp = htmlResponse(html, 'public, max-age=300, must-revalidate');
      ctx.waitUntil(edge.put(cacheKey, resp.clone()));
      return resp;
    }

    // ── TikTok-ready vertical clip page (outside /api guard) ─────
    if (url.pathname.startsWith('/clip/') && request.method === 'GET') {
      const trackId = url.pathname.slice('/clip/'.length).replace(/\/$/, '');
      if (!VALID_TRACK_ID.test(trackId) || !TRACK_BY_ID.has(trackId))
        return new Response('Not found', { status: 404 });
      return htmlResponse(renderClipPage(trackId, url.origin), 'public, max-age=3600');
    }

    // ── Per-track press one-pager (outside /api guard) ───────────
    if (url.pathname.startsWith('/press/') && request.method === 'GET') {
      const trackId = url.pathname.slice('/press/'.length).replace(/\/$/, '');
      // 404 unknown tracks — a press kit for a track that doesn't exist is a
      // soft-404 (renders a page derived purely from the slug). Only real
      // tracks get a kit.
      if (!VALID_TRACK_ID.test(trackId) || !TRACK_BY_ID.has(trackId))
        return new Response('Not found', { status: 404 });
      return htmlResponse(renderPressPage(trackId, url.origin), 'public, max-age=600');
    }

    // ── Cinematic music-video watch page (outside /api guard) ────
    if (url.pathname.startsWith('/watch/') && request.method === 'GET') {
      const trackId = url.pathname.slice('/watch/'.length).replace(/\/$/, '');
      const track = VALID_TRACK_ID.test(trackId) ? TRACK_BY_ID.get(trackId) : undefined;
      // Only tracks that actually have a film get a watch page — everything else 404s.
      if (!track || !track.video) return new Response('Not found', { status: 404 });
      return htmlResponse(renderWatchPage(trackId, url.origin), 'public, max-age=600');
    }

    // Full-fidelity Suno media (WAV / stems-MIDI zip / lyric video) served from
    // R2 — too big for Worker Assets. Range-aware so <video>/<audio> can seek.
    // Keys mirror the ingest layout: <id>.wav, <id>.mp4, stems/<id>.zip.
    if (url.pathname.startsWith('/media/')) {
      const mediaCors: Record<string, string> = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers': 'Range, If-Range, If-None-Match, If-Modified-Since, Accept, Origin',
        'Access-Control-Expose-Headers': 'Content-Length, Content-Range, Accept-Ranges, ETag, Content-Type',
        'Access-Control-Max-Age': '86400',
        'Timing-Allow-Origin': '*'
      };
      if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: mediaCors });
      const key = decodeURIComponent(url.pathname.slice('/media/'.length));
      if (!key || key.includes('..')) return new Response('bad key', { status: 400, headers: mediaCors });
      // Static-asset fallback: during the R2 outage (binding commented out so
      // env.MEDIA is undefined) — OR whenever R2 simply lacks the object — serve
      // a file shipped under public/media/<key> via the ASSETS binding. ASSETS
      // honors HTTP Range (seeking) + content-type natively; we re-stamp CORS +
      // a long immutable cache. Only 503/404 when BOTH R2 and the asset miss.
      const assetFallback = async (): Promise<Response | null> => {
        if (!env.ASSETS) return null;
        const res = await env.ASSETS.fetch(new Request(new URL(`/media/${key}`, url.origin), request));
        if (!res.ok && res.status !== 206) return null; // 404 etc. → let caller decide
        const headers = new Headers(res.headers);
        for (const [k, v] of Object.entries(mediaCors)) headers.set(k, v);
        if (!headers.has('Accept-Ranges')) headers.set('Accept-Ranges', 'bytes');
        headers.set('Cache-Control', 'public, max-age=2592000, immutable');
        return new Response(res.body, { status: res.status, headers });
      };
      if (!env.MEDIA) {
        const fb = await assetFallback();
        return fb ?? new Response('media store unavailable', { status: 503, headers: mediaCors });
      }
      const rangeMatch = request.headers.get('Range')?.match(/^bytes=(\d*)-(\d*)$/);
      let range: R2Range | undefined;
      if (rangeMatch) {
        const start = rangeMatch[1] ? Number(rangeMatch[1]) : undefined;
        const end = rangeMatch[2] ? Number(rangeMatch[2]) : undefined;
        range =
          start !== undefined
            ? { offset: start, length: end !== undefined ? end - start + 1 : undefined }
            : end !== undefined
              ? { suffix: end }
              : undefined;
      }
      const obj = range ? await env.MEDIA.get(key, { range }) : await env.MEDIA.get(key);
      if (!obj) {
        const fb = await assetFallback();
        return fb ?? new Response('not found', { status: 404, headers: mediaCors });
      }
      const headers = new Headers(mediaCors);
      obj.writeHttpMetadata(headers);
      headers.set('etag', obj.httpEtag);
      headers.set('Accept-Ranges', 'bytes');
      headers.set('Cache-Control', 'public, max-age=2592000, immutable');
      const ext = key.slice(key.lastIndexOf('.') + 1).toLowerCase();
      const ct = {
        wav: 'audio/wav',
        mp4: 'video/mp4',
        mid: 'audio/midi',
        zip: 'application/zip',
        m4a: 'audio/mp4'
      }[ext];
      if (ct) headers.set('Content-Type', ct);
      const body = 'body' in obj ? obj.body : null;
      if (!body) return new Response(null, { status: 304, headers }); // onlyIf matched → not modified
      if (obj.range && 'offset' in obj.range) {
        const start = obj.range.offset ?? 0;
        const len = obj.range.length ?? obj.size - start;
        headers.set('Content-Range', `bytes ${start}-${start + len - 1}/${obj.size}`);
        return new Response(body, { status: 206, headers });
      }
      return new Response(body, { status: 200, headers });
    }

    const isAudio = url.pathname.startsWith('/audio/');
    if (isAudio) {
      // Chromecast / Shaka Player fetch media with CORS mode. Without these
      // headers CAF aborts the load with detailedErrorCode 905 (LOAD_FAILED).
      // Preflight: respond 204 with all the headers a Range-aware audio fetch
      // could possibly need, including a few hours of caching so subsequent
      // segment fetches skip the OPTIONS round-trip entirely.
      const corsHeaders: Record<string, string> = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
        'Access-Control-Allow-Headers':
          'Range, If-Range, If-None-Match, If-Modified-Since, Accept, Accept-Encoding, Origin',
        'Access-Control-Expose-Headers':
          'Content-Length, Content-Range, Accept-Ranges, ETag, Content-Type, Cache-Control',
        'Access-Control-Max-Age': '86400',
        'Timing-Allow-Origin': '*'
      };
      if (request.method === 'OPTIONS') {
        return new Response(null, { status: 204, headers: corsHeaders });
      }
      const cache = (caches as unknown as { default: Cache }).default;
      // #v9: bump on catalog changes that delete/rename audio so stale
      // Cache API entries (30d immutable) can't ghost-serve removed files.
      const cacheKey = new Request(`${url.origin}${url.pathname}#v9`, { method: 'GET' });
      let fullResp = await cache.match(cacheKey);
      if (!fullResp) {
        // Retry transient origin failures up to 6 times with exponential backoff
        // (0, 100, 300, 900, 2700, 8100 ms — total ~12s budget). Cloudflare Assets
        // occasionally returns 503 under cold-start or queue pressure; surfacing
        // that to the audio engine triggers a hard playback abort that can't be
        // recovered from without a user gesture, so absorb here.
        let originResp: Response | null = null;
        let lastStatus = 0;
        for (let attempt = 0; attempt < 6; attempt++) {
          if (attempt > 0) await new Promise(r => setTimeout(r, 100 * Math.pow(3, attempt - 1)));
          originResp = await env.ASSETS.fetch(new Request(`${url.origin}${url.pathname}`, { method: 'GET' }));
          lastStatus = originResp.status;
          if (originResp.status === 404) return originResp; // genuine miss — don't retry
          if (originResp.status === 200 && originResp.body) {
            // ASSETS is configured with SPA fallback: missing files come back
            // as 200 text/html (the index shell), not 404. Sniff the type so
            // deleted audio can't ghost-serve the app shell as audio/mpeg.
            const ct = originResp.headers.get('Content-Type') || '';
            if (!ct.startsWith('text/html')) break;
            originResp = new Response(null, { status: 404 });
            return originResp;
          }
        }
        if (!originResp || originResp.status !== 200 || !originResp.body) {
          return new Response(JSON.stringify({ error: 'audio_unavailable', status: lastStatus }), {
            status: 503,
            headers: { 'Content-Type': 'application/json', 'Retry-After': '5', ...corsHeaders }
          });
        }
        const buf = await originResp.arrayBuffer();
        const ct = originResp.headers.get('Content-Type') || 'audio/mpeg';
        const etag = originResp.headers.get('ETag') || '';
        fullResp = new Response(buf, {
          status: 200,
          headers: {
            'Content-Type': ct,
            ...(etag ? { ETag: etag } : {}),
            'Cache-Control': 'public, max-age=2592000, immutable'
          }
        });
        ctx.waitUntil(cache.put(cacheKey, fullResp.clone()));
      }
      const buf = await fullResp.arrayBuffer();
      const total = buf.byteLength;
      const rangeHeader = request.headers.get('Range');
      const audioHeaders = new Headers();
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
        // X-Frame-Options: DENY breaks Chromecast Shaka loads via iframe sandbox.
        // Audio is a public, non-credentialed resource — skip frame-blocking here.
        if (k === 'X-Frame-Options') continue;
        audioHeaders.set(k, v);
      }
      for (const [k, v] of Object.entries(corsHeaders)) audioHeaders.set(k, v);
      audioHeaders.set('Content-Type', fullResp.headers.get('Content-Type') || 'audio/mpeg');
      audioHeaders.set('Cache-Control', 'public, max-age=2592000, immutable');
      audioHeaders.set('Accept-Ranges', 'bytes');
      audioHeaders.set('Vary', 'Range');
      const etag = fullResp.headers.get('ETag');
      if (etag) audioHeaders.set('ETag', etag);
      const m = rangeHeader?.match(/^bytes=(\d*)-(\d*)$/);
      if (m) {
        const start = m[1] === '' ? Math.max(0, total - Number(m[2])) : Number(m[1]);
        const end = m[1] === '' ? total - 1 : m[2] === '' ? total - 1 : Math.min(Number(m[2]), total - 1);
        if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end >= start && end < total) {
          const slice = buf.slice(start, end + 1);
          audioHeaders.set('Content-Range', `bytes ${start}-${end}/${total}`);
          audioHeaders.set('Content-Length', String(slice.byteLength));
          return new Response(slice, { status: 206, statusText: 'Partial Content', headers: audioHeaders });
        }
        audioHeaders.set('Content-Range', `bytes */${total}`);
        return new Response(null, {
          status: 416,
          statusText: 'Range Not Satisfiable',
          headers: audioHeaders
        });
      }
      audioHeaders.set('Content-Length', String(total));
      return new Response(buf, { status: 200, headers: audioHeaders });
    }

    // Lyrics JSON: edge-cache + retry origin failures. The karaoke renderer
    // hard-fails when this request 503s mid-playback (no fallback in the audio
    // engine), so absorb transient ASSETS faults here.
    if (url.pathname.startsWith('/lyrics/') && url.pathname.endsWith('.json')) {
      const cache = (caches as unknown as { default: Cache }).default;
      // #v10: bump on catalog changes that delete/rename tracks OR re-align
      // word timing so stale Cache API entries (30d immutable) can't ghost-serve
      // the old lyrics. Bumped v9→v10 for the whole-catalog whisper re-alignment.
      const cacheKey = new Request(`${url.origin}${url.pathname}#v10`, { method: 'GET' });
      let cached = await cache.match(cacheKey);
      if (!cached) {
        let originResp: Response | null = null;
        let lastStatus = 0;
        for (let attempt = 0; attempt < 6; attempt++) {
          if (attempt > 0) await new Promise(r => setTimeout(r, 100 * Math.pow(3, attempt - 1)));
          originResp = await env.ASSETS.fetch(new Request(`${url.origin}${url.pathname}`, { method: 'GET' }));
          lastStatus = originResp.status;
          if (originResp.status === 200) break;
          if (originResp.status === 404) return originResp;
        }
        if (!originResp || originResp.status !== 200) {
          return new Response(JSON.stringify({ error: 'lyrics_unavailable', status: lastStatus }), {
            status: 503,
            headers: { 'Content-Type': 'application/json', 'Retry-After': '5' }
          });
        }
        const body = await originResp.arrayBuffer();
        // Workers Assets SPA-fallback serves index.html (status 200, text/html)
        // for a MISSING lyrics file. Detect that and return a real 404 so the
        // client shows the "instrumental" state instead of choking on HTML — and
        // so we never cache the HTML shell under a .json key. Sniff first byte
        // ('<' = HTML/XML) + content-type for belt-and-suspenders.
        const ct = (originResp.headers.get('content-type') ?? '').toLowerCase();
        const firstByte = new Uint8Array(body, 0, 1)[0];
        if (ct.includes('text/html') || firstByte === 0x3c /* '<' */) {
          return new Response(JSON.stringify({ error: 'lyrics_not_found' }), {
            status: 404,
            headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' }
          });
        }
        cached = new Response(body, {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'public, max-age=86400, must-revalidate',
            'Access-Control-Allow-Origin': '*'
          }
        });
        ctx.waitUntil(cache.put(cacheKey, cached.clone()));
      }
      return cached;
    }

    const isEmbedRoute = /^\/embed(\/|$)/.test(url.pathname);
    const isAshtonSpaRoute = /^\/ashton\/?$/.test(url.pathname);
    const seoMatch = !isEmbedRoute && !isAshtonSpaRoute ? lookupSeo(url.pathname) : null;
    // Embed routes: fetch /embed.html EXPLICITLY so Workers Assets can't
    // canonicalize via 307 (any redirect strips the album/track segments
    // from location.pathname on the client and the embed boots into the
    // fallback card). The explicit .html path is a static asset, no
    // auto-canonicalization fires.
    const fetchRequest =
      isEmbedRoute && !url.pathname.endsWith('.html')
        ? new Request(new URL('/embed.html', url.origin), request)
        : isAshtonSpaRoute
          ? new Request(new URL('/', url.origin), request)
          : seoMatch
            ? new Request(new URL('/', url.origin), request)
            : request;

    let response = await env.ASSETS.fetch(fetchRequest);
    // Defensive: if ASSETS still emits a 3xx for embed routes, follow up to
    // 3 redirects server-side so the browser keeps the original
    // /embed/<album>/<track> URL on the client.
    if (isEmbedRoute) {
      let hops = 0;
      while (response.status >= 300 && response.status < 400 && hops < 3) {
        const loc = response.headers.get('Location');
        if (!loc) break;
        response = await env.ASSETS.fetch(new Request(new URL(loc, url.origin), request));
        hops += 1;
      }
    }

    const headers = new Headers(response.headers);
    for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);

    if (isEmbedRoute) {
      headers.delete('X-Frame-Options');
      headers.set('Content-Security-Policy', 'frame-ancestors *');
      headers.set('Cache-Control', 'public, max-age=300, must-revalidate');
    } else if (
      url.pathname.startsWith('/art/') ||
      url.pathname.startsWith('/og/') ||
      url.pathname.startsWith('/video/')
    ) {
      headers.set('Cache-Control', 'public, max-age=2592000, immutable');
    } else if (url.pathname === '/') {
      // The homepage HTML is rewritten per request (SSR ranking + telemetry) and
      // its <head> (SEO, preconnects, JSON-LD) must always reflect the latest
      // deploy. A shared 300s edge cache here got STUCK serving a stale copy that
      // survived purge_everything + file + host purges — so never edge-cache it.
      // The worker is fast (one KV read + a streamed rewrite); freshness wins.
      headers.set('Cache-Control', 'no-store');
    } else if (url.pathname.endsWith('.html') || seoMatch) {
      headers.set('Cache-Control', 'public, max-age=300, must-revalidate');
    }

    if (response.headers.get('Content-Type')?.includes('text/html')) {
      // Telemetry config injection — fires for every HTML response so
      // observability.ts has the PostHog key + Sentry endpoint marker even
      // on routes without a seoMatch (404, /share-target, /spotify/callback).
      // Authoritative soft-404 determination (mirrors the status + noindex
      // below) — injected as window.__IS_404 so the SPA renders its own 404 UI
      // instead of silently showing the homepage on a mistyped/retired URL.
      const is404 =
        !seoMatch &&
        !/\.[a-z0-9]+$/i.test(url.pathname) &&
        !isEmbedRoute &&
        !isKnownNonSeoHtmlRoute(url.pathname);
      const telemetry = new TelemetryRewriter(env, is404);
      if (seoMatch) {
        const rewritten = new HTMLRewriter()
          .on('title', new MetaRewriter(seoMatch))
          .on('meta[name="description"]', new MetaRewriter(seoMatch))
          .on('meta[name^="twitter:"]', new MetaRewriter(seoMatch))
          .on('meta[property^="og:"]', new MetaRewriter(seoMatch))
          .on('link[rel="canonical"]', new MetaRewriter(seoMatch))
          .on('link[rel="alternate"][type="application/json+oembed"]', new MetaRewriter(seoMatch))
          .on('link[rel="alternate"][type="text/xml+oembed"]', new MetaRewriter(seoMatch))
          .on('script[type="application/ld+json"]', new JsonLdRewriter(seoMatch))
          .on('body', new SeoBodyRewriter(seoMatch))
          .on('head', telemetry)
          .transform(new Response(response.body, { status: response.status, headers }));
        return rewritten;
      }
      // Soft-404 guard: an extension-less route with no seoMatch that isn't a
      // known SPA/utility route is a mistyped/retired URL. Serve the shell (so
      // the SPA can render its own 404 UI) but with a 404 status + noindex so
      // crawlers don't accrue soft-404s. Embed routes are excluded (they serve
      // embed.html with no seoMatch by design).
      const isUnknownRoute = is404;
      let telemetryOnlyRewriter = new HTMLRewriter().on('head', telemetry);
      if (isUnknownRoute) {
        telemetryOnlyRewriter = telemetryOnlyRewriter.on('meta[name="robots"]', new RobotsNoindexRewriter());
        headers.set('Cache-Control', 'public, max-age=60, must-revalidate');
      }
      const telemetryOnly = telemetryOnlyRewriter.transform(
        new Response(response.body, {
          status: isUnknownRoute ? 404 : response.status,
          headers
        })
      );
      return telemetryOnly;
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  }
}

// Scheduled handler — fires on the cron(s) declared in wrangler.toml
// [triggers]. Currently: '0 9 * * *' (09:00 UTC daily) for the
// Foundation flow orchestrator (first-month day-3/10/21 + 90-day winback).
async function handleScheduled(
  controller: ScheduledController,
  env: Env,
  ctx: ExecutionContext
): Promise<void> {
  ctx.waitUntil(
    (async () => {
      try {
        const result = await runFoundationFlowsCron(env, env.COUNTERS);
        // Single structured log line — readable in `wrangler tail` + queryable
        // in Workers Tracing once OTel export is wired.
        console.log(
          JSON.stringify({
            source: 'cron.foundation_flows',
            cron: controller.cron,
            ...result
          })
        );
      } catch (err) {
        console.error('cron.foundation_flows failed', err instanceof Error ? err.message : err);
        Sentry.captureException(err, { tags: { source: 'cron.foundation_flows', cron: controller.cron } });
      }
    })()
  );
}

const handler = {
  fetch: worker.fetch,
  scheduled: handleScheduled
} satisfies ExportedHandler<Env>;

// Wrap the handler so @sentry/cloudflare instruments every fetch + scheduled
// invocation. No-op when SENTRY_DSN is unset — safe to ship before the secret
// exists. v11: do NOT pass sendDefaultPii (its type is `never`).
export default Sentry.withSentry(
  (env: Env) => ({
    dsn: env.SENTRY_DSN ?? '',
    enabled: Boolean(env.SENTRY_DSN),
    release: env.GIT_SHA ?? undefined,
    tracesSampleRate: 0.1
  }),
  handler
);
