/**
 * Avisos push (Web Push con claves VAPID, sin Firebase Messaging).
 *
 * pushSubs/{id}: un documento por dispositivo suscrito
 *   { uid, endpoint, keys: {p256dh, auth}, device, createdAt, lastOkAt }
 * Solo lo toca el servidor (reglas: nada desde el cliente). Si el servicio de
 * push dice que la suscripción ya no existe (404/410), se borra.
 *
 * Variables: NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY y opcionalmente
 * VAPID_SUBJECT (mailto: o https:). Sin ellas no se envía nada.
 *
 * Sin imports con alias: también lo usan los tests con `node`.
 */
import { createHash } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import type { PushKind } from "../lib/email-prefs.ts";

export type PushNote = {
  uid: string;
  kind: PushKind;
  title: string;
  body: string;
  url: string;
  tag: string;
  /** URL firmada para "no avisar de esto" desde la propia notificación */
  mute?: string;
};

export type PushSub = { id: string; uid: string; endpoint: string; keys: { p256dh: string; auth: string } };

export type PushResult = { ok: true } | { ok: false; gone: boolean; status?: number };
export type PushTransport = (sub: PushSub, payload: string) => Promise<PushResult>;

export function pushConfigured() {
  return !!(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY);
}

export function subId(endpoint: string) {
  return createHash("sha256").update(endpoint).digest("hex").slice(0, 40);
}

/** Nombre legible del dispositivo, a partir del user agent (sin guardarlo entero). */
export function deviceLabel(ua: string | null | undefined) {
  const s = ua ?? "";
  const os = /iPhone|iPad/.test(s) ? "iPhone/iPad" : /Android/.test(s) ? "Android" : /Mac OS X/.test(s) ? "Mac" : /Windows/.test(s) ? "Windows" : /Linux/.test(s) ? "Linux" : "Otro";
  const browser = /Edg\//.test(s) ? "Edge" : /Firefox\//.test(s) ? "Firefox" : /SamsungBrowser/.test(s) ? "Samsung Internet" : /Chrome\//.test(s) ? "Chrome" : /Safari\//.test(s) ? "Safari" : "Navegador";
  return `${browser} · ${os}`;
}

export function validSubscription(input: unknown): input is { endpoint: string; keys: { p256dh: string; auth: string } } {
  const s = input as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } | null;
  if (!s || typeof s.endpoint !== "string" || s.endpoint.length > 1000) return false;
  try {
    if (new URL(s.endpoint).protocol !== "https:") return false;
  } catch {
    return false;
  }
  const ok = (v: unknown) => typeof v === "string" && v.length > 0 && v.length < 200 && /^[A-Za-z0-9_\-=+/]+$/.test(v);
  return ok(s.keys?.p256dh) && ok(s.keys?.auth);
}

export async function saveSubscription(db: Firestore, uid: string, sub: unknown, ua: string | null, now = new Date()) {
  if (!validSubscription(sub)) throw new Error("Suscripción no válida");
  const id = subId(sub.endpoint);
  await db.collection("pushSubs").doc(id).set({
    uid,
    endpoint: sub.endpoint,
    keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
    device: deviceLabel(ua),
    createdAt: now,
  });
  // Si tenía todo apagado y activa un dispositivo, es que quiere avisos
  await db.collection("users").doc(uid).update({ pushOptOut: false }).catch(() => {});
  return id;
}

export async function removeSubscription(db: Firestore, uid: string, endpoint: string) {
  const ref = db.collection("pushSubs").doc(subId(endpoint));
  const snap = await ref.get();
  if (snap.exists && snap.data()?.uid === uid) await ref.delete();
}

export async function userSubscriptions(db: Firestore, uid: string) {
  return (await db.collection("pushSubs").where("uid", "==", uid).get()).docs;
}

export async function subscriptionsByUid(db: Firestore) {
  const map = new Map<string, PushSub[]>();
  const snap = await db.collection("pushSubs").get();
  for (const d of snap.docs) {
    const s = d.data();
    if (!s.uid || !s.endpoint) continue;
    if (!map.has(s.uid)) map.set(s.uid, []);
    map.get(s.uid)!.push({ id: d.id, uid: s.uid, endpoint: s.endpoint, keys: s.keys });
  }
  return map;
}

let vapidSet = false;
async function webPushTransport(): Promise<PushTransport> {
  const webpush = (await import("web-push")).default;
  if (!vapidSet) {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT || "https://lanecroporra.com",
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
      process.env.VAPID_PRIVATE_KEY!
    );
    vapidSet = true;
  }
  return async (sub, payload) => {
    try {
      await webpush.sendNotification({ endpoint: sub.endpoint, keys: sub.keys }, payload, { TTL: 2 * 86400, urgency: "normal" });
      return { ok: true };
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      return { ok: false, gone: status === 404 || status === 410, status };
    }
  };
}

/**
 * Manda cada aviso a todos los dispositivos de su usuario.
 * Devuelve cuántos avisos llegaron al menos a un dispositivo.
 */
export async function sendPushes(
  db: Firestore,
  notes: PushNote[],
  subsByUid: Map<string, PushSub[]>,
  opts: { log?: (m: string) => void; transport?: PushTransport; now?: Date } = {}
): Promise<number> {
  const log = opts.log ?? (() => {});
  if (!notes.length) return 0;
  if (!opts.transport && !pushConfigured()) {
    log(`(sin claves VAPID: ${notes.length} avisos push no enviados)`);
    return 0;
  }
  const transport = opts.transport ?? (await webPushTransport());
  const now = opts.now ?? new Date();
  let delivered = 0;
  const gone: string[] = [];
  const ok = new Set<string>();
  const failures: Record<string, number> = {};

  // De 20 en 20 para no abrir cientos de conexiones a la vez
  const jobs = notes.flatMap((n) =>
    (subsByUid.get(n.uid) ?? []).map((s) => ({ n, s }))
  );
  const deliveredNotes = new Set<PushNote>();
  for (let i = 0; i < jobs.length; i += 20) {
    await Promise.all(
      jobs.slice(i, i + 20).map(async ({ n, s }) => {
        const payload = JSON.stringify({ title: n.title, body: n.body, url: n.url, tag: n.tag, kind: n.kind, mute: n.mute });
        const r = await transport(s, payload);
        if (r.ok) {
          deliveredNotes.add(n);
          ok.add(s.id);
        } else if (r.gone) {
          gone.push(s.id);
        } else {
          const k = String(r.status ?? "error");
          failures[k] = (failures[k] ?? 0) + 1;
        }
      })
    );
  }
  delivered = deliveredNotes.size;

  const refs = [...gone.map((id) => ({ id, del: true })), ...[...ok].map((id) => ({ id, del: false }))];
  for (let i = 0; i < refs.length; i += 400) {
    const b = db.batch();
    for (const r of refs.slice(i, i + 400)) {
      const ref = db.collection("pushSubs").doc(r.id);
      if (r.del) b.delete(ref);
      else b.update(ref, { lastOkAt: now });
    }
    // Si un dispositivo se dio de baja justo ahora, la actualización falla: da igual
    await b.commit().catch((e) => log(`(push: no se pudo anotar el resultado: ${e instanceof Error ? e.message : e})`));
  }
  log(
    `🔔 Push: ${delivered}/${notes.length} aviso(s) entregados a ${ok.size} dispositivo(s)` +
      (gone.length ? `, ${gone.length} suscripción(es) caducada(s) borrada(s)` : "") +
      (Object.keys(failures).length ? `, fallos ${JSON.stringify(failures)}` : "")
  );
  return delivered;
}
