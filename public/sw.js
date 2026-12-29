// Network-only navigation: never persist business data or bill photos in Cache Storage.
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('fetch',event=>{
 if(event.request.mode!=='navigate'||new URL(event.request.url).origin!==self.location.origin)return;
 event.respondWith(fetch(event.request).catch(()=>new Response('<!doctype html><html lang="mr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Modern Water Purifier – Offline</title><body style="font:16px system-ui;padding:24px;color:#16445a;background:#f2f6fa"><h1>इंटरनेट कनेक्शन नाही</h1><p>CRM वापरण्यासाठी इंटरनेट आवश्यक आहे. इंटरनेट चालू करून पुन्हा ॲप उघडा.</p><a href="/">Try again / पुन्हा प्रयत्न करा</a></body></html>',{status:503,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'}})));
});
