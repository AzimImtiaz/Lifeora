const CACHE='lifeos-v4';
const FILES=['./','./index.html','./manifest.webmanifest'];
const NETWORK_WAIT=4000;
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES.map(file=>new Request(file,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith('lifeos-')&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim())));

// Network first, so updates arrive as soon as the user is online. The cache is the offline
// (or very slow connection) fallback. Other sites' requests, such as Firebase, are left alone.
async function respond(event){
  const {request}=event;
  const fromCache=async()=>(await caches.match(request))||(request.mode==='navigate'?caches.match('./index.html'):undefined);
  const network=fetch(request).then(async response=>{
    if(response.ok){const copy=response.clone();const cache=await caches.open(CACHE);await cache.put(request,copy)}
    return response;
  });
  event.waitUntil(network.catch(()=>{}));
  const slow=new Promise(resolve=>setTimeout(resolve,NETWORK_WAIT));
  try{
    const response=await Promise.race([network,slow]);
    if(response&&response.status<500)return response;
    return (await fromCache())||network;
  }catch(error){
    return (await fromCache())||Response.error();
  }
}
self.addEventListener('fetch',event=>{
  if(event.request.method==='GET'&&new URL(event.request.url).origin===self.location.origin)event.respondWith(respond(event));
});
