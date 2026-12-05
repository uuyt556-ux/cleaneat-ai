/* 클린잇 CleanEat — Service Worker
   v1.1.4: 후보 모델을 세대·계열로 섞어 고른다(무료 한도 넉넉한 2.5-flash-lite·2.0-flash 포함).
   v1.1.3: HTML·JS·CSS 는 항상 네트워크 우선(실패·타임아웃 시 캐시)으로 받아온다.
   → 예전 캐시 우선 방식에서는 앱을 새로 올려도 폰 브라우저가 옛 app.js 를
     계속 쓰면서 수정이 반영되지 않았다(대표님 제보 2026-12-05).
   Gemini API 등 외부 요청은 건드리지 않습니다. */
var CACHE = 'cleaneat-v1.1.4';
var NET_TIMEOUT = 6000;   /* 네트워크가 멈춰 있을 때 캐시로 넘어가는 상한 */
var SHELL = [
  './',
  'index.html',
  'styles.css',
  'engine.js',
  'app.js',
  'manifest.json',
  'privacy.html',
  'icon-192.png',
  'icon-512.png',
  'icon-maskable-512.png',
  'icon-180.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(SHELL.map(function (u) { return new Request(u, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }).catch(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

/* 네트워크 요청에 상한을 둔다. 서버·통신이 멈춰도 화면이 하얗게 굳지 않도록. */
function fetchNet(req, ms) {
  if (typeof AbortController === 'undefined') return fetch(req);
  return new Promise(function (resolve, reject) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () {
      try { ctrl.abort(); } catch (e) {}
      reject(new Error('network timeout'));
    }, ms);
    fetch(req, { signal: ctrl.signal }).then(function (res) {
      clearTimeout(timer); resolve(res);
    }, function (err) {
      clearTimeout(timer); reject(err);
    });
  });
}

/* 캐시 조회: 쿼리스트링(?v=1.1.4)이 달라도 같은 경로면 찾는다. */
function matchCache(req) {
  return caches.match(req).then(function (hit) {
    if (hit) return hit;
    var u = new URL(req.url);
    return caches.match(u.origin + u.pathname);
  });
}

function putCache(req, res) {
  if (!res || res.status !== 200) return;
  var copy = res.clone();
  caches.open(CACHE).then(function (c) { c.put(req, copy); }).catch(function () {});
}

/* 코드·문서는 네트워크 우선 */
function isAppCode(req, url) {
  var d = req.destination;
  if (d === 'document' || d === 'script' || d === 'style' || d === 'worker') return true;
  return /\.(?:html|js|css|json|webmanifest)$/i.test(url.pathname);
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== location.origin) return;

  if (req.mode === 'navigate' || isAppCode(req, url)) {
    e.respondWith(
      fetchNet(req, NET_TIMEOUT).then(function (res) {
        putCache(req, res);
        return res;
      }).catch(function () {
        return matchCache(req).then(function (hit) {
          if (hit) return hit;
          return req.mode === 'navigate' ? caches.match('index.html') : Response.error();
        });
      })
    );
    return;
  }

  /* 이미지·아이콘 등은 캐시 우선(빠른 표시), 없으면 받아서 저장 */
  e.respondWith(
    matchCache(req).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.status === 200 && res.type === 'basic') putCache(req, res);
        return res;
      });
    })
  );
});
