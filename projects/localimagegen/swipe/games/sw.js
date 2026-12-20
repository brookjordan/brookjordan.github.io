// The published page reads encrypted files itself; this keeps the page. Pages and data: newest when online, saved copy otherwise. Pictures: saved copy first, since a changed picture gets a new name. 18+ pictures are saved only while the 18+ switch is on; turning it off removes them. Act check uses that switch too.
const shell='image-games-shell',files=['./','./manifest.webmanifest','./icon.svg']
self.oninstall=e=>e.waitUntil(caches.open(shell).then(c=>c.addAll(files.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(self.clients.claim())
self.onfetch=e=>{
 const u=new URL(e.request.url)
 if(e.request.method!=='GET'||!u.href.startsWith(self.registration.scope))return
 if(u.pathname.includes('/img/'))return e.respondWith(caches.match(e.request).then(hit=>hit||fetch(e.request)))
 const name=e.request.mode==='navigate'?'./':e.request
 e.respondWith((async()=>{
  const cache=await caches.open(shell),saved=await cache.match(name)
  const fresh=fetch(e.request).then(r=>{if(r.ok)cache.put(name,r.clone());return r})
  if(!saved)return fresh
  fresh.catch(()=>{})
  return Promise.race([fresh.catch(()=>saved),new Promise(done=>setTimeout(done,4000,saved))]).then(r=>r.ok?r.clone():saved)
 })())
}
