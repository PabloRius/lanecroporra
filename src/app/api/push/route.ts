import { adminAuth, adminDb, serverConfigured } from "@/server/admin";
import { pushConfigured, removeSubscription, saveSubscription, sendPushes, subId, userSubscriptions } from "@/server/push";
import { pushMuteUrl } from "@/server/unsubscribe";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Dispositivos con avisos push del usuario con sesión.
 * - GET: lista de dispositivos (?endpoint= marca cuál es este)
 * - POST { subscription }: activa los avisos en este dispositivo
 * - POST { test: true }: manda un aviso de prueba a todos sus dispositivos
 * - DELETE { endpoint } o { id }: los desactiva en ese dispositivo
 */
async function who(req: Request) {
  const token = req.headers.get("authorization")?.replace(/^Bearer /, "");
  if (!token) return null;
  try {
    return (await adminAuth().verifyIdToken(token)).uid;
  } catch {
    return null;
  }
}

async function guarded(req: Request, fn: (uid: string) => Promise<Response>) {
  if (!serverConfigured()) return NextResponse.json({ error: "No configurado" }, { status: 503 });
  const uid = await who(req);
  if (!uid) return NextResponse.json({ error: "Inicia sesión." }, { status: 401 });
  try {
    return await fn(uid);
  } catch (err) {
    console.error("[push]", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Error en el servidor" }, { status: 500 });
  }
}

export async function GET(req: Request) {
  return guarded(req, async (uid) => {
    const current = new URL(req.url).searchParams.get("endpoint");
    const currentId = current ? subId(current) : null;
    const docs = await userSubscriptions(adminDb(), uid);
    return NextResponse.json({
      configured: pushConfigured(),
      devices: docs
        .map((d) => ({
          id: d.id,
          device: d.data().device as string,
          createdAt: d.data().createdAt?.toDate?.().toISOString() ?? null,
          current: d.id === currentId,
        }))
        .sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? "")),
    });
  });
}

export async function POST(req: Request) {
  return guarded(req, async (uid) => {
    const body = await req.json().catch(() => ({}));
    const db = adminDb();
    if (body.test === true) {
      const docs = await userSubscriptions(db, uid);
      if (!docs.length) return NextResponse.json({ error: "No tienes ningún dispositivo con avisos." }, { status: 400 });
      const subs = new Map([[uid, docs.map((d) => ({ id: d.id, uid, endpoint: d.data().endpoint, keys: d.data().keys }))]]);
      const base = process.env.PUBLIC_BASE_URL || new URL(req.url).origin;
      const sent = await sendPushes(
        db,
        [{ uid, kind: "deaths", title: "† Aviso de prueba", body: "Así te llegará cuando muera alguien de tus listas.", url: `${base}/profile#avisos`, tag: "test", mute: pushMuteUrl(base, uid, "deaths") }],
        subs,
        { log: (m) => console.log("[push test]", m) }
      );
      return NextResponse.json({ ok: sent > 0 });
    }
    if (!pushConfigured()) return NextResponse.json({ error: "Los avisos todavía no están activados en el servidor." }, { status: 503 });
    const id = await saveSubscription(db, uid, body.subscription, req.headers.get("user-agent"));
    return NextResponse.json({ ok: true, id });
  });
}

export async function DELETE(req: Request) {
  return guarded(req, async (uid) => {
    const body = await req.json().catch(() => ({}));
    const db = adminDb();
    if (typeof body.endpoint === "string") {
      await removeSubscription(db, uid, body.endpoint);
    } else if (typeof body.id === "string") {
      const ref = db.collection("pushSubs").doc(body.id);
      const snap = await ref.get();
      if (snap.exists && snap.data()?.uid === uid) await ref.delete();
    }
    return NextResponse.json({ ok: true });
  });
}
