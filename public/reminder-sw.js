/* Notifications only: never cache private pages, check-ins, or API responses. */
self.addEventListener("push", (event) => {
  let date = "today";
  try {
    const value = event.data?.json()?.date;
    if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) date = value;
  } catch { /* A malformed payload still receives a safe, generic notification. */ }
  event.waitUntil(self.registration.showNotification("Time for your check-in", {
    body: "Take a moment to reflect on your day with ClearPth.",
    icon: "/icons/clearpth-192.png",
    tag: `clearpth-check-in-${date}`,
    data: { url: "/check-in" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const url = new URL("/check-in", self.location.origin).href;
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const existing = windows.find((client) => new URL(client.url).origin === self.location.origin);
    if (existing) {
      await existing.navigate(url);
      await existing.focus();
    } else {
      await self.clients.openWindow(url);
    }
  })());
});
