// AUDIS Service Worker - Offline Caching & Rich Notifications System
const CACHE_NAME = 'audis-cache-v4-audis-cd';
const STATIC_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon.png',
  '/favicon.ico',
  '/logo-audis.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(STATIC_ASSETS).catch((err) => {
        console.warn('SW pre-cache note:', err);
      });
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))
      );
    })
  );
  self.clients.claim();
});

// Offline Fetch fallback for app navigation
self.addEventListener('fetch', (event) => {
  // Only handle GET requests
  if (event.request.method !== 'GET') return;

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  // Never intercept non-HTTP(S), Firebase Auth/OAuth redirects, Google APIs, Workers, Vite dev modules, or API calls
  if (
    (url.protocol !== 'http:' && url.protocol !== 'https:') ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/__/auth/') ||
    url.pathname.startsWith('/__/firebase/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/src/') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/api/')
  ) {
    return;
  }

  const offlineFallback = () =>
    caches.match(event.request).then(
      (cached) =>
        cached ||
        (event.request.mode === 'navigate'
          ? caches.match('/index.html').then(
              (idx) => idx || new Response('Offline', { status: 503, headers: { 'Content-Type': 'text/plain' } })
            )
          : new Response('', { status: 504, statusText: 'Offline' }))
    );

  // Network-first for navigation and code bundles so updates always load immediately
  if (
    event.request.mode === 'navigate' ||
    url.pathname === '/' ||
    url.pathname === '/index.html' ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css')
  ) {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response && response.status === 200) {
            const respClone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, respClone)).catch(() => {});
          }
          return response;
        })
        .catch(() => offlineFallback())
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const respClone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, respClone)).catch(() => {});
          }
          return response;
        })
        .catch(() => offlineFallback());
    })
  );
});

// Push & Local Notification Event Handlers
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const data = event.notification.data || {};
  let targetUrl = '/';

  if (data.url) {
    targetUrl = data.url;
  } else if (data.productId) {
    targetUrl = `/produit/${encodeURIComponent(data.productId)}`;
  } else if (data.videoId) {
    targetUrl = `/video/${encodeURIComponent(data.videoId)}`;
  } else if (data.sellerId) {
    targetUrl = `/?sellerId=${data.sellerId}`;
  } else if (data.chatId) {
    targetUrl = `/?chatId=${data.chatId}`;
  }

  // Handle interactive inline "reply" action from notification drawer
  if (event.action === 'reply' && event.reply) {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        if (clientList.length > 0) {
          for (const client of clientList) {
            client.postMessage({
              type: 'NOTIF_REPLY_ACTION',
              chatId: data.chatId,
              replyText: String(event.reply)
            });
          }
          return undefined;
        }
        if (self.clients.openWindow && data.chatId) {
          const replyQs = `chatId=${encodeURIComponent(data.chatId)}&notifReply=${encodeURIComponent(String(event.reply))}`;
          return self.clients.openWindow(`/?${replyQs}`);
        }
        return undefined;
      })
    );
    return;
  }

  // Standard tap: Focus existing window and tell it to navigate cleanly (or open new window)
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (clientList) => {
      for (const client of clientList) {
        if (client.url && 'focus' in client) {
          client.postMessage({
            type: 'NOTIF_NAVIGATE_ACTION',
            url: targetUrl,
            data
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});

// Handle custom messages from client (e.g. scheduling local notification)
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'TRIGGER_LOCAL_NOTIFICATION') {
    const { title, options } = event.data;
    self.registration.showNotification(title, {
      icon: '/favicon.png',
      badge: '/favicon.png',
      vibrate: [100, 50, 100],
      ...options
    });
  }
});

// Handle incoming background Web Push (FCM) notifications when tab/PWA is closed
self.addEventListener('push', (event) => {
  if (!event.data) return;
  let payload = {};
  try {
    payload = event.data.json();
  } catch {
    payload = { notification: { title: 'AUDIS', body: event.data.text() } };
  }
  const notif = payload.notification || {};
  const data = payload.data || {};
  const title = notif.title || data.title || 'AUDIS';
  const body = notif.body || data.body || 'Nouvelle notification AUDIS';
  const image = notif.image || data.imageUrl || undefined;
  const icon = data.senderPhoto || notif.icon || '/favicon.png';

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon,
      badge: '/favicon.png',
      image,
      vibrate: [120, 60, 120],
      tag: data.chatId ? `chat_${data.chatId}` : `audis_push_${Date.now()}`,
      data: {
        url: data.url || (data.chatId ? `/?chatId=${encodeURIComponent(data.chatId)}` : '/'),
        chatId: data.chatId,
        productId: data.productId,
        videoId: data.videoId,
        sellerId: data.sellerId
      }
    })
  );
});
