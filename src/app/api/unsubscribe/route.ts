import { adminDb, serverConfigured } from "@/server/admin";
import { validUnsubscribeToken } from "@/server/unsubscribe";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Baja (o alta) de los emails sin iniciar sesión, con el enlace firmado.
 * - POST desde el botón del cliente de correo (List-Unsubscribe-Post): baja.
 * - POST desde la página /baja con { u, t, subscribe }: baja o vuelta a darse de alta.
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
  let subscribe = false;

  if (req.headers.get("content-type")?.includes("application/json")) {
    const body = await req.json().catch(() => ({}));
    uid = body.u ?? uid;
    token = body.t ?? token;
    subscribe = body.subscribe === true;
  }

  if (!validUnsubscribeToken(uid, token)) {
    return NextResponse.json({ error: "Enlace no válido" }, { status: 400 });
  }
  const ref = adminDb().collection("users").doc(uid);
  if (!(await ref.get()).exists) return NextResponse.json({ error: "Usuario no encontrado" }, { status: 404 });
  await ref.update({ emailOptOut: !subscribe });
  return NextResponse.json({ ok: true, subscribed: subscribe });
}

export async function GET(req: Request) {
  // Redirige a la página con el botón, sin tocar nada
  const url = new URL(req.url);
  return NextResponse.redirect(new URL(`/baja${url.search}`, url.origin));
}
