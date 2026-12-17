// Links to the style match page.
// Pinch zoom and sets update.
// Down is don't like, left is drop. Shares the image cache with the style game, so downloaded batches are reused.
const name='style-review-17'
self.oninstall=e=>e.waitUntil((async()=>{
 const cache=await caches.open(name)
 const page=await fetch('./index.html',{cache:'reload'})
 if(!page.ok||!(await page.clone().text()).includes('cabin-keep-v1'))throw Error('Keep page unavailable')
 await cache.put('./',page)
 await self.skipWaiting()
})())
self.onactivate=e=>e.waitUntil(self.clients.claim())
self.onfetch=e=>{
 const scope=new URL(self.registration.scope).pathname
 if(e.request.mode==='navigate' && [scope,scope+'index.html'].includes(new URL(e.request.url).pathname))
  e.respondWith((async()=>await (await caches.open(name)).match('./')||fetch(e.request))())
}
