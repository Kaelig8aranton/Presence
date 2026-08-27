self.addEventListener('install', function(event) {
  self.skipWaiting();
});

self.addEventListener('activate', function(event) {
  event.waitUntil(clients.claim());
});

self.addEventListener('push', function(event) {
  if (event.data) {
    try {
      const data = event.data.json();
      const options = {
        body: data.body,
        icon: '/logo-192.png',
        badge: '/logo-192.png',
        data: {
          url: data.url || '/'
        },
        requireInteraction: false,
        silent: false
      };
      event.waitUntil(
        self.registration.showNotification(data.title || 'Notification', options)
      );
    } catch (e) {
      console.error('Error parsing push event data:', e);
      event.waitUntil(
        self.registration.showNotification('Notification', {
          body: event.data.text(),
          icon: '/logo-192.png',
          badge: '/logo-192.png'
        })
      );
    }
  }
});

self.addEventListener('notificationclick', function(event) {
  event.notification.close();
  const targetUrl = event.notification.data && event.notification.data.url 
    ? event.notification.data.url 
    : '/';
  
  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function(clientList) {
      // Focus existing window if open
      for (const client of clientList) {
        // Resolve targetUrl against base to handle relative URLs
        const resolvedTarget = new URL(targetUrl, self.location.origin).href;
        if (client.url === resolvedTarget && 'focus' in client) {
          return client.focus();
        }
      }
      // Otherwise open new window
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
    })
  );
});
