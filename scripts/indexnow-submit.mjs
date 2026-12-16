#!/usr/bin/env node
// Submit every bz.rocks URL to IndexNow (Bing, Yandex, Seznam, Naver share one
// endpoint) for near-instant organic indexing → real search traffic, keyless,
// free, no account. Run after any release/sitemap change:
//   node scripts/indexnow-submit.mjs            (pulls the live sitemap)
//   node scripts/indexnow-submit.mjs <url> ...  (submit specific URLs)
// The key file public/<KEY>.txt must be deployed + reachable at keyLocation.
const HOST = 'bz.rocks';
const KEY = '0463dd182364eab026de34748ec46ef2';
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;
const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Safari/537.36';

async function sitemapUrls() {
  const res = await fetch(`https://${HOST}/sitemap.xml`, { headers: { 'User-Agent': UA } });
  const xml = await res.text();
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(m => m[1].trim()).filter(Boolean);
}

const urlList = process.argv.slice(2).length ? process.argv.slice(2) : await sitemapUrls();
if (!urlList.length) { console.error('no URLs to submit'); process.exit(1); }

// Verify the key file is live first (IndexNow rejects the batch otherwise).
const keyOk = await fetch(KEY_LOCATION, { headers: { 'User-Agent': UA } })
  .then(r => r.ok ? r.text() : '')
  .then(t => t.trim() === KEY)
  .catch(() => false);
if (!keyOk) { console.error(`key file not live/valid at ${KEY_LOCATION} — deploy it first`); process.exit(1); }

const body = { host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList };
const res = await fetch('https://api.indexnow.org/indexnow', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'User-Agent': UA },
  body: JSON.stringify(body)
});
// IndexNow: 200/202 = accepted; 400 bad request; 403 key invalid; 422 url mismatch; 429 too many.
console.log(`IndexNow submit: HTTP ${res.status} (${res.statusText}) for ${urlList.length} URLs`);
console.log(res.status === 200 || res.status === 202 ? '✓ accepted — Bing/Yandex/Seznam/Naver will crawl' : `⚠ ${await res.text().catch(() => '')}`);
process.exit(res.status === 200 || res.status === 202 ? 0 : 1);
