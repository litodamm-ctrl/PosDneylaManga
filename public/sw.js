// Service worker del POS D'Neyla: guarda la aplicación para que abra sin internet.
// Los datos y las ventas sin conexión los maneja la aplicación (localStorage); aquí
// solo se guardan la página y sus archivos. /api nunca pasa por la caché.
const SHELL = 'dneyla-pos-shell-v1';
// Lo mínimo para abrir sin internet y para la app instalada (manifiesto e íconos).
const PRECACHE = ['/', '/favicon.svg', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png'];
const STATIC = 'dneyla-pos-static-v1';
const MAX_STATIC = 300;

self.addEventListener('install', event => {
  self.skipWaiting();
  // Uno por uno: si un archivo falla, los demás quedan guardados igual.
  event.waitUntil(caches.open(SHELL).then(cache => Promise.allSettled(PRECACHE.map(url => cache.add(url)))).catch(() => {}));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const key of await caches.keys()) if (key !== SHELL && key !== STATIC) await caches.delete(key);
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return;
  if (req.mode === 'navigate') { event.respondWith(page(req)); return; }
  if (url.pathname.startsWith('/_next/static/')) { event.respondWith(immutable(req)); return; }
  event.respondWith(fresh(req));
});

// La página: primero internet (para recibir versiones nuevas); sin conexión, la guardada.
async function page(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await withTimeout(fetch(req), 8000);
    if (res.ok) await cache.put('/', res.clone());
    return res;
  } catch {
    return (await cache.match('/')) || (await cache.match(req)) || Response.error();
  }
}

// Archivos con nombre único por versión: si ya están guardados, no se vuelven a pedir.
async function immutable(req) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) { await cache.put(req, res.clone()); trim(cache); }
  return res;
}

// Lo demás (íconos): internet si hay, si no la copia.
async function fresh(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(req, res.clone());
    return res;
  } catch {
    return (await cache.match(req)) || Response.error();
  }
}

async function trim(cache) {
  const keys = await cache.keys();
  for (const key of keys.slice(0, Math.max(0, keys.length - MAX_STATIC))) await cache.delete(key);
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}
