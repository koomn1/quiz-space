// Cache names carry the build id this worker was installed for. Two builds never share a cache, so
// a page can never be handed the shell of one build together with chunks from another: when a new
// build's worker activates it takes over at once and deletes every other build's caches.
const CACHE_PREFIX = 'quiz-space';
const APP_PATH = new URL('./', self.registration.scope).pathname.replace(/\/$/, '');
const appAsset = (path) => `${APP_PATH}${path}`;
const DEFAULT_CLASSROOMS_URL = `${APP_PATH}/#/classrooms`;

/**
 * Cache names for the build this worker serves, read once from the deployed version.json. The
 * worker used to carry a hand-bumped version string, so a deploy that forgot to bump it kept every
 * cache from the previous release and an old shell could boot against a new chunk graph.
 */
let cacheNamesPromise = null;
function currentCacheNames() {
  if (!cacheNamesPromise) {
    cacheNamesPromise = (async () => {
      let build = 'unversioned';
      try {
        const response = await fetch(appAsset('/version.json'), { cache: 'no-store' });
        if (response.ok) {
          const payload = await response.json();
          const buildId = payload && typeof payload.buildId === 'string' ? payload.buildId.trim() : '';
          if (buildId) build = buildId;
        }
      } catch {
        // Offline install: keep the fallback name rather than failing the install.
      }
      return {
        build,
        app: `${CACHE_PREFIX}-app-${build}`,
        video: `${CACHE_PREFIX}-videos-${build}`,
        profile: `${CACHE_PREFIX}-profile-assets-${build}`,
      };
    })();
  }
  return cacheNamesPromise;
}
const APP_SHELL = [
  appAsset('/'),
  appAsset('/index.html'),
  appAsset('/manifest.webmanifest'),
  appAsset('/brand/quizspace-icon-192.webp'),
  appAsset('/brand/quizspace-logo-512.webp'),
  appAsset('/backgrounds/quiz-wallpaper-pc.webp'),
  appAsset('/backgrounds/quiz-wallpaper-phone.webp'),
];
const PROFILE_ASSETS_TO_PRECACHE = [
  'clean-assets-replacement/boy-robotics-transparent.webp',
  'clean-assets-replacement/girl-pottery-transparent.webp',
  'clean-assets-replacement/boy-chef-transparent.webp',
  'clean-assets-replacement/girl-dance-transparent.webp',
  'clean-assets-replacement/boy-photography-transparent.webp',
  'clean-assets-replacement/girl-cycling-transparent.webp',
  'clean-assets-replacement/avatar-girl-robotics-v2.webp',
  'clean-assets-replacement/avatar-boy-football-analyst-v2.webp',
  'clean-assets-replacement/avatar-girl-design-artist-v2.webp',
  'clean-assets-replacement/avatar-boy-music-walker-v2.webp',
  'clean-assets-replacement/avatar-girl-astronomy-v2.webp',
  'clean-assets-replacement/avatar-boy-chess-strategist-v3.webp',
  'clean-assets-replacement/avatar-girl-basketball-scientist-v3.webp',
  'clean-assets-replacement/avatar-boy-photo-journalist-v3.webp',
  'clean-assets-replacement/avatar-girl-cyclist-coder-v3.webp',
  'clean-assets-replacement/aurora-glass-transparent.webp',
  'clean-assets-replacement/crystal-luxe-transparent.webp',
  'clean-assets-replacement/cyber-orbit-transparent.webp',
  'clean-assets-replacement/fire-trail-transparent.webp',
  'clean-assets-replacement/galaxy-ring-transparent.webp',
  'clean-assets-replacement/nature-leaf-transparent.webp',
  'clean-assets-replacement/neon-orbit-transparent.webp',
  'clean-assets-replacement/ramadan-green-transparent.webp',
  'clean-assets-replacement/royal-gold-transparent.webp',
  'clean-assets-replacement/school-bus-transparent.webp',
  'clean-assets-replacement/school-stationary-transparent.webp',
  'clean-assets-replacement/star-crown-transparent.webp',
  'clean-assets-replacement/frame-cyber-eagle-transparent.webp',
  'clean-assets-replacement/frame-ice-dragon-transparent.webp',
  'clean-assets-replacement/frame-dual-dragon-transparent.webp',
  'clean-assets-replacement/frame-sea-crown-transparent.webp',
  'clean-assets-replacement/frame-cyber-ice-ring-transparent.webp',
  'clean-assets-replacement/frame-inferno-spike-transparent.webp',
  'clean-assets-replacement/frame-royal-emerald-transparent.webp',
  'clean-assets-replacement/frame-wolf-guardian-transparent.webp',
  'clean-assets-replacement/frame-rose-thorn-transparent.webp',
  'images/animated-frames/frame-aurora.gif',
  'images/animated-frames/frame-crystal-luxe.gif',
  'images/animated-frames/frame-fire.gif',
  'images/animated-frames/frame-galaxy.gif',
  'images/animated-frames/frame-nature-leaf.gif',
  'images/animated-frames/frame-neon-orbit.gif',
  'images/animated-frames/frame-royal-gold.gif',
  'images/animated-frames/frame-school-bus.gif',
  'images/animated-frames/frame-star-crown.gif',
];

