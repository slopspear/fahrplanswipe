// Offline-Betrieb. Jede Version hat ihren eigenen, vollständigen Cache: alte und neue Dateien mischen sich nie.
const VERSION = '2321c2f9e8eb'; // setzt release.sh
const CACHE = 'app-' + VERSION;
const FILES = [
  './',
  'app.js',
  'build.js',
  'compare.js',
  'hack-400.woff2',
  'hack-700.woff2',
  'i18n.js',
  'i18next.min.js',
  'icon-192.png',
  'icon-512.png',
  'interests.js',
  'jersey-10.woff2',
  'locales/index.json',
  'logic.js',
  'manifest.webmanifest',
  'plan.js',
  'schedule.js',
  'state.js',
  'style.css',
  'swipe.js',
  'ui.js',
];

async function install() {
  const cache = await caches.open(CACHE);
  const add = files => cache.addAll(files.map(file => new Request(file, {cache: 'no-cache'})));
  await add(FILES);
  const languages = await (await cache.match('locales/index.json')).json();
  await add(Object.keys(languages).map(code => `locales/${code}.json`));
  await skipWaiting();
}

// Auf derselben Domain können andere Projekte ebenfalls „app-…“ verwenden, daher nur Caches mit unseren Dateien löschen
async function removeOldVersions() {
  for (const name of await caches.keys()) {
    if (!name.startsWith('app-') || name === CACHE) continue;
    const cache = await caches.open(name);
    if (await cache.match('build.js')) await caches.delete(name);
  }
  await clients.claim();
}

async function respond(request) {
  const isPage = request.mode === 'navigate' && /(\/|index\.html)$/.test(new URL(request.url).pathname);
  const cache = await caches.open(CACHE);
  return (await cache.match(isPage ? './' : request, {ignoreSearch: true})) || fetch(request);
}

async function openPlan() {
  const [page] = await clients.matchAll({type: 'window'});
  return page ? page.focus() : clients.openWindow('./#plan');
}

addEventListener('install', e => e.waitUntil(install()));
addEventListener('activate', e => e.waitUntil(removeOldVersions()));
addEventListener('fetch', e => {
  const isOwn = new URL(e.request.url).origin === location.origin;
  if (e.request.method === 'GET' && isOwn) e.respondWith(respond(e.request));
});
addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(openPlan());
});
