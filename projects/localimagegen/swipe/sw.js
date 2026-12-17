const name='style-review-17'
self.oninstall=e=>e.waitUntil((async()=>{
 const cache=await caches.open(name)
 await cache.add('./')
 await self.skipWaiting()
})())
self.onactivate=e=>e.waitUntil(self.clients.claim())
self.onfetch=e=>{
 if(e.request.mode==='navigate' && new URL(e.request.url).pathname===new URL(self.registration.scope).pathname)
  e.respondWith((async()=>await (await caches.open(name)).match('./')||fetch(e.request))())
}
