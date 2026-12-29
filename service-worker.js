const CACHE_NAME ="aspect-v9195-writing-draft-english-input";
const APP_SHELL=["./","./index.html","./style.css","./ui-v91.css","./style-writing.css","./favicon.svg","./icon-192.png","./icon-512.png","./config.js","./supabase-service.js","./utils.js","./session.js","./recorder.js","./upload.js","./response.js","./question-config.js","./test-service.js","./assessment-settings.js","./question-service.js","./audio-cues.js","./assessment-engine.js","./app.js","./assessment-test-rc91.js","./assessment-test-rc91.css","./assessment-responsive-rc93.css","./student-access-v901.js","./homework-speaking-v904.js","./homework-v905.css","./homework-writing-v906.js","./homework-group-rc89.js","./homework-rc89.css"];
self.addEventListener("install",e=>{e.waitUntil(caches.open(CACHE_NAME).then(c=>Promise.allSettled(APP_SHELL.map(u=>c.add(u)))));self.skipWaiting();});
self.addEventListener("activate",e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE_NAME).map(k=>caches.delete(k)))));self.clients.claim();});
self.addEventListener("fetch",e=>{
  const r=e.request;if(r.method!=="GET")return;
  const u=new URL(r.url);if(u.origin!==self.location.origin)return;
  if(r.mode==="navigate"){e.respondWith(fetch(r).then(resp=>{const copy=resp.clone();caches.open(CACHE_NAME).then(c=>c.put(r,copy));return resp;}).catch(()=>caches.match(r).then(x=>x||new Response("Offline",{status:503}))));return;}
  const fresh=/\.(?:js|css|webmanifest)(?:$|\?)/i.test(u.pathname+u.search);
  if(fresh){e.respondWith(fetch(r).then(resp=>{if(resp&&resp.ok){const copy=resp.clone();caches.open(CACHE_NAME).then(c=>c.put(r,copy));}return resp;}).catch(()=>caches.match(r)));return;}
  e.respondWith(caches.match(r).then(cached=>cached||fetch(r).then(resp=>{if(resp&&resp.ok){const copy=resp.clone();caches.open(CACHE_NAME).then(c=>c.put(r,copy));}return resp;})));
});
