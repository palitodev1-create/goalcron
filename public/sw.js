/* GoalCron service worker — push notifications + click routing */
const VERSION = "goalcron-v1";

self.addEventListener("install", (event) => {
  self.skipWaiting();
});
self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = { title: "GoalCron", body: "You have a new update.", url: "/#/home" };
  try { if (event.data) data = { ...data, ...event.data.json() }; } catch (e) {
    try { data.body = event.data.text(); } catch (_) {}
  }
  const options = {
    body: data.body,
    icon: "/logo-192.png",
    badge: "/logo-192.png",
    tag: data.tag || "goalcron",
    renotify: true,
    data: { url: data.url || "/#/home" },
    vibrate: [80, 40, 80],
    actions: [{ action: "open", title: "Open GoalCron" }],
  };
  event.waitUntil(self.registration.showNotification(data.title || "GoalCron", options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = event.notification.data?.url || "/#/home";
  event.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const url = new URL(target, self.location.origin).href;
    for (const client of all) {
      if (client.url === url && "focus" in client) return client.focus();
    }
    for (const client of all) {
      if ("navigate" in client) {
        await client.navigate(url);
        return client.focus();
      }
    }
    return self.clients.openWindow(url);
  })());
});
