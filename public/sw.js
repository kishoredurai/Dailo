// Shows reminder notifications and brings the app forward when one is tapped.
// Payloads come from src/lib/push.ts: { title, body, url, tag }.

const DEFAULT_URL = "/#log";

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data.text() };
  }

  event.waitUntil(
    self.registration.showNotification(payload.title || "Dailo", {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/badge-96.png",
      tag: payload.tag,
      renotify: Boolean(payload.tag),
      data: { url: payload.url || DEFAULT_URL },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || DEFAULT_URL, self.location.origin);
  if (target.origin !== self.location.origin) return;

  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      const open = windows.find((client) => new URL(client.url).origin === target.origin);
      if (!open) {
        await self.clients.openWindow(target.href);
        return;
      }
      await open.focus();
      open.postMessage({ type: "navigate", url: target.pathname + target.search + target.hash });
    })(),
  );
});
