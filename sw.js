/* 우리의 하트 달력 — service worker (오프라인에서도 열리게) */
var V = 'heart-calendar-v2';
var CORE = [
  './',
  'index.html',
  'styles.css?v=1',
  'app.js?v=2',
  'font-pref.js?v=1',
  'manifest.json?v=1',
  'fonts/KyoboHandwriting2019.woff',
  'icon-192.png?v=1',
  'icon-512.png?v=1',
  'icon-180.png?v=1',
  'icon-maskable-512.png?v=1',
  'favicon-96.png?v=1'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(V).then(function (c) {
      return Promise.all(CORE.map(function (u) {
        return c.add(new Request(u, { cache: 'reload' })).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== V && k.indexOf('heart-calendar') === 0; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);

  /* 화면 요청: 새로 받고, 실패하면 캐시 */
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then(function (res) {
        var copy = res.clone();
        caches.open(V).then(function (c) { c.put('index.html', copy); });
        return res;
      }).catch(function () {
        return caches.match('index.html').then(function (r) { return r || caches.match('./'); });
      })
    );
    return;
  }

  /* 같은 곳 파일: 캐시 먼저, 없으면 받아서 저장 */
  if (url.origin === location.origin) {
    e.respondWith(
      caches.match(req).then(function (hit) {
        if (hit) return hit;
        return fetch(req).then(function (res) {
          if (res && res.status === 200) {
            var copy = res.clone();
            caches.open(V).then(function (c) { c.put(req, copy); });
          }
          return res;
        }).catch(function () { return hit; });
      })
    );
    return;
  }

  /* 바깥 글씨체 등: 한 번 받으면 캐시에서 */
  e.respondWith(
    caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) {
        if (res && res.status === 200) {
          var copy = res.clone();
          caches.open(V + '-ext').then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return hit; });
      return hit || net;
    })
  );
});
