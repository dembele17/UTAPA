const version = new URL(self.location.href).searchParams.get('v');
const prefix = 'utapa-shell-';
const cacheName = prefix + version;
const readyKey = '/__utapa_ready__';
const essential = ['/manifest.webmanifest', '/icon-192.png', '/icon-512.png', '/stage.webp'];

async function cacheShell() {
  const page = await fetch('/', { cache:'reload' });
  if (!page.ok || !page.headers.get('content-type')?.includes('text/html')) throw new Error('App shell unavailable');
  const html = await page.clone().text();
  if (!html.includes(`name="utapa-build" content="${version}"`)) throw new Error('Build changed during precache');
  const chunks = [...html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g)].map(match=>match[1]);
  if (!chunks.length) throw new Error('App assets unavailable');
  const assets = [...new Set([...essential,...chunks])];
  const cache = await caches.open(cacheName);
  await cache.addAll(assets.map(url=>new Request(url,{cache:'reload'})));
  await cache.put('/',page);
  await cache.put(readyKey,Response.json(['/',...assets]));
}

self.addEventListener('install', event => {
  event.waitUntil(cacheShell().catch(async error=>{
    await caches.delete(cacheName);
    throw error;
  }));
});

self.addEventListener('activate', event => {
  event.waitUntil((async ()=>{
    const keys = await caches.keys();
    await Promise.all(keys.filter(key=>key.startsWith(prefix) && key!==cacheName).map(key=>caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const {request} = event;
  const url = new URL(request.url);
  if (request.method!=='GET' || url.origin!==self.location.origin) return;
  if (request.mode==='navigate' && url.pathname==='/') {
    event.respondWith((async ()=>{
      try {
        const page = await fetch(request);
        if (page.ok) return page;
      } catch { /* Use the complete cached build when the connection fails. */ }
      const cache = await caches.open(cacheName);
      return await cache.match('/') || new Response('オンラインに接続してウタパ！を開いてください。',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
    })());
  } else if (url.pathname.startsWith('/_next/static/') || essential.includes(url.pathname)) {
    event.respondWith((async ()=>{
      const cache = await caches.open(cacheName);
      return await cache.match(request) || fetch(request);
    })());
  }
});

self.addEventListener('message', event => {
  if (event.data!=='repair' || !event.ports[0]) return;
  event.waitUntil(cacheShell().then(
    ()=>event.ports[0].postMessage(true),
    ()=>event.ports[0].postMessage(false),
  ));
});
