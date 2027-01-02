/**
 * StarCraft TMG — Offline-First Progressive Web App Service Worker
 * Network-First for core app & data files so real-time updates apply immediately while staying 100% offline-capable.
 */
importScripts('./data/sc-unit-models.js?v=5.6.0');

const CACHE_NAME = 'sctmg-arena-v1-202701021602';
const SPRITE_CACHE_NAME = 'sctmg-sprites-v340';
const SPRITE_ASSETS = Object.keys(self.SCTMG_MODELS.MODEL_META)
  .map((id) => self.SCTMG_MODELS.getBundledSpritePath(id));

const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './command-console.css',
  './attack-workflow.css',
  './assets/fonts/barlow-semi-condensed-700.woff2',
  './assets/arena/frontier-refinery.webp',
  './manifest.webmanifest',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './data/sc-units.js',
  './data/sc-cards.js',
  './data/sc-rules.js',
  './data/sc-missions-maps.js',
  './data/sc-community.js',
  './data/sc-prices-thrifthammer.js',
  './data/sc-unit-models.js',
  './data/sc-unit-references.js',
  './engine/sc-dice-engine.js',
  './ui/live-feed.js',
  './ui/sfx.js',
  './ui/qr.js',
  './ui/table-roll-log.js',
  './ui/arena.js',
  './ui/attack-workflow.js',
  './ui/army-builder.js',
  './ui/tactical-map.js',
  './ui/skirmish-sandbox.js',
  './ui/fast-roller.js',
  './ui/live-sync.js',
  './ui/live-room.js',
  './ui/tournament.js',
  './ui/scoreboard.js',
  './ui/live-attack.js',
  './ui/how-to-play.js',
  './ui/balance-lab.js',
  './ui/command-hub.js',
  './ui/matchup-share.js',
  './ui/app.js'
];

async function cacheRoster() {
  const cache = await caches.open(SPRITE_CACHE_NAME);
  const cached = await Promise.all(SPRITE_ASSETS.map((url) => cache.match(url)));
  const missing = SPRITE_ASSETS.filter((_, i) => !cached[i]);
  if (missing.length) await cache.addAll(missing);
}

self.addEventListener('install', (event) => {
  const cacheCore = caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS));
  event.waitUntil(Promise.all([cacheCore, cacheRoster().catch(() => {})]).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('sctmg-arena-') && k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  let url;
  try { url = new URL(req.url); } catch { return; }
  if (url.origin !== self.location.origin) return;

  // Cache-first persistent offline storage keyed by exact versioned URL (?v=N) so sprite updates bust immediately
  if (url.pathname.includes('/assets/sprites/') || url.pathname.includes('/assets/icons/')) {
    event.respondWith(
      caches.open(SPRITE_CACHE_NAME).then((cache) =>
        cache.match(req).then((cached) => {
          if (cached) return cached;
          return fetch(req, { cache: 'no-cache' })
            .then((resp) => {
              if (resp && resp.ok) {
                cache.put(req, resp.clone()).catch(() => {});
              }
              return resp;
            })
            .catch(() => cache.match(req, { ignoreSearch: true }));
        })
      )
    );
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req, { cache: 'no-cache' })
        .then((resp) => {
          if (resp && resp.ok) {
            const cp = resp.clone();
            caches.open(CACHE_NAME).then((c) => c.put('./index.html', cp)).catch(() => {});
          }
          return resp;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true }))
    );
    return;
  }

  const key = url.origin + url.pathname;
  event.respondWith(
    fetch(req, { cache: 'no-cache' })
      .then((resp) => {
        if (resp && resp.ok) {
          const cp = resp.clone();
          caches.open(CACHE_NAME).then((c) => c.put(key, cp)).catch(() => {});
        }
        return resp;
      })
      .catch(() => caches.match(key).then((r) => r || caches.match(req, { ignoreSearch: true })))
  );
});
