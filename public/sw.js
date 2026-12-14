/* La Necroporra · service worker
 * - Hace la web instalable y muestra una página sin conexión.
 * - Recibe los avisos push y abre la app al tocarlos.
 * No guarda en caché las páginas de la app: siempre se pide la versión nueva.
 */
const CACHE = "necroporra-v1";
const OFFLINE = "/offline.html";
const ICON = "/icons/icon-192.png";
const BADGE = "/icons/badge-96.png";

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll([OFFLINE, ICON, BADGE])));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.mode !== "navigate") return;
  event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE)));
});

/** Solo se abren páginas de la propia app, aunque el enlace venga con otro dominio */
function local(url, fallback) {
  try {
    const u = new URL(url || fallback, self.location.origin);
    return new URL(u.pathname + u.search + u.hash, self.location.origin).href;
  } catch {
    return new URL(fallback, self.location.origin).href;
  }
}

self.addEventListener("push", (event) => {
  let d = {};
  try {
    d = event.data ? event.data.json() : {};
  } catch {
    d = { body: event.data ? event.data.text() : "" };
  }
  const options = {
    body: d.body || "",
    icon: ICON,
    badge: BADGE,
    lang: "es-ES",
    data: { url: d.url || "/dashboard", mute: d.mute || null },
  };
  if (d.tag) {
    options.tag = d.tag;
    options.renotify = true;
  }
  if (d.mute) options.actions = [{ action: "mute", title: "No avisar de esto" }];
  event.waitUntil(self.registration.showNotification(d.title || "La Necroporra", options));
});

self.addEventListener("notificationclick", (event) => {
  const data = event.notification.data || {};
  event.notification.close();

  if (event.action === "mute" && data.mute) {
    event.waitUntil(
      fetch(local(data.mute, "/"), { method: "POST" })
        .then((r) =>
          self.registration.showNotification(r.ok ? "Hecho" : "No se pudo cambiar", {
            body: r.ok
              ? "No te avisaremos más de esto. Puedes cambiarlo en tu perfil."
              : "Cámbialo desde tu perfil, en Avisos.",
            icon: ICON,
            badge: BADGE,
            tag: "muted",
            data: { url: "/profile#avisos" },
          })
        )
        .catch(() => {})
    );
    return;
  }

  const target = local(data.url, "/dashboard");
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && "focus" in c) {
          return c.navigate(target).then((nc) => (nc || c).focus()).catch(() => self.clients.openWindow(target));
        }
      }
      return self.clients.openWindow(target);
    })
  );
});