async function cacheProfileAssets() {
  const names = await currentCacheNames();
  const cache = await caches.open(names.profile);
  await Promise.all(PROFILE_ASSETS_TO_PRECACHE.map(async (assetPath) => {
    try {
      const assetUrl = new URL(assetPath, self.registration.scope).toString();
      if (!(await cache.match(assetUrl))) {
        await cache.add(assetUrl);
      }
    } catch {
      // Keep the worker installable if one optional asset is unavailable.
    }
  }));
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const names = await currentCacheNames();
    await Promise.all([
      caches.open(names.app).then((cache) => cache.addAll(APP_SHELL).catch(() => {/* keep install non-fatal */})),
      cacheProfileAssets(),
    ]);
    // A new build takes over at once instead of waiting behind the old worker. Its caches are named
    // for its own build, and activate() drops every other build's caches, so the old shell and its
    // chunks leave together. This never reloads the page: only a route that cannot load its code
    // asks for that, and it asks once per session.
    self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const names = await currentCacheNames();
    const keep = [names.app, names.video, names.profile];
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith(`${CACHE_PREFIX}-`) && !keep.includes(key))
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;

  const isNavigation = event.request.mode === 'navigate';
  const isVideo = requestUrl.pathname.includes('/videos/') && /\.(mp4|webm)$/i.test(requestUrl.pathname);
  const isProfileAsset = (requestUrl.pathname.includes('/clean-assets-replacement/') || requestUrl.pathname.includes('/images/animated-frames/')) && /\.(gif|webp|png|jpe?g)$/i.test(requestUrl.pathname);
  const isStaticAsset = /\/(assets|brand|images|backgrounds|showcase|covers)\//.test(requestUrl.pathname) || requestUrl.pathname.endsWith('/manifest.webmanifest');

  if (isNavigation) {
    // Network first, always: the document a page boots from is the deployed one. The cached copy is
    // the same build's (the cache is named for it) and is only a fallback for a real outage.
    event.respondWith(
      fetch(event.request).then(async (response) => {
        if (response.ok) {
          const names = await currentCacheNames();
          caches.open(names.app).then((cache) => cache.put(appAsset('/index.html'), response.clone())).catch(() => {});
        }
        return response;
      }).catch(async () => {
        const names = await currentCacheNames();
        const cache = await caches.open(names.app);
        return (await cache.match(appAsset('/index.html'))) || (await cache.match(appAsset('/'))) || Response.error();
      })
    );
    return;
  }

  if (!isVideo && !isProfileAsset && !isStaticAsset) return;
  event.respondWith(
    currentCacheNames().then((names) => caches.open(isProfileAsset ? names.profile : isVideo ? names.video : names.app)).then(async (cache) => {
      const cached = await cache.match(event.request, { ignoreSearch: true });
      if (cached) return cached;
      try {
        const response = await fetch(event.request);
        if (response.ok) cache.put(event.request, response.clone()).catch(() => {});
        return response;
      } catch {
        return cached || Response.error();
      }
    })
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
    return;
  }
  if (event.data?.type !== 'PRECACHE_PROFILE_ASSETS') return;
  const completion = cacheProfileAssets().then(() => ({ type: 'PROFILE_ASSETS_CACHED' }));
  if (event.ports?.[0]) {
    event.waitUntil(completion.then((message) => event.ports[0].postMessage(message)));
  } else {
    event.waitUntil(completion);
  }
});

self.addEventListener('push', (event) => {
  let data = {};
  if (event.data) {
    try {
      data = event.data.json();
    } catch (e) {
      data = { title: '👾 كويز جديد مطلوب في فصلك!', body: event.data.text() };
    }
  }

  const title = data.title || '👾 كويز جديد مطلوب في فصلك!';
  const options = {
    body: data.body || 'قام المعلم بنشر كويز جديد. اضغط هنا للدخول والحل فوراً قبل انتهاء الوقت.',
    icon: data.icon || appAsset('/brand/quizspace-icon-192.webp'),
    badge: data.badge || appAsset('/brand/quizspace-icon-192.webp'),
    dir: data.dir || 'rtl',
    lang: data.lang || 'ar',
    requireInteraction: Boolean(data.requireInteraction),
    data: {
      url: data.url ? (data.url.startsWith('/') ? `${APP_PATH}${data.url}`.replace(/^\/\//,'/') : data.url) : DEFAULT_CLASSROOMS_URL,
      eventId: data.eventId || null,
    },
    tag: data.tag || undefined,
    vibrate: [200, 100, 200],
  };

  event.waitUntil(
    self.registration.showNotification(title, options)
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification.data?.url || DEFAULT_CLASSROOMS_URL;
  const eventId = event.notification.data?.eventId;
  const separator = targetUrl.includes('?') ? '&' : '?';
  const openUrl = eventId ? `${targetUrl}${separator}pushEventId=${encodeURIComponent(eventId)}` : targetUrl;

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(openUrl);
          }
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(openUrl);
      }
    })
  );
});
