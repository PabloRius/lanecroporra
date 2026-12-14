"use client";
/**
 * App instalable y avisos push (cliente).
 *
 * - registerServiceWorker(): /sw.js (instalable + avisos + página sin conexión)
 * - Instalar: Chrome/Edge/Android lanzan `beforeinstallprompt`; en iPhone hay
 *   que hacerlo a mano (Compartir → Añadir a pantalla de inicio) y los avisos
 *   solo funcionan con la app instalada (iOS 16.4+).
 * - Avisos: suscripción Web Push con la clave pública VAPID; el servidor guarda
 *   la suscripción en pushSubs (ver /api/push).
 */
import { useEffect, useState } from "react";

export const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

type InstallPromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((l) => l());

function track(kind: "install") {
  fetch("/api/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, entry: { source: "app", medium: "pwa", landing: "dashboard" } }),
    keepalive: true,
  }).catch(() => {});
}

let started = false;
export function registerServiceWorker() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // lo enseñamos nosotros, en el momento oportuno
    deferred = e as InstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    track("install");
    notify();
  });
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((err) => console.warn("[sw]", err));
  }
}

export function isStandalone() {
  if (typeof window === "undefined") return false;
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
}

export function platform(): "ios" | "android" | "desktop" {
  if (typeof navigator === "undefined") return "desktop";
  const ua = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua)) return "android";
  return "desktop";
}

/** ¿Puede este navegador recibir avisos push ahora mismo? */
export function pushSupported() {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export type PushState =
  | "unsupported" // navegador sin push (o iPhone sin instalar la app)
  | "needs-install" // iPhone/iPad en Safari: hay que instalarla primero
  | "unconfigured" // falta la clave VAPID en el servidor
  | "denied" // el usuario bloqueó las notificaciones
  | "off"
  | "on";

export async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

export async function pushState(): Promise<PushState> {
  if (!pushSupported()) return platform() === "ios" && !isStandalone() ? "needs-install" : "unsupported";
  if (!VAPID_PUBLIC_KEY) return "unconfigured";
  if (Notification.permission === "denied") return "denied";
  return (await currentSubscription()) ? "on" : "off";
}

function keyBytes(base64url: string) {
  const pad = "=".repeat((4 - (base64url.length % 4)) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function api(method: "POST" | "DELETE", getToken: () => Promise<string>, body: unknown) {
  const res = await fetch("/api/push", {
    method,
    headers: { Authorization: `Bearer ${await getToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "No se pudo guardar");
  }
  return res.json();
}

/** Pide permiso (tiene que ir tras un toque del usuario) y suscribe este dispositivo. */
export async function enablePush(getToken: () => Promise<string>): Promise<PushState> {
  if (!pushSupported()) throw new Error("Este navegador no admite avisos.");
  if (!VAPID_PUBLIC_KEY) throw new Error("Los avisos todavía no están activados.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "denied" : "off";
  const reg = (await navigator.serviceWorker.getRegistration("/")) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }));
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });
  try {
    await api("POST", getToken, { subscription: sub.toJSON() });
  } catch (err) {
    await sub.unsubscribe().catch(() => {});
    throw err;
  }
  return "on";
}

export async function disablePush(getToken: () => Promise<string>) {
  const sub = await currentSubscription();
  if (!sub) return;
  await api("DELETE", getToken, { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe().catch(() => {});
}

/**
 * Al iniciar sesión: si este dispositivo ya tenía avisos, se vuelve a mandar
 * la suscripción (por si caducó o se activó con otra cuenta). Una vez por sesión.
 */
export async function syncPush(uid: string, getToken: () => Promise<string>) {
  try {
    if (!pushSupported() || !VAPID_PUBLIC_KEY || Notification.permission !== "granted") return;
    const key = `necroporra:pushSynced:${uid}`;
    if (sessionStorage.getItem(key)) return;
    const sub = await currentSubscription();
    if (!sub) return;
    await api("POST", getToken, { subscription: sub.toJSON() });
    sessionStorage.setItem(key, "1");
  } catch {
    /* sin importancia: se reintenta en la próxima sesión */
  }
}

/** Estado de la instalación para pintar el botón. */
export function useInstall() {
  const [, force] = useState(0);
  const [standalone, setStandalone] = useState(false);
  const [plat, setPlat] = useState<"ios" | "android" | "desktop">("desktop");
  useEffect(() => {
    registerServiceWorker();
    setStandalone(isStandalone());
    setPlat(platform());
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);
  return {
    installed: standalone,
    platform: plat,
    canPrompt: !!deferred,
    async prompt() {
      if (!deferred) return false;
      const e = deferred;
      await e.prompt();
      const { outcome } = await e.userChoice;
      deferred = null;
      notify();
      return outcome === "accepted";
    },
  };
}
