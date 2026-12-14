import { isEmailKind, isPushKind, resolvePrefs } from "@/lib/email-prefs";
import { adminDb, serverConfigured } from "@/server/admin";
import { validUnsubscribeToken } from "@/server/unsubscribe";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Baja (o alta) de los emails sin iniciar sesión, con el enlace firmado.
 * - POST desde el botón del cliente de correo (List-Unsubscribe-Post): baja de
 *   ese tipo de email (?k=) o de todos si no viene tipo.
 * - POST desde la página /baja con { u, t, kind?, subscribe }.
 * - Con ?ch=push (o channel: "push"): lo mismo para los avisos push; lo usa el
 *   botón "No avisar de esto" de las notificaciones.
 * GET no cambia nada (los escáneres de enlaces de los correos hacen GET).
 */
export async function POST(req: Request) {
  try {
    return await unsubscribe(req);
  } catch (err) {
    console.error("[unsubscribe]", err);
    return NextResponse.json({ error: "Error en el servidor" }, { status: 500 });
  }
}

async function unsubscribe(req: Request) {
  if (!serverConfigured()) return NextResponse.json({ error: "No configurado" }, { status: 503 });

  const url = new URL(req.url);
  let uid = url.searchParams.get("u") ?? "";
  let token = url.searchParams.get("t") ?? "";
  let kind: string | null = url.searchParams.get("k");
  let subscribe = false;
  let channel = url.searchParams.get("ch") === "push" ? "push" : "email";

  if (req.headers.get("content-type")?.includes("application/json")) {
    const body = await req.json().catch(() => ({}));
    uid = body.u ?? uid;
    token = body.t ?? token;
    kind = body.kind === undefined ? kind : body.kind;
    subscribe = body.subscribe === true;
    if (body.channel === "push") channel = "push";
  }

  if (!validUnsubscribeToken(uid, token)) {
    return NextResponse.json({ error: "Enlace no válido" }, { status: 400 });
  }
  const ref = adminDb().collection("users").doc(uid);
  const snap = await ref.get();
  if (!snap.exists) return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });

  // "No avisar de esto" desde la notificación push
  if (channel === "push") {
    if (isPushKind(kind)) await ref.update({ [`pushPrefs.${kind}`]: subscribe });
    else await ref.update({ pushOptOut: !subscribe });
    return NextResponse.json({ ok: true, channel, kind: isPushKind(kind) ? kind : null, subscribed: subscribe });
  }

  if (isEmailKind(kind)) {
    const user = snap.data()!;
    if (subscribe && user.emailOptOut) {
      // Estaba todo desactivado: se activa solo este tipo
      const prefs = Object.fromEntries(Object.keys(resolvePrefs(user)).map((k) => [k, k === kind]));
      await ref.update({ emailOptOut: false, emailPrefs: prefs });
    } else {
      await ref.update({ [`emailPrefs.${kind}`]: subscribe });
    }
    return NextResponse.json({ ok: true, kind, subscribed: subscribe });
  }
  await ref.update({ emailOptOut: !subscribe });
  return NextResponse.json({ ok: true, kind: null, subscribed: subscribe });
}

export async function GET(req: Request) {
  // Redirige a la página con el botón, sin tocar nada
  const url = new URL(req.url);
  return NextResponse.redirect(new URL(`/baja${url.search}`, url.origin));
}
