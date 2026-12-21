const shell='cabin-rank-shell-v1'
self.oninstall=e=>e.waitUntil(caches.open(shell)
 .then(c=>c.addAll(['./','order.js?pairs=1','manifest.webmanifest','icon.svg'].map(f=>new Request(f,{cache:'reload'}))))
 .then(()=>self.skipWaiting()))
self.onactivate=e=>e.waitUntil(self.clients.claim())
self.onfetch=e=>{
 const r=e.request
 if(r.method!=='GET'||!r.url.startsWith(self.registration.scope))return
 const key=r.mode==='navigate'?'./':r
 e.respondWith((async()=>{
  const cache=await caches.open(shell)
  try{
   const response=await fetch(r)
   if(response.ok){await cache.put(key,response.clone());return response}
   return await cache.match(key)||response
  }catch{return await cache.match(key)||Response.error()}
 })())
}
